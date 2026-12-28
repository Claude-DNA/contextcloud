// Isolated route integration tests with a real in-memory PostgreSQL engine. No production credentials,
// network provider or external publication is used.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';
import { parseCloudFile, type CloudFile } from './cloud-file';
import { ensureSchema, runMigrations } from './migrations';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  query: vi.fn(),
  isDbAvailable: vi.fn(async () => true),
  getClient: vi.fn(),
  getAiConfig: vi.fn(),
  generateJson: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ getAuthUserId: mocks.auth }));
vi.mock('@/lib/db', () => mocks);
vi.mock('@/lib/ai-key', () => ({
  getAiConfig: mocks.getAiConfig,
  noKeyResponse: () => new Response(JSON.stringify({error:'key required'}), {status:402}),
  aiErrorResponse: () => new Response(JSON.stringify({error:'AI failed'}), {status:502}),
}));
vi.mock('@/lib/ai', () => ({ generateJson: mocks.generateJson }));

import * as cloudImport from '@/app/api/v1/import/cloud-file/route';
import * as cloudExport from '@/app/api/v1/projects/[id]/cloud-file/route';
import * as projects from '@/app/api/v1/projects/route';
import * as cloud from '@/app/api/v1/cloud-items/route';
import * as nodeList from '@/app/api/v1/cloud-items/to-nodes/route';
import * as attachment from '@/app/api/v1/arc-scenes/attach/route';
import * as arcItems from '@/app/api/v1/arc-scenes/[arc_item_id]/items/route';
import * as publishCloud from '@/app/api/v1/publish-cloud/route';
import * as flowPublish from '@/app/api/v1/publish/route';
import * as flowDraft from '@/app/api/v1/flows/draft/route';
import * as drafts from '@/app/api/v1/drafts/route';
import * as draftItem from '@/app/api/v1/drafts/[id]/route';

const db = new PGlite();
const user = 'studio-qa-user';
const other = 'studio-qa-other';
let projectId = '';
let otherProjectId = '';
let importedId = '';
let draftId = '';
let failSecondImportBatch = false;
let importInsertCount = 0;
const request = (path: string, method = 'GET', data?: unknown) => new NextRequest(`http://localhost:3192${path}`, {
  method,
  ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
});
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const count = async (s: string, p: unknown[] = []) => Number((await db.query<{n:number}>(s,p)).rows[0]?.n || 0);
const query = async (text: string, params: unknown[] = []) => {
  if (failSecondImportBatch && text.includes('INSERT INTO cloud_items (user_id, project_id, cloud_type') && ++importInsertCount === 2) {
    throw new Error('QA injected failure after the first import batch');
  }
  // pg supports a multi-statement migration script; PGlite's exec handles those scripts.
  const result = await db.query(text, params).catch(async e => {
    if (!params.length && String(e).includes('multiple commands')) {
      await db.exec(text);
      return { rows: [], affectedRows: 0 };
    }
    throw e;
  });
  return { ...result, rowCount: result.affectedRows ?? result.rows.length };
};

const sample = {
  format:'context-cloud', version: 1, exported_at:'2026-12-27T00:00:00Z', generator:'qa',
  cloud:{ title:'QA import', description:'Description', genre:'Sci-fi', creator_name:'Original author',
    rights:'public_domain', source_title:'Source', source_author:'Source author', slug:'old-public-slug',
    url:'https://contextube.example/cloud/old-public-slug', cover:{url:'https://example.org/cover.webp',alt:'Cover'} },
  elements:[{kind:'plot',title:'A scene',text:'Evidence scene',metadata:{act:'I',source_quote:'Evidence',tags:['plot']}},
    {kind:'characters',title:'A person',text:'Evidence person',metadata:{aliases:['A'],tags:['character']},image:{url:'https://example.org/person.webp',credit:'Creator'}},
    ...['stage','universe','ideas','references'].map(kind=>({kind,title:`QA ${kind}`,text:`Evidence ${kind}`,metadata:{source_quote:`Evidence ${kind}`}}))],
};
beforeAll(async () => {
  mocks.query.mockImplementation(query);
  mocks.getClient.mockImplementation(async () => ({ query, release: () => {} }));
  mocks.auth.mockResolvedValue(user);
  await ensureSchema();
  await db.query('INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,$3,$4),($5,$6,$7,$8)', [user,'qa@example.org','QA Person','hash',other,'other@example.org','Other Person','hash']);
  const create = await projects.POST(request('/api/v1/projects', 'POST', {title:'Project QA'}));
  expect(create.status).toBe(201);
  projectId = (await create.json()).project.id;
  mocks.auth.mockResolvedValue(other);
  const second = await projects.POST(request('/api/v1/projects', 'POST', {title:'Other Project'}));
  otherProjectId = (await second.json()).project.id;
  mocks.auth.mockResolvedValue(user);
}, 60_000);
afterEach(() => {
  mocks.auth.mockResolvedValue(user);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  failSecondImportBatch = false;
});
afterAll(async () => { await db.close(); });

