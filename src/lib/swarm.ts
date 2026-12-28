import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { getClient } from '@/lib/db';
import { isUuid } from '@/lib/uuid';

export const CLOUD_TYPES = ['arc','characters','scenes','world','ideas','references'] as const;
export const PERMISSIONS = ['read','propose','merge'] as const;
type CloudType = typeof CLOUD_TYPES[number];
type Permission = typeof PERMISSIONS[number];
type Card = { id:string; cloud_type:CloudType; title:string; content:string; tags:string[] };
type SnapshotCard = Card & { fingerprint:string };
type Grant = { id:string; project_id:string; parent_id:string|null; label:string; role:'orchestrator'|'agent'; permissions:Permission[]; cloud_types:CloudType[]; expires_at:string|Date; revoked_at:string|Date|null };
type Actor = { grant:Grant|null; owner:string; project:string };
type Change = { op:'edit'; id:string; title?:string; content?:string; tags?:string[] } | { op:'create'; id:string; cloud_type:CloudType; title:string; content:string; tags:string[] };
type DB = Awaited<ReturnType<typeof getClient>>;
type Obj = Record<string, unknown>;
const MAX_SNAPSHOT_BYTES=2*1024*1024, MAX_CARDS=500, MAX_SNAPSHOTS=30, MAX_PROPOSALS=100;
const MAX_PAGE=10, MAX_CHANGES=20, MAX_CONTENT=6000, REQUESTS_PER_MINUTE=120;
export const SWARM_PREFIX='cc_swarm_';
const digest=(x:string)=>createHash('sha256').update(x).digest('hex');
export class SwarmError extends Error {
  constructor(public status:number, message:string, public details?:unknown) {super(message);}
}
function fail(status:number,message:string,details?:unknown):never {throw new SwarmError(status,message,details);}
function obj(value:unknown):Obj {if (!value || typeof value!=='object'||Array.isArray(value)) fail(400,'Expected an object'); return value as Obj;}
function str(v:unknown,max:number,field:string,allowEmpty=false):string {
  if(typeof v!=='string'||v.length>max||(!allowEmpty&&!v.trim())) fail(400,`Invalid ${field}`);
  return v;
}
function uuid(x:unknown,field:string):string {if(!isUuid(x))fail(400,`Invalid ${field}`);return x.toLowerCase();}
function enumList<T extends string>(v:unknown,allowed:readonly T[],field:string):T[] {
  if(!Array.isArray(v)||!v.length||v.length>allowed.length||v.some(x=>!allowed.includes(x as T))||new Set(v).size!==v.length) fail(400,`Invalid ${field}`);
  return v as T[];
}
function subset<T>(list:T[],parent:T[]) {return list.every(x=>parent.includes(x));}
function tags(v:unknown):string[]{if(!Array.isArray(v)||v.length>30)fail(400,'Invalid tags');return v.map(x=>str(x,100,'tag'));}
function number(v:unknown,min:number,max:number,defaultVal:number):number {
  if(v===undefined) return defaultVal;
  if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)fail(400,'Invalid numerical limit');
  return v;
}
function has(actor:Actor,p:Permission){return !actor.grant||actor.grant.permissions.includes(p);}
function requirePermission(actor:Actor,p:Permission){if(!has(actor,p))fail(403,'Permission not granted');}
function allowedType(actor:Actor,type:CloudType){return !actor.grant||actor.grant.cloud_types.includes(type);}
function visibleGrant(actor:Actor,grantId:string|null,parentId:string|null){
  return !actor.grant||actor.grant.id===grantId||(actor.grant.role==='orchestrator'&&actor.grant.id===parentId);
}
// Hash all card fields that a human could have changed. Expose only title/content/tags/type.
// Metadata (images, links, internal states, source fields) stays private; an intervening change
// still causes an optimistic conflict rather than silently merging over it.
const cardFields=`id,cloud_type,title,content,tags,metadata,sort_order,final_state_manual,
  final_state_generated,confidence,source_type,source_ref,formed_at,engram_type`;
