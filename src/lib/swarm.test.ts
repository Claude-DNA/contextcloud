// Integration tests exercise actual REST + MCP handlers and PostgreSQL migrations in disposable PGlite.
// Do not use real tokens, provider APIs, user records, paid operations or public publication.
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {NextRequest} from 'next/server';
import {createHash} from 'node:crypto';

const mocks=vi.hoisted(()=>({auth:vi.fn(),query:vi.fn(),getClient:vi.fn(),isDbAvailable:vi.fn(async()=>true)}));
vi.mock('@/lib/auth-config',()=>({auth:mocks.auth}));
vi.mock('@/lib/db',()=>({query:mocks.query,getClient:mocks.getClient,isDbAvailable:mocks.isDbAvailable}));
import {ensureSchema} from '@/lib/migrations';
import {POST as rest} from '@/app/api/v1/swarm/route';
import {POST as mcp,GET as mcpGet} from '@/app/api/v1/swarm/mcp/route';
import {GET as guide} from '@/app/api/v1/swarm/guide/route';
import {GET as ordinaryProjects} from '@/app/api/v1/projects/route';

const db=new PGlite(), owner='swarm-owner',other='other-user';
let project='',foreign='',world='',character='',secret='',snapshot='';
let orch='',orchId='',agentA='',idA='',agentB='',idB='',readOnly='',secondOrch='',pA='',pB='',pConflict='',pNew='';
const q=async(sql:string,args:unknown[]=[])=>{
  const r=await db.query<Record<string,unknown>>(sql,args).catch(async e=>{
    if(!args.length&&String(e).includes('multiple commands')){await db.exec(sql);return {rows:[],affectedRows:0};}
    throw e;
  });
  return {...r,rowCount:r.affectedRows??r.rows.length};
};
const req=(body:unknown,token?:string,headers:Record<string,string>={})=>new NextRequest('http://localhost:3000/api/v1/swarm',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});
async function call(action:string,args:Record<string,unknown>={},opts:{token?:string;user?:string|null;project?:string;headers?:Record<string,string>}={}){
  mocks.auth.mockResolvedValue(opts.user===null?null:{user:{id:opts.user??owner}});
  const r=await rest(req({project_id:opts.project??project,action,...args},opts.token,opts.headers));
  expect(r.headers.get('cache-control')).toContain('no-store');
  return {status:r.status,data:await r.json()};
}
async function ok(action:string,args:Record<string,unknown>={},opts:Parameters<typeof call>[2]={}){
  const r=await call(action,args,opts);expect(r.status,r.data?.error).toBe(200);return r.data;
}
beforeAll(async()=>{
  mocks.query.mockImplementation(q);mocks.getClient.mockImplementation(async()=>({query:q,release(){}}));
  await ensureSchema();
  project=(await q('INSERT INTO projects(user_id,title) VALUES($1,$2) RETURNING id',[owner,'Three Little Pigs'])).rows[0].id as string;
  foreign=(await q('INSERT INTO projects(user_id,title) VALUES($1,$2) RETURNING id',[other,'Unrelated private project'])).rows[0].id as string;
  world=(await q(`INSERT INTO cloud_items(user_id,project_id,cloud_type,title,content,tags,metadata)
    VALUES($1,$2,'world','Rule','Brick withstands wind',ARRAY['building'],'{"private":"not in swarm read"}') RETURNING id`,[owner,project])).rows[0].id as string;
  character=(await q("INSERT INTO cloud_items(user_id,project_id,cloud_type,title,content) VALUES($1,$2,'characters','Hazel','A clever pig') RETURNING id",[owner,project])).rows[0].id as string;
  secret=(await q("INSERT INTO cloud_items(user_id,project_id,cloud_type,title,content) VALUES($1,$2,'world','PRIVATE','Unrelated secret') RETURNING id",[other,foreign])).rows[0].id as string;
},60_000);
afterAll(async()=>db.close());