describe.sequential('Studio production routes, isolated PostgreSQL', () => {
  it('blocks unauthenticated project and import operations', async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await projects.GET(request('/api/v1/projects'))).status).toBe(401);
    expect((await cloudImport.POST(request('/api/v1/import/cloud-file','POST',sample))).status).toBe(401);
  });
  it('imports all six cloud categories and round-trips author, rights, source quote, tags, images and order', async () => {
    const data = process.env.QA_CLOUD_FIXTURE ? JSON.parse(readFileSync(process.env.QA_CLOUD_FIXTURE, 'utf8')) : sample;
    const expected = parseCloudFile(data);
    expect(expected).toHaveProperty('file');
    if (!('file' in expected)) throw new Error(expected.error);
    const input = await cloudImport.POST(request('/api/v1/import/cloud-file','POST',data));
    expect(input.status).toBe(200);
    const info = await input.json();
    importedId = info.project.id;
    expect(info.imported).toBe(expected.file.elements.length);
    const exportResult = await cloudExport.GET(request('/api/v1/projects/'+importedId+'/cloud-file?download=0'),ctx(importedId));
    expect(exportResult.status).toBe(200);
    const value: CloudFile = await exportResult.json();
    const again = parseCloudFile(value);
    expect(again).toHaveProperty('file');
    if (!('file' in again)) throw new Error(again.error);
    // Export groups by the canonical kind ordering; compare ordered contents within each category.
    for (const kind of ['plot','characters','stage','universe','ideas','references']) {
      expect(again.file.elements.filter(e=>e.kind===kind)).toEqual(expected.file.elements.filter(e=>e.kind===kind));
    }
    for (const key of ['title','description','genre','creator_name','rights','source_title','source_author','purchase_url','cover'] as const) {
      expect(again.file.cloud[key]).toEqual(expected.file.cloud[key]);
    }
    expect(value.cloud.slug).toBeUndefined(); // importing someone's file never claims the source's URL.
    expect(value.cloud.url).toBeUndefined();
    expect(value.elements.length).toBe(expected.file.elements.length);
  });
  it('cannot read or append to someone else’s project', async () => {
    expect((await cloudExport.GET(request('/api/v1/projects/'+otherProjectId+'/cloud-file'),ctx(otherProjectId))).status).toBe(404);
    expect((await cloudImport.POST(request('/api/v1/import/cloud-file?project_id='+otherProjectId,'POST',sample))).status).toBe(404);
    expect((await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'characters',title:'Wrong owner',project_id:otherProjectId}))).status).toBe(404);
  });
  it('rolls back a new project and first batch when a later import batch fails', async () => {
    const before = await count('SELECT count(*)::int AS n FROM projects WHERE user_id=$1',[user]);
    const itemsBefore = await count('SELECT count(*)::int AS n FROM cloud_items WHERE user_id=$1',[user]);
    failSecondImportBatch = true;
    importInsertCount = 0;
    const big = {...sample,cloud:{title:'Rollback fixture'},elements:Array.from({length:101},(_,i)=>({kind:'plot',title:'b'+i,text:'beat'}))};
    expect((await cloudImport.POST(request('/api/v1/import/cloud-file','POST',big))).status).toBe(500);
    expect(await count('SELECT count(*)::int AS n FROM projects WHERE user_id=$1',[user])).toBe(before);
    expect(await count('SELECT count(*)::int AS n FROM cloud_items WHERE user_id=$1',[user])).toBe(itemsBefore);
  });
  it('returns real UUIDs with graph IDs and persists idempotent arc attachment within project only', async () => {
    const tick = async (kind: string, title: string, id: string) => {
      const res = await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:kind,title,project_id:id}));
      expect(res.status).toBe(201);
      return (await res.json()).item.id as string;
    };
    const sceneId = await tick('arc','Scene',projectId);
    const itemId = await tick('characters','Actor',projectId);
    const wrongId = await tick('characters','Other story actor',importedId);
    const list = await (await nodeList.GET(request('/api/v1/cloud-items/to-nodes?project_id='+projectId))).json();
    const person = list.nodes.find((n: {item_id:string})=>n.item_id===itemId);
    expect(person).toMatchObject({id:'cloud_'+itemId,item_id:itemId});
    const attachReq = (id:string) => request('/api/v1/arc-scenes/attach','POST',{cloud_item_id:id,arc_item_id:sceneId});
    expect((await attachment.POST(attachReq(person.item_id))).status).toBe(200);
    expect((await attachment.POST(attachReq(person.item_id))).status).toBe(200);
    expect((await attachment.POST(attachReq(person.id))).status).toBe(400);
    expect((await attachment.POST(attachReq(wrongId))).status).toBe(400);
    const listRes = await arcItems.GET(request('/api/v1/arc-scenes/'+sceneId+'/items'),{params:Promise.resolve({arc_item_id:sceneId})});
    expect((await listRes.json()).items).toHaveLength(1);
    expect((await attachment.DELETE(request('/api/v1/arc-scenes/attach','DELETE',{cloud_item_id:itemId,arc_item_id:sceneId}))).status).toBe(200);
    expect(await count('SELECT count(*)::int AS n FROM cloud_item_scenes WHERE arc_item_id=$1',[sceneId])).toBe(0);
  });
  it('clear category in the selected project leaves all other projects untouched', async () => {
    const before = await count("SELECT count(*)::int AS n FROM cloud_items WHERE project_id=$1 AND cloud_type='characters'",[importedId]);
    expect(before).toBeGreaterThan(0);
    const del = await cloud.DELETE(request('/api/v1/cloud-items?type=characters&project_id='+projectId,'DELETE'));
    expect(del.status).toBe(200);
    expect(await count("SELECT count(*)::int AS n FROM cloud_items WHERE project_id=$1 AND cloud_type='characters'",[projectId])).toBe(0);
    expect(await count("SELECT count(*)::int AS n FROM cloud_items WHERE project_id=$1 AND cloud_type='characters'",[importedId])).toBe(before);
  });
  it('draft persistence removes embedded AI keys and enforces ownership', async () => {
    const create = await drafts.POST(request('/api/v1/drafts','POST',{title:'Visual QA',type:'graph',canvas:{nodes:[{id:'ai',data:{apiKey:'not-a-real-key',label:'AI'}}],edges:[]}}));
    expect(create.status).toBe(201);
    draftId = (await create.json()).draft.id;
    const result = await draftItem.GET(request('/api/v1/drafts/'+draftId),ctx(draftId));
    const value = (await result.json()).draft;
    expect(value.canvas_json.nodes[0].data).toEqual({label:'AI'});
    mocks.auth.mockResolvedValue(other);
    expect((await draftItem.GET(request('/api/v1/drafts/'+draftId),ctx(draftId))).status).toBe(404);
    expect((await drafts.PUT(request('/api/v1/drafts','PUT',{id:draftId,title:'unauthorized'}))).status).toBe(404);
  });
  it('cloud dry-run previews exact owner and source without outbound publication or local status change', async () => {
    const out = vi.fn();
    vi.stubGlobal('fetch', out);
    const res = await publishCloud.POST(request('/api/v1/publish-cloud','POST',{ project_id:importedId, dry_run:true,owner:'spoofed' }));
    expect(res.status).toBe(200);
    const preview = (await res.json()).preview;
    expect(preview.owner).toBe('studio:'+user);
    const source = (await db.query<{cloud_file_meta:Record<string,unknown>}>('SELECT cloud_file_meta FROM projects WHERE id=$1',[importedId])).rows[0].cloud_file_meta;
    expect(preview.rights).toBe(source.rights);
    expect(preview.source_author).toBe(source.source_author);
    expect(out).not.toHaveBeenCalled();
    expect(await count('SELECT count(*)::int AS n FROM projects WHERE id=$1 AND cloud_slug IS NOT NULL',[importedId])).toBe(0);
  });
  it('rejects oversized cloud elements without silently truncating or sending them', async () => {
    const add = await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'world',title:'Long element',content:'x'.repeat(6001),project_id:projectId}));
    expect(add.status).toBe(201);
    const net = vi.fn();
    vi.stubGlobal('fetch', net);
    const pub = await publishCloud.POST(request('/api/v1/publish-cloud','POST',{project_id:projectId,dry_run:true}));
    expect(pub.status).toBe(400);
    expect((await pub.json()).error).toContain('6,000-character');
    expect(net).not.toHaveBeenCalled();
  });
  it('cloud publication rejects malformed receipt and only updates after verified mock response', async () => {
    vi.stubEnv('CONTEXTUBE_PUBLISH_KEY','qa-no-real-key');
    vi.stubEnv('CONTEXTUBE_URL','https://example.invalid');
    const fetchMock = vi.fn(async () => new Response('{}',{status:200}));
    vi.stubGlobal('fetch', fetchMock);
    const pub = () => publishCloud.POST(request('/api/v1/publish-cloud','POST',{project_id:importedId}));
    expect((await pub()).status).toBe(502);
    expect(await count('SELECT count(*)::int AS n FROM projects WHERE id=$1 AND cloud_slug IS NOT NULL',[importedId])).toBe(0);
    fetchMock.mockRejectedValueOnce(new Error('QA timeout'));
    expect((await pub()).status).toBe(502);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({cloud:{slug:'qa-only',url:'https://example.invalid/cloud/qa-only'},element_count:6,created:true}),{status:201}));
    expect((await pub()).status).toBe(200);
    expect(await count("SELECT count(*)::int AS n FROM projects WHERE id=$1 AND cloud_slug='qa-only'",[importedId])).toBe(1);
  });
  it('flow publication validates evidence, owner, foreign draft, receipt and deferred persistence', async () => {
    vi.stubEnv('CONTEXTUBE_PUBLISH_KEY','qa-no-real-key');
    vi.stubEnv('CONTEXTUBE_URL','https://example.invalid');
    const net = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}',{status:200}));
    vi.stubGlobal('fetch',net);
    const pub = (data:unknown) => flowPublish.POST(request('/api/v1/publish','POST',data));
    const invalid = { title:'QA flow', chunks:[{ id:'c', layer:2, type:'idea', text:'Missing quote' }] };
    expect((await pub(invalid)).status).toBe(400);
    const valid = {...invalid, chunks:[{...invalid.chunks[0],source_quote:'Evidence'}],draftId,owner:'spoofed'};
    mocks.auth.mockResolvedValue(other);
    expect((await pub(valid)).status).toBe(404);
    expect(net).not.toHaveBeenCalled();
    mocks.auth.mockResolvedValue(user);
    expect((await pub(valid)).status).toBe(502);
    expect(await count("SELECT count(*)::int AS n FROM cloud_drafts WHERE id=$1 AND status='draft'",[draftId])).toBe(1);
    expect(JSON.parse(String(net.mock.calls[0][1].body)).owner).toBe('studio:'+user);
    net.mockResolvedValueOnce(new Response(JSON.stringify({content:{id:'qa-id',slug:'qa-flow'}}),{status:201}));
    expect((await pub(valid)).status).toBe(200);
    expect(await count("SELECT count(*)::int AS n FROM cloud_drafts WHERE id=$1 AND status='published'",[draftId])).toBe(1);
  });
  it('AI drafting marks invented quotations as unverified without using a live model', async () => {
    mocks.getAiConfig.mockResolvedValue({provider:'mock',model:'mock',apiKey:'not-real'});
    const source = await db.query<{content:string}>("SELECT content FROM cloud_items WHERE project_id=$1 LIMIT 1",[importedId]);
    const quoted = source.rows[0].content;
    mocks.generateJson.mockResolvedValue({description:'QA',chunks:[
      {layer:2,type:'idea',text:'Supported idea',source_quote:quoted},
      {layer:2,type:'idea',text:'Invented idea',source_quote:'NONEXISTENT QA QUOTE 123456'},
    ]});
    const res = await flowDraft.POST(request('/api/v1/flows/draft','POST',{project_id:importedId}));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.unverified).toBe(1);
    expect(body.chunks[0].quote_unverified).toBeUndefined();
    expect(body.chunks[1].quote_unverified).toBe(true);
  });
});