function snapshotCard(row:Record<string,unknown>):SnapshotCard {
  // JSONB ordering is stable from PostgreSQL; date values serialize consistently on both reads.
  return {id:String(row.id),cloud_type:row.cloud_type as CloudType,title:String(row.title),
    content:String(row.content??''),tags:(row.tags??[]) as string[],fingerprint:digest(JSON.stringify(row))};
}
function publicCard(c:SnapshotCard|Card,detail:'overview'|'full',start=0){
  const {id,cloud_type,title,content,tags}=c;
  // Exact source windows use JS UTF-16 offsets and never silently omit the tail.
  let end=Math.min(content.length,start+MAX_CONTENT);
  if(end<content.length&&end>start&&/[\uD800-\uDBFF]/.test(content[end-1]))end--;
  return {id,cloud_type,title,tags,...(detail==='full'?{content:content.slice(start,end),content_start:start,content_length:content.length,next_content_start:end<content.length?end:null}:{excerpt:content.slice(0,220),characters:content.length,truncated:content.length>220})};
}
async function getSnapshot(db:DB,project:string,id:unknown) {
  const sid=uuid(id,'snapshot_id');
  const {rows}=await db.query('SELECT id,label,cards,created_at FROM swarm_snapshots WHERE id=$1 AND project_id=$2',[sid,project]);
  if(!rows.length)fail(404,'Snapshot not found');
  return rows[0] as {id:string;label:string;cards:SnapshotCard[];created_at:string};
}
async function makeSnapshot(db:DB,a:Actor,label:string){
  const count=Number((await db.query('SELECT count(*) AS n FROM swarm_snapshots WHERE project_id=$1',[a.project])).rows[0].n);
  if(count>=MAX_SNAPSHOTS)fail(409,'Snapshot limit reached; owner can reset the swarm workspace');
  const rows=(await db.query(`SELECT ${cardFields} FROM cloud_items WHERE project_id=$1 AND user_id=$2 ORDER BY id LIMIT ${MAX_CARDS+1}`,[a.project,a.owner])).rows;
  if(rows.length>MAX_CARDS)fail(413,'Project exceeds the swarm snapshot card limit');
  const cards=rows.map(snapshotCard);
  if(Buffer.byteLength(JSON.stringify(cards))>MAX_SNAPSHOT_BYTES)fail(413,'Project exceeds the swarm snapshot size limit');
  const r=(await db.query('INSERT INTO swarm_snapshots(project_id,label,cards) VALUES($1,$2,$3::jsonb) RETURNING id,label,created_at',[a.project,label,JSON.stringify(cards)])).rows[0];
  return {...r,visible_cards:cards.filter(c=>allowedType(a,c.cloud_type)).length};
}
function cleanChanges(input:unknown,cards:SnapshotCard[],a:Actor):Change[]{
  if(!Array.isArray(input)||!input.length||input.length>MAX_CHANGES)fail(400,'Submit 1–20 changes');
  const existing=new Map(cards.map(c=>[c.id,c])), seen=new Set<string>();
  return input.map((raw):Change=>{
    const c=obj(raw);
    if(c.op==='edit'){
      const id=uuid(c.id,'card id'),base=existing.get(id);
      if(!base||!allowedType(a,base.cloud_type))fail(404,'Card not found in permitted snapshot');
      if(seen.has(id))fail(400,'Duplicate card edit');
      seen.add(id);
      const keys=Object.keys(c);
      if(keys.some(k=>!['op','id','title','content','tags'].includes(k)))fail(400,'Only title, content and tags can be edited');
      const change:Change={op:'edit',id};
      if(c.title!==undefined) change.title=str(c.title,200,'title');
      if(c.content!==undefined) change.content=str(c.content,MAX_CONTENT,'content',true);
      if(c.tags!==undefined) change.tags=tags(c.tags);
      if(change.title===undefined&&change.content===undefined&&change.tags===undefined)fail(400,'Empty edit');
      if((change.title??base.title)===base.title&&(change.content??base.content)===base.content&&JSON.stringify(change.tags??base.tags)===JSON.stringify(base.tags))fail(400,'Edit would not change the card');
      return change;
    }
    if(c.op==='create'){
      if(Object.keys(c).some(k=>!['op','cloud_type','title','content','tags'].includes(k)))fail(400,'Unsupported create fields');
      if(!CLOUD_TYPES.includes(c.cloud_type as CloudType)||!allowedType(a,c.cloud_type as CloudType))fail(403,'Cloud type not permitted');
      return {op:'create',id:randomUUID(),cloud_type:c.cloud_type as CloudType,title:str(c.title,200,'title'),content:str(c.content??'',MAX_CONTENT,'content',true),tags:tags(c.tags??[])};
    }
    fail(400,'Only edit and create operations are supported');
  });
}
function overlay(cards:SnapshotCard[],changes:Change[]):Card[]{
  const map=new Map<string,Card>(cards.map(c=>[c.id,{id:c.id,cloud_type:c.cloud_type,title:c.title,content:c.content,tags:c.tags}]));
  for(const ch of changes){
    if(ch.op==='create')map.set(ch.id,{id:ch.id,cloud_type:ch.cloud_type,title:ch.title,content:ch.content,tags:ch.tags});
    else {const b=map.get(ch.id);if(b)map.set(ch.id,{...b,title:ch.title??b.title,content:ch.content??b.content,tags:ch.tags??b.tags});}
  }
  return [...map.values()];
}
async function getProposal(db:DB,a:Actor,id:unknown,lock=false){
  const pid=uuid(id,'proposal_id');
  const p=(await db.query(`SELECT p.*,g.label AS author,g.parent_id FROM swarm_proposals p
    LEFT JOIN swarm_grants g ON g.id=p.grant_id WHERE p.id=$1 AND p.project_id=$2${lock?' FOR UPDATE OF p':''}`,[pid,a.project])).rows[0];
  if(!p||!visibleGrant(a,p.grant_id,p.parent_id))fail(404,'Proposal not found');
  return p as {id:string;snapshot_id:string;grant_id:string|null;parent_id:string|null;label:string;author:string|null;task_ref:string;changes:Change[];status:string;resolution:string|null;created_at:string;resolved_at:string|null};
}
function proposalSummary(p:Awaited<ReturnType<typeof getProposal>>){
  return {id:p.id,snapshot_id:p.snapshot_id,label:p.label,author:p.author,task_ref:p.task_ref,status:p.status,resolution:p.resolution,created_at:p.created_at,resolved_at:p.resolved_at,changes:p.changes};
}
async function listGrants(db:DB,a:Actor){
  if(a.grant?.role==='agent')fail(403,'Not an orchestrator');
  const r=await db.query(`SELECT id,parent_id,label,role,permissions,cloud_types,key_prefix,expires_at,revoked_at,created_at
    FROM swarm_grants WHERE project_id=$1 AND ($2::uuid IS NULL OR id=$2 OR parent_id=$2) ORDER BY created_at DESC`,[a.project,a.grant?.id??null]);
  return r.rows;
}
async function issueGrant(db:DB,a:Actor,body:Obj){
  if(a.grant?.role==='agent')fail(403,'Agents cannot delegate');
  const label=str(body.label,100,'label').trim();
  const perms=enumList(body.permissions??['read','propose'],PERMISSIONS,'permissions');
  const types=enumList(body.cloud_types??[...CLOUD_TYPES],CLOUD_TYPES,'cloud_types');
  if(!perms.includes('read'))fail(400,'Read permission is required');
  if(a.grant&&(!subset(perms,a.grant.permissions)||!subset(types,a.grant.cloud_types)||perms.includes('merge')))fail(403,'Delegation exceeds orchestrator authority; agents cannot merge');
  const days=number(body.days,1,30,7);
  const expiry=new Date(Math.min(Date.now()+days*86400000,a.grant?new Date(a.grant.expires_at).getTime():Infinity));
  const n=Number((await db.query('SELECT count(*) AS n FROM swarm_grants WHERE project_id=$1',[a.project])).rows[0].n);
  if(n>=100)fail(409,'Grant limit reached; owner can reset the swarm workspace');
  const active=Number((await db.query(`SELECT count(*) AS n FROM swarm_grants WHERE project_id=$1 AND parent_id IS NOT DISTINCT FROM $2::uuid AND revoked_at IS NULL AND expires_at>now()`,[a.project,a.grant?.id??null])).rows[0].n);
  if(active>=(a.grant?20:8))fail(409,'Active grant limit reached');
  const token=SWARM_PREFIX+randomBytes(32).toString('hex');
  const row=(await db.query(`INSERT INTO swarm_grants(project_id,parent_id,label,role,permissions,cloud_types,key_hash,key_prefix,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,parent_id,label,role,permissions,cloud_types,key_prefix,expires_at`,
    [a.project,a.grant?.id??null,label,a.grant?'agent':'orchestrator',perms,types,digest(token),token.slice(0,20)+'…',expiry])).rows[0];
  return {grant:row,token}; // plaintext is returned only here, never stored
}
async function revokeGrant(db:DB,a:Actor,body:Obj){
  if(a.grant?.role==='agent')fail(403,'Agents cannot manage grants');
  const id=uuid(body.grant_id,'grant_id');
  const r=await db.query(`UPDATE swarm_grants SET revoked_at=COALESCE(revoked_at,now())
    WHERE project_id=$1 AND id=$2 AND ($3::uuid IS NULL OR parent_id=$3) RETURNING id`,[a.project,id,a.grant?.id??null]);
  if(!r.rows.length)fail(404,'Grant not found');
  // Parent validity is checked on every request, so descendants immediately lose access.
  return {revoked:id};
}
async function decide(db:DB,a:Actor,body:Obj){
  requirePermission(a,'merge');
  if(a.grant?.role==='agent')fail(403,'Agents cannot merge');
  const p=await getProposal(db,a,body.proposal_id,true);
  if(p.status!=='pending')fail(409,'Proposal is already resolved');
  if(body.decision!=='accept'&&body.decision!=='reject')fail(400,'Invalid decision');
  const reason=str(body.reason??'',1000,'reason',true);
  if(body.decision==='accept'){
    const s=await getSnapshot(db,a.project,p.snapshot_id);
    const base=new Map(s.cards.map(c=>[c.id,c]));
    const edits=p.changes.filter((x):x is Extract<Change,{op:'edit'}>=>x.op==='edit');
    const ids=edits.map(x=>x.id);
    // Lock affected live rows in deterministic order. Ordinary Studio edits share these row locks.
    const live=ids.length?(await db.query(`SELECT ${cardFields} FROM cloud_items
      WHERE project_id=$1 AND user_id=$2 AND id=ANY($3::uuid[]) ORDER BY id FOR UPDATE`,[a.project,a.owner,ids])).rows.map(snapshotCard):[];
    const current=new Map(live.map(c=>[c.id,c]));
    const conflicts=edits.filter(x=>!current.has(x.id)||current.get(x.id)?.fingerprint!==base.get(x.id)?.fingerprint).map(x=>x.id);
    if(conflicts.length)fail(409,'Live cards changed since the snapshot; submit a new proposal against a fresh snapshot',{conflicts});
    for(const ch of p.changes){
      const type=ch.op==='create'?ch.cloud_type:base.get(ch.id)?.cloud_type;
      if(!type||!allowedType(a,type))fail(403,'Proposal exceeds reviewer cloud permissions');
      if(ch.op==='edit'){
        const c=current.get(ch.id)!;
        await db.query(`UPDATE cloud_items SET title=$1,content=$2,tags=$3,updated_at=now()
          WHERE id=$4 AND project_id=$5 AND user_id=$6`,[ch.title??c.title,ch.content??c.content,ch.tags??c.tags,ch.id,a.project,a.owner]);
      }else{
        await db.query(`INSERT INTO cloud_items(id,user_id,project_id,cloud_type,title,content,tags,sort_order)
          VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE((SELECT max(sort_order)+1 FROM cloud_items
          WHERE user_id=$2 AND project_id=$3 AND cloud_type=$4),0))`,[ch.id,a.owner,a.project,ch.cloud_type,ch.title,ch.content,ch.tags]);
      }
    }
  }
  const status=body.decision==='accept'?'accepted':'rejected';
  await db.query('UPDATE swarm_proposals SET status=$1,resolution=$2,resolved_by=$3,resolved_at=now() WHERE id=$4 AND project_id=$5',[status,reason,a.grant?.id??null,p.id,a.project]);
  return {id:p.id,status};
}
async function perform(db:DB,a:Actor,body:Obj):Promise<unknown>{
  const action=body.action;
  requirePermission(a,'read');
  switch(action){
    case 'status':{
      const snapshots=(await db.query('SELECT id,label,created_at FROM swarm_snapshots WHERE project_id=$1 ORDER BY created_at DESC',[a.project])).rows;
      const proposals=(await db.query(`SELECT p.id,p.snapshot_id,p.label,p.task_ref,p.status,p.resolution,p.created_at,p.resolved_at,g.label AS author
        FROM swarm_proposals p LEFT JOIN swarm_grants g ON g.id=p.grant_id
        WHERE p.project_id=$1 AND ($2::uuid IS NULL OR p.grant_id=$2 OR ($3 AND g.parent_id=$2)) ORDER BY p.created_at DESC`,[a.project,a.grant?.id??null,a.grant?.role==='orchestrator'])).rows;
      return {project_id:a.project,role:a.grant?.role??'owner',permissions:a.grant?.permissions??PERMISSIONS,cloud_types:a.grant?.cloud_types??CLOUD_TYPES,snapshots,proposals,...(a.grant?.role!=='agent'?{grants:await listGrants(db,a)}:{})};
    }
    case 'grant': return issueGrant(db,a,body);
    case 'revoke': return revokeGrant(db,a,body);
    case 'snapshot': {
      if(a.grant?.role==='agent')fail(403,'Request a snapshot from the orchestrator');
      return makeSnapshot(db,a,str(body.label??'Snapshot',100,'label'));
    }
    case 'read': {
      const p=body.proposal_id!==undefined?await getProposal(db,a,body.proposal_id):null;
      if(p&&body.snapshot_id!==undefined&&body.snapshot_id!==p.snapshot_id)fail(400,'Proposal belongs to a different snapshot');
      const s=await getSnapshot(db,a.project,p?.snapshot_id??body.snapshot_id);
      const cards=p?overlay(s.cards,p.changes):s.cards;
      const detail=body.detail??'overview';
      if(detail!=='overview'&&detail!=='full')fail(400,'Invalid detail');
      const q=str(body.q??'',200,'q',true).toLowerCase();
      const item=body.card_id===undefined?null:uuid(body.card_id,'card_id');
      const type=body.cloud_type??null;
      if(type!==null&&!CLOUD_TYPES.includes(type as CloudType))fail(400,'Invalid cloud_type');
      const selected=cards.filter(c=>allowedType(a,c.cloud_type)&&(!item||c.id===item)&&(!type||c.cloud_type===type)&&(!q||[c.title,c.content,...c.tags].some(v=>v.toLowerCase().includes(q))));
      if(item&&!selected.length)fail(404,'Card not found');
      const limit=number(body.limit,1,MAX_PAGE,detail==='full'?3:10),offset=number(body.offset,0,MAX_CARDS+MAX_CHANGES,0);
      const start=number(body.content_start,0,MAX_SNAPSHOT_BYTES,0);
      if(start&&(!item||detail!=='full'||offset!==0))fail(400,'content_start requires a single card_id and full detail');
      if(item&&start>selected[0].content.length)fail(400,'content_start exceeds the card length');
      const page=selected.slice(offset,offset+limit);
      return {project_id:a.project,snapshot_id:s.id,proposal_id:p?.id??null,detail,total:selected.length,next_offset:offset+page.length<selected.length?offset+page.length:null,cards:page.map(c=>publicCard(c,detail,start))};
    }
    case 'propose': {
      requirePermission(a,'propose');
      const s=await getSnapshot(db,a.project,body.snapshot_id);
      const changes=cleanChanges(body.changes,s.cards,a);
      const count=Number((await db.query('SELECT count(*) AS n FROM swarm_proposals WHERE project_id=$1',[a.project])).rows[0].n);
      if(count>=MAX_PROPOSALS)fail(409,'Proposal limit reached; owner can reset the swarm workspace');
      const r=(await db.query(`INSERT INTO swarm_proposals(project_id,snapshot_id,grant_id,label,task_ref,changes)
        VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id,snapshot_id,label,status,created_at`,
        [a.project,s.id,a.grant?.id??null,str(body.label,200,'label'),str(body.task_ref??'',200,'task_ref',true),JSON.stringify(changes)])).rows[0];
      return {...r,changes};
    }
    case 'proposal':{
      const p=await getProposal(db,a,body.proposal_id);
      const s=await getSnapshot(db,a.project,p.snapshot_id),base=new Map(s.cards.map(c=>[c.id,c]));
      const diff=p.changes.map(c=>{
        if(c.op==='create')return {change:c,before:null};
        const {id,cloud_type,title,content,tags}=base.get(c.id)!;
        return {change:c,before:{id,cloud_type,title,content,tags}};
      });
      return {...proposalSummary(p),diff};
    }
    case 'decide': return decide(db,a,body);
    case 'reset': {
      if(a.grant)fail(403,'Only the signed-in project owner can reset');
      if(body.confirm!=='RESET SWARM')fail(400,'Confirmation required: RESET SWARM');
      // These tables are private workspace records; accepted live cards are not changed.
      await db.query('DELETE FROM swarm_proposals WHERE project_id=$1',[a.project]);
      await db.query('DELETE FROM swarm_snapshots WHERE project_id=$1',[a.project]);
      await db.query('DELETE FROM swarm_grants WHERE project_id=$1',[a.project]);
      return {reset:true};
    }
    default:fail(400,'Unknown swarm action');
  }
}