describe.sequential('Private swarm REST and MCP protocol',()=>{
  it('refuses anonymous access, wrong account, ordinary Studio key and cross-origin mutations',async()=>{
    expect((await call('status',{}, {user:null})).status).toBe(401);
    expect((await call('status',{}, {user:other})).status).toBe(404);
    expect((await call('status',{}, {token:'cc_live_'+'a'.repeat(48)})).status).toBe(401);
    expect((await call('status',{}, {headers:{Origin:'https://evil.example'}})).status).toBe(403);
    expect((await call('status',{}, {headers:{Origin:'http://localhost:3000'}})).status).toBe(200);
  });
  it('requires explicit opt-in and stores only hash of orchestrator credential',async()=>{
    expect((await ok('status')).grants).toEqual([]);
    const g=await ok('grant',{label:'Research coordinator',permissions:['read','propose'],cloud_types:['world','characters'],days:2});
    orch=g.token;orchId=g.grant.id;
    expect(orch).toMatch(/^cc_swarm_[a-f0-9]{64}$/);
    const stored=(await q('SELECT key_hash FROM swarm_grants WHERE id=$1',[orchId])).rows[0];
    expect(stored.key_hash).toBe(createHash('sha256').update(orch).digest('hex'));
    expect(JSON.stringify(await ok('status'))).not.toContain(orch);
    expect(JSON.stringify(await ok('status'))).not.toContain(stored.key_hash);
    expect((await call('status',{}, {token:orch,project:foreign})).status).toBe(401);
    // A session plus a bearer cannot silently fall back to owner's full authority.
    expect((await call('reset',{confirm:'RESET SWARM'},{token:orch,user:owner})).status).toBe(403);
  });
  it('enforces delegation subset, no agent merge and no child expiry beyond parent',async()=>{
    expect((await call('grant',{label:'Too much',permissions:['read','merge'],cloud_types:['world']},{token:orch})).status).toBe(403);
    expect((await call('grant',{label:'Too broad',permissions:['read'],cloud_types:['ideas']},{token:orch})).status).toBe(403);
    const a=await ok('grant',{label:'World reviewer',permissions:['read','propose'],cloud_types:['world'],days:30},{token:orch});
    const b=await ok('grant',{label:'Character reviewer',permissions:['read','propose'],cloud_types:['characters']},{token:orch});
    agentA=a.token;idA=a.grant.id;agentB=b.token;idB=b.grant.id;
    const parent=(await ok('status',{}, {token:orch})).grants.find((g:{id:string})=>g.id===orchId);
    expect(new Date(a.grant.expires_at).getTime()).toBeLessThanOrEqual(new Date(parent.expires_at).getTime());
    expect((await call('grant',{label:'Grandchild',permissions:['read'],cloud_types:['world']},{token:agentA})).status).toBe(403);
    const read=await ok('grant',{label:'Read only',permissions:['read'],cloud_types:['world']},{token:orch});
    readOnly=read.token;
  });
  it('separates swarm tokens from general API credentials',async()=>{
    mocks.auth.mockResolvedValue(null);
    const r=await ordinaryProjects(new NextRequest('http://localhost:3000/api/v1/projects',{headers:{Authorization:'Bearer '+orch}}));
    expect(r.status).toBe(401);
  });
  it('captures immutable scoped snapshots and returns overview/full exact evidence',async()=>{
    expect((await call('snapshot',{label:'Unauthorized'},{token:agentA})).status).toBe(403);
    snapshot=(await ok('snapshot',{label:'Original world'},{token:orch})).id;
    const a=await ok('read',{snapshot_id:snapshot,detail:'overview'},{token:agentA});
    expect(a.cards).toEqual([{id:world,cloud_type:'world',title:'Rule',tags:['building'],excerpt:'Brick withstands wind',characters:21,truncated:false}]);
    const full=await ok('read',{snapshot_id:snapshot,detail:'full',card_id:world},{token:agentA});
    expect(full.cards[0].content).toBe('Brick withstands wind');
    expect(JSON.stringify(full)).not.toContain('not in swarm read');
    expect((await call('read',{snapshot_id:snapshot,card_id:character},{token:agentA})).status).toBe(404);
    expect((await call('read',{snapshot_id:snapshot,card_id:secret},{token:agentA})).status).toBe(404);
    expect((await call('read',{snapshot_id:snapshot},{user:other,project:foreign})).status).toBe(404);
    const page=await ok('read',{snapshot_id:snapshot,detail:'full',limit:1},{token:orch});
    expect(page.total).toBe(2);expect(page.next_offset).toBe(1);
    const end=await ok('read',{snapshot_id:snapshot,detail:'full',limit:1,offset:1},{token:orch});
    expect(end.next_offset).toBeNull();expect(end.cards[0].id).not.toBe(page.cards[0].id);
  });
  it('keeps independent branches private and prevents hidden writes, delete and cross-type edits',async()=>{
    const edit={op:'edit',id:world,content:'Brick withstands hurricanes'};
    expect((await call('propose',{snapshot_id:snapshot,label:'Read-only attack',changes:[edit]},{token:readOnly})).status).toBe(403);
    expect((await call('propose',{snapshot_id:snapshot,label:'Cross type',changes:[{...edit,id:character}]},{token:agentA})).status).toBe(404);
    expect((await call('propose',{snapshot_id:snapshot,label:'Metadata',changes:[{...edit,metadata:{x:'x'}}]},{token:agentA})).status).toBe(400);
    expect((await call('propose',{snapshot_id:snapshot,label:'Delete',changes:[{op:'delete',id:world}]},{token:agentA})).status).toBe(400);
    const a=await ok('propose',{snapshot_id:snapshot,label:'World branch',task_ref:'T-01',changes:[edit]},{token:agentA});pA=a.id;
    const b=await ok('propose',{snapshot_id:snapshot,label:'Character branch',task_ref:'T-02',changes:[{op:'edit',id:character,content:'A clever engineer pig'}]},{token:agentB});pB=b.id;
    const c=await ok('propose',{snapshot_id:snapshot,label:'Conflicting branch',changes:[{op:'edit',id:world,content:'Brick cannot withstand wind'}]},{token:agentA});pConflict=c.id;
    expect((await ok('read',{proposal_id:pA,detail:'full'},{token:agentA})).cards[0].content).toBe(edit.content);
    expect((await ok('read',{snapshot_id:snapshot,detail:'full',card_id:world},{token:agentA})).cards[0].content).toBe('Brick withstands wind');
    expect((await call('read',{proposal_id:pA},{token:agentB})).status).toBe(404);
    expect((await call('proposal',{proposal_id:pA},{token:agentB})).status).toBe(404);
    expect((await ok('status',{}, {token:agentB})).proposals.map((p:{id:string})=>p.id)).toEqual([pB]);
    expect((await q('SELECT content FROM cloud_items WHERE id=$1',[world])).rows[0].content).toBe('Brick withstands wind');
  });
  it('returns exact before/after diffs and requires explicit merge permission',async()=>{
    const p=await ok('proposal',{proposal_id:pA},{token:orch});
    expect(p.diff[0].before.content).toBe('Brick withstands wind');
    expect(p.diff[0].change.content).toBe('Brick withstands hurricanes');
    expect((await call('decide',{proposal_id:pA,decision:'accept'},{token:orch})).status).toBe(403);
    expect((await call('decide',{proposal_id:pA,decision:'accept'},{token:agentA})).status).toBe(403);
    const g=await ok('grant',{label:'Another coordinator',permissions:['read','propose','merge'],cloud_types:['world']});
    secondOrch=g.token;
    expect((await call('decide',{proposal_id:pA,decision:'accept'},{token:secondOrch})).status).toBe(404);
    expect((await ok('decide',{proposal_id:pA,decision:'accept'})).status).toBe('accepted');
    const live=(await q('SELECT content,metadata FROM cloud_items WHERE id=$1',[world])).rows[0];
    expect(live.content).toBe('Brick withstands hurricanes');
    expect(live.metadata).toEqual({private:'not in swarm read'});
    expect((await ok('decide',{proposal_id:pB,decision:'accept'})).status).toBe('accepted'); // non-overlapping merge
    const conflict=await call('decide',{proposal_id:pConflict,decision:'accept'});
    expect(conflict.status).toBe(409);expect(conflict.data.details.conflicts).toEqual([world]);
    expect((await ok('proposal',{proposal_id:pConflict})).status).toBe('pending');
    expect((await ok('decide',{proposal_id:pConflict,decision:'reject',reason:'Stale snapshot'})).status).toBe('rejected');
    expect((await call('decide',{proposal_id:pA,decision:'accept'})).status).toBe(409);
    expect((await q('SELECT count(*)::int AS n FROM cloud_item_history WHERE cloud_item_id=$1',[world])).rows[0].n).toBe(1);
  });
  it('allows explicitly granted orchestrator merge of own branch, creating new cards safely',async()=>{
    const s=(await ok('snapshot',{label:'After review'},{token:secondOrch})).id;
    const p=await ok('propose',{snapshot_id:s,label:'Add a rule',changes:[{op:'create',cloud_type:'world',title:'Wind speed',content:'Wind is measurable',tags:['physics']}]},{token:secondOrch});
    pNew=p.id;const created=p.changes[0].id;
    expect((await ok('read',{proposal_id:pNew,card_id:created,detail:'full'},{token:secondOrch})).cards[0].content).toBe('Wind is measurable');
    expect((await q('SELECT id FROM cloud_items WHERE id=$1',[created])).rows).toHaveLength(0);
    expect((await ok('decide',{proposal_id:pNew,decision:'accept'},{token:secondOrch})).status).toBe('accepted');
    expect((await q('SELECT user_id,project_id,content FROM cloud_items WHERE id=$1',[created])).rows[0]).toMatchObject({user_id:owner,project_id:project,content:'Wind is measurable'});
  });
  it('rejects stale human edits, including metadata changes, without partial merge',async()=>{
    const s=(await ok('snapshot',{label:'Before author edit'})).id;
    const p=await ok('propose',{snapshot_id:s,label:'Two card edits',changes:[{op:'edit',id:world,content:'New world'},{op:'edit',id:character,content:'New character'}]});
    await q("UPDATE cloud_items SET metadata='{\"author_edit\":true}' WHERE id=$1",[character]);
    const result=await call('decide',{proposal_id:p.id,decision:'accept'});
    expect(result.status).toBe(409);
    expect(result.data.details.conflicts).toEqual([character]);
    expect((await q('SELECT content FROM cloud_items WHERE id=$1',[world])).rows[0].content).toBe('Brick withstands hurricanes');
  });
  it('supports MCP handshake, discovery, retrieval and rejects out-of-scope calls',async()=>{
    const rpc=async(method:string,params:unknown,token=agentA)=>{
      const r=await mcp(req({jsonrpc:'2.0',id:1,method,params},token));
      expect(r.headers.get('cache-control')).toContain('no-store');
      return {status:r.status,data:await r.json()};
    };
    expect((await rpc('initialize',{protocolVersion:'2025-06-18'})).data.result.protocolVersion).toBe('2025-06-18');
    expect((await rpc('tools/list',{})).data.result.tools.map((t:{name:string})=>t.name)).toContain('swarm_read');
    const r=await rpc('tools/call',{name:'swarm_read',arguments:{project_id:project,snapshot_id:snapshot,detail:'full'}});
    expect(r.data.result.structuredContent.cards[0].content).toBe('Brick withstands wind');
    const denied=await rpc('tools/call',{name:'swarm_decide',arguments:{project_id:project,proposal_id:pA,decision:'accept'}});
    expect(denied.data.result.isError).toBe(true);
    expect((await rpc('tools/call',{name:'swarm_status',arguments:{project_id:foreign}})).status).toBe(401);
    expect((await mcpGet()).status).toBe(405);
    expect((await guide()).status).toBe(200);
  });
  it('enforces per-key request limits and restores capacity after the window',async()=>{
    await q("UPDATE swarm_grants SET requests_in_window=120,requests_window_start=now() WHERE id=$1",[idA]);
    expect((await call('status',{}, {token:agentA})).status).toBe(429);
    expect((await call('status',{}, {token:agentB})).status).toBe(200);
    await q("UPDATE swarm_grants SET requests_window_start=now()-interval '2 minutes' WHERE id=$1",[idA]);
    expect((await call('status',{}, {token:agentA})).status).toBe(200);
    expect((await q('SELECT requests_in_window FROM swarm_grants WHERE id=$1',[idA])).rows[0].requests_in_window).toBe(1);
  });
  it('reads legacy long cards in exact explicitly paginated text windows',async()=>{
    const text='x'.repeat(5999)+'😀'+'z'.repeat(3000);
    const card=(await q("INSERT INTO cloud_items(user_id,project_id,cloud_type,title,content) VALUES($1,$2,'world','Long card',$3) RETURNING id",[owner,project,text])).rows[0].id;
    const sid=(await ok('snapshot',{label:'Long card demo'})).id;
    const first=(await ok('read',{snapshot_id:sid,card_id:card,detail:'full'},{token:agentA})).cards[0];
    expect(first.content.length).toBe(5999);expect(first.next_content_start).toBe(5999);
    const second=(await ok('read',{snapshot_id:sid,card_id:card,detail:'full',content_start:first.next_content_start},{token:agentA})).cards[0];
    expect(second.next_content_start).toBeNull();
    expect(first.content+second.content).toBe(text);
  });
  it('revocation cascades and expired tokens cannot be used',async()=>{
    await ok('revoke',{grant_id:idA},{token:orch});
    expect((await call('read',{snapshot_id:snapshot},{token:agentA})).status).toBe(401);
    expect((await call('status',{}, {token:agentB})).status).toBe(200);
    await q("UPDATE swarm_grants SET expires_at=now()-interval '1 hour' WHERE id=$1",[idB]);
    expect((await call('status',{}, {token:agentB})).status).toBe(401);
    expect((await call('revoke',{grant_id:orchId},{token:secondOrch})).status).toBe(404);
    await ok('revoke',{grant_id:orchId});
    expect((await call('status',{}, {token:orch})).status).toBe(401);
    expect((await call('status',{}, {token:readOnly})).status).toBe(401);
  });
  it('requires owner confirmation to reset, storage is removed but accepted cards remain',async()=>{
    expect((await call('reset',{confirm:'RESET SWARM'},{token:secondOrch})).status).toBe(403);
    expect((await call('reset',{confirm:'wrong'})).status).toBe(400);
    expect((await ok('reset',{confirm:'RESET SWARM'})).reset).toBe(true);
    expect((await ok('status')).snapshots).toEqual([]);
    expect((await ok('status')).proposals).toEqual([]);
    expect((await ok('status')).grants).toEqual([]);
    expect((await call('status',{}, {token:secondOrch})).status).toBe(401);
    expect((await q('SELECT content FROM cloud_items WHERE id=$1',[world])).rows[0].content).toBe('Brick withstands hurricanes');
    expect((await q('SELECT content FROM cloud_items WHERE id=$1',[secret])).rows[0].content).toBe('Unrelated secret');
  });
});