import * as cardUpdate from '@/app/api/v1/cloud-items/[id]/route';
import * as cardAlternatives from '@/app/api/v1/cloud-items/[id]/alternatives/route';
import * as ideaUpdate from '@/app/api/v1/ideas/[id]/route';

describe.sequential('Opt-in context alternatives', () => {
  it('retains the full previous card atomically, excludes it from current context, and swaps without losing either version', async () => {
    const create = await cloud.POST(request('/api/v1/cloud-items','POST',{
      cloud_type:'world',title:'Original rule',content:'The wolf cannot break brick.',tags:['original'],metadata:{scope:'local',source_quote:'brick'},project_id:projectId
    }));
    expect(create.status).toBe(201);
    const id = (await create.json()).item.id;
    const path = '/api/v1/cloud-items/'+id;
    const patch = await cardUpdate.PATCH(request(path,'PATCH',{title:'New rule',content:'The wolf can break brick.',tags:['new'],metadata:{scope:'world'},retain_previous:true,alternative_label:'Earlier premise'}),ctx(id));
    expect(patch.status).toBe(200);
    const canonical = (await patch.json()).item;
    expect(canonical.content).toBe('The wolf can break brick.');
    const list = await cardAlternatives.GET(request(path+'/alternatives'),ctx(id));
    expect(list.status).toBe(200);
    const alt = (await list.json()).alternatives;
    expect(alt).toHaveLength(1);
    expect(alt[0]).toMatchObject({label:'Earlier premise',title:'Original rule',content:'The wolf cannot break brick.',tags:['original'],metadata:{scope:'local',source_quote:'brick'}});
    expect(alt[0].original_updated_at).toBeTruthy();
    const graph = await nodeList.GET(request('/api/v1/cloud-items/to-nodes?project_id='+projectId));
    const graphNodes = (await graph.json()).nodes;
    expect(graphNodes.filter((n:any)=>n.item_id===id)).toHaveLength(1);
    expect(graphNodes.find((n:any)=>n.item_id===id).content).toBe(canonical.content);
    const exported = await cloudExport.GET(request('/api/v1/projects/'+projectId+'/cloud-file'),ctx(projectId));
    expect(JSON.stringify(await exported.json())).not.toContain('The wolf cannot break brick.');
    // Unchanged opt-in saves and regular saves do not add alternatives.
    expect((await cardUpdate.PATCH(request(path,'PATCH',{content:canonical.content,retain_previous:true}),ctx(id))).status).toBe(200);
    expect((await cardUpdate.PATCH(request(path,'PATCH',{content:'The wolf can even break brick.'}),ctx(id))).status).toBe(200);
    expect((await (await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).json()).alternatives).toHaveLength(1);
    mocks.auth.mockResolvedValue(other);
    expect((await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).status).toBe(404);
    expect((await cardAlternatives.POST(request(path+'/alternatives','POST',{alternative_id:alt[0].id}),ctx(id))).status).toBe(404);
    expect((await cardUpdate.PATCH(request(path,'PATCH',{content:'malicious',retain_previous:true}),ctx(id))).status).toBe(404);
    mocks.auth.mockResolvedValue(user);
    const restore = await cardAlternatives.POST(request(path+'/alternatives','POST',{alternative_id:alt[0].id}),ctx(id));
    expect(restore.status).toBe(200);
    expect((await restore.json()).item).toMatchObject({id,title:'Original rule',content:'The wolf cannot break brick.',tags:['original'],metadata:{scope:'local',source_quote:'brick'}});
    const rest = (await (await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).json()).alternatives;
    expect(rest).toHaveLength(2);
    expect(rest.map((a:any)=>a.content)).toContain('The wolf can even break brick.');
    expect(rest.map((a:any)=>a.content)).toContain('The wolf cannot break brick.');
    expect((await cardUpdate.DELETE(request(path,'DELETE'),ctx(id))).status).toBe(200);
    expect(await count('SELECT count(*)::int AS n FROM cloud_item_alternatives WHERE cloud_item_id=$1',[id])).toBe(0);
  });
  it('works for the special Ideas editor and preserves its original title and metadata',async()=>{
    const created=await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'ideas',title:'Old idea',content:'Old theme.',metadata:{weight:2},project_id:projectId}));
    const id=(await created.json()).item.id;
    const response=await ideaUpdate.PUT(request('/api/v1/ideas/'+id,'PUT',{text:'Revised theme.',retain_previous:true}),ctx(id));
    expect(response.status).toBe(200);
    expect((await response.json()).idea.text).toBe('Revised theme.');
    const alt=(await (await cardAlternatives.GET(request('/api/v1/cloud-items/'+id+'/alternatives'),ctx(id))).json()).alternatives;
    expect(alt).toHaveLength(1);
    expect(alt[0]).toMatchObject({title:'Old idea',content:'Old theme.',metadata:{weight:2}});
  });
});