/** Single transaction serializes swarm mutations and grant/revocation checks per project.
 * Never map restricted swarm credentials to a general Studio user session.
 */
export async function runSwarm(projectId:unknown,sessionUser:string|null,token:string|null,input:unknown){
  const project=uuid(projectId,'project_id'),body=obj(input);
  if(token!==null&&!/^cc_swarm_[0-9a-f]{64}$/.test(token))fail(401,'Invalid swarm token');
  if(token===null&&!sessionUser)fail(401,'Sign in or supply a swarm token');
  const db=await getClient();
  try{
    // Indexed preflight before taking the project lock. Rate-limit authenticated keys
    // outside the transaction, even if an operation subsequently conflicts.
    if(token!==null){
      const keyHash=digest(token);
      const rate=await db.query(`UPDATE swarm_grants SET
        requests_in_window=CASE WHEN requests_window_start<=now()-interval '1 minute' THEN 1 ELSE requests_in_window+1 END,
        requests_window_start=CASE WHEN requests_window_start<=now()-interval '1 minute' THEN now() ELSE requests_window_start END
        WHERE project_id=$1 AND key_hash=$2 AND revoked_at IS NULL AND expires_at>now()
          AND (requests_window_start<=now()-interval '1 minute' OR requests_in_window<$3)
          RETURNING id`,[project,keyHash,REQUESTS_PER_MINUTE]);
      if(!rate.rows.length){
        const valid=(await db.query('SELECT 1 FROM swarm_grants WHERE project_id=$1 AND key_hash=$2 AND revoked_at IS NULL AND expires_at>now()',[project,keyHash])).rows.length;
        fail(valid?429:401,valid?'Swarm request limit reached; retry in a minute':'Invalid, expired or revoked swarm token');
      }
    }
    await db.query('BEGIN');
    const p=(await db.query(`SELECT id,user_id FROM projects WHERE id=$1 AND ($2::text IS NULL OR user_id=$2) FOR UPDATE`,[project,token===null?sessionUser:null])).rows[0];
    if(!p)fail(token===null?404:401,token===null?'Project not found':'Invalid swarm token');
    let grant:Grant|null=null;
    if(token!==null){
      const r=(await db.query(`SELECT g.id,g.project_id,g.parent_id,g.label,g.role,g.permissions,g.cloud_types,g.expires_at,g.revoked_at
        FROM swarm_grants g LEFT JOIN swarm_grants parent ON parent.id=g.parent_id
        WHERE g.project_id=$1 AND g.key_hash=$2 AND g.revoked_at IS NULL AND g.expires_at>now()
          AND (g.parent_id IS NULL OR (parent.project_id=$1 AND parent.role='orchestrator' AND parent.revoked_at IS NULL AND parent.expires_at>now()
          AND g.permissions <@ parent.permissions AND g.cloud_types <@ parent.cloud_types))`,[project,digest(token)])).rows[0];
      if(!r)fail(401,'Invalid, expired or revoked swarm token');
      grant=r as Grant;
    }else if(p.user_id!==sessionUser)fail(404,'Project not found');
    const result=await perform(db,{grant,owner:p.user_id,project},body);
    await db.query('COMMIT');
    return result;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
  finally{db.release();}
}