describe.sequential('Bounded saved-edit undo history',()=>{
  it('retains only ten previous saved edits, undoes repeatedly, preserves named alternatives, and rejects other owners',async()=>{
    const created=await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'world',title:'Rule',content:'Version 0',project_id:projectId}));
    const id=(await created.json()).item.id;
    const path='/api/v1/cloud-items/'+id;
    for(let i=1;i<=12;i++){
      const r=await cardUpdate.PATCH(request(path,'PATCH',{content:'Version '+i,retain_previous:i===1,alternative_label:'Original'}),ctx(id));
      expect(r.status).toBe(200);
    }
    const list=async()=> (await (await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).json());
    const undo=()=>cardAlternatives.POST(request(path+'/alternatives','POST',{action:'undo'}),ctx(id));
    expect((await list()).history_count).toBe(10);
    expect((await list()).alternatives.map((a:any)=>a.content)).toEqual(['Version 0']);
    expect((await cardUpdate.PATCH(request(path,'PATCH',{content:'Version 12'}),ctx(id))).status).toBe(200);
    expect((await list()).history_count).toBe(10);
    mocks.auth.mockResolvedValue(other);
    expect((await undo()).status).toBe(404);
    mocks.auth.mockResolvedValue(user);
    for(let i=11;i>=2;i--){
      const r=await undo();
      expect(r.status).toBe(200);
      expect((await r.json()).item.content).toBe('Version '+i);
      expect((await list()).history_count).toBe(i-2);
    }
    expect((await undo()).status).toBe(409);
    expect((await list()).alternatives.map((a:any)=>a.content)).toEqual(['Version 0']);
    // Direct metadata/final-state edits, such as illustration and state routes, are logged too.
    await db.query("UPDATE cloud_items SET metadata = $2::jsonb, final_state_manual = 'changed' WHERE id=$1",[id,JSON.stringify({example:true})]);
    expect((await list()).history_count).toBe(1);
    const restored=await undo();expect(restored.status).toBe(200);
    expect((await restored.json()).item).toMatchObject({metadata:{},final_state_manual:null});
    // Explicitly deleting a named copy does not affect the active card or history.
    const alt=(await list()).alternatives[0];
    mocks.auth.mockResolvedValue(other);
    expect((await cardAlternatives.DELETE(request(path+'/alternatives?alternative_id='+alt.id,'DELETE'),ctx(id))).status).toBe(404);
    mocks.auth.mockResolvedValue(user);
    expect((await cardAlternatives.DELETE(request(path+'/alternatives?alternative_id='+alt.id,'DELETE'),ctx(id))).status).toBe(200);
    expect((await list()).alternatives).toHaveLength(0);
    expect((await list()).history_count).toBe(0);
  });
  it('does not keep a partially applied mutation when a transaction rolls back',async()=>{
    const created=await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'characters',title:'Person',content:'Before',project_id:projectId}));
    const id=(await created.json()).item.id;
    await db.query('BEGIN');
    await db.query("UPDATE cloud_items SET content='Uncommitted' WHERE id=$1",[id]);
    await db.query('ROLLBACK');
    expect(await count('SELECT count(*)::int AS n FROM cloud_item_history WHERE cloud_item_id=$1',[id])).toBe(0);
    expect((await db.query('SELECT content FROM cloud_items WHERE id=$1',[id])).rows[0]).toEqual({content:'Before'});
  });
});

describe.sequential('Immutable context baseline',()=>{
  it('keeps a new card baseline through ordinary changes, history pruning, named alternatives, and selection',async()=>{
    const created=await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'characters',title:'Wolf',content:'Original premise',tags:['original'],metadata:{role:'antagonist'},project_id:projectId}));
    const id=(await created.json()).item.id, path='/api/v1/cloud-items/'+id;
    const list=async()=> (await (await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).json());
    const base=(await list()).baseline;
    expect(base).toMatchObject({origin:'initial',title:'Wolf',content:'Original premise',tags:['original'],metadata:{role:'antagonist'},is_current:true});
    for(let i=1;i<=12;i++)expect((await cardUpdate.PATCH(request(path,'PATCH',{content:'Premise '+i,retain_previous:i===3,alternative_label:'Branch A'}),ctx(id))).status).toBe(200);
    const after=await list();
    expect(after.baseline).toEqual({...base,is_current:false});
    expect(after.history_count).toBe(10);
    const alt=after.alternatives[0];
    expect(alt).toMatchObject({label:'Branch A',content:'Premise 2',is_current:false});
    expect((await cardAlternatives.POST(request(path+'/alternatives','POST',{alternative_id:alt.id}),ctx(id))).status).toBe(200);
    expect((await list()).alternatives.find((a:any)=>a.id===alt.id).is_current).toBe(true);
    mocks.auth.mockResolvedValue(other);
    expect((await cardAlternatives.POST(request(path+'/alternatives','POST',{action:'baseline'}),ctx(id))).status).toBe(404);
    expect((await cardAlternatives.GET(request(path+'/alternatives'),ctx(id))).status).toBe(404);
    mocks.auth.mockResolvedValue(user);
    const restored=await cardAlternatives.POST(request(path+'/alternatives','POST',{action:'baseline'}),ctx(id));
    expect(restored.status).toBe(200);
    expect((await restored.json()).item).toMatchObject({id,content:'Original premise',tags:['original'],metadata:{role:'antagonist'}});
    expect((await list()).baseline).toEqual(base);
    expect((await list()).alternatives.some((a:any)=>a.id===alt.id)).toBe(true);
    const exportResult=await cloudExport.GET(request('/api/v1/projects/'+projectId+'/cloud-file'),ctx(projectId));
    const file=await exportResult.json();
    expect(file.elements.find((e:any)=>e.title==='Wolf')).toMatchObject({text:'Original premise'});
    expect(JSON.stringify(file)).not.toContain('Premise 12');
    expect((await cardUpdate.DELETE(request(path,'DELETE'),ctx(id))).status).toBe(200);
    expect(await count('SELECT count(*)::int AS n FROM cloud_item_baselines WHERE cloud_item_id=$1',[id])).toBe(0);
  });
  it('recovers only the earliest available version on a schema upgrade and marks existing-only baselines honestly',async()=>{
    // Simulate a database running v13 before the baseline feature was installed.
    await db.exec('DROP TRIGGER studio_card_baseline ON cloud_items; DROP TABLE cloud_item_baselines;');
    const make=async(title:string)=>{
      const r=await cloud.POST(request('/api/v1/cloud-items','POST',{cloud_type:'world',title,content:'Version 0',project_id:projectId}));
      return (await r.json()).item.id as string;
    };
    const withHistory=await make('History-only rule');
    const withNamed=await make('Pinned rule');
    const withNone=await make('Existing card');
    for(let i=1;i<=12;i++){
      await cardUpdate.PATCH(request('/api/v1/cloud-items/'+withHistory,'PATCH',{content:'Version '+i}),ctx(withHistory));
      await cardUpdate.PATCH(request('/api/v1/cloud-items/'+withNamed,'PATCH',{content:'Version '+i,retain_previous:i===1}),ctx(withNamed));
    }
    expect(await runMigrations()).toBe(true);
    const versions=async(id:string)=> (await (await cardAlternatives.GET(request('/api/v1/cloud-items/'+id+'/alternatives'),ctx(id))).json()).baseline;
    expect(await versions(withHistory)).toMatchObject({origin:'recovered',content:'Version 2',is_current:false});
    expect(await versions(withNamed)).toMatchObject({origin:'recovered',content:'Version 0',is_current:false});
    expect(await versions(withNone)).toMatchObject({origin:'existing',content:'Version 0',is_current:true});
    expect(await runMigrations()).toBe(true);
    expect(await versions(withHistory)).toMatchObject({origin:'recovered',content:'Version 2',is_current:false});
  });
});
