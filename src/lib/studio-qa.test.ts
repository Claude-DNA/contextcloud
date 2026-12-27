// Isolated route integration tests with a real in-memory PostgreSQL engine. No production credentials,
// network provider or external publication is used.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';
import { parseCloudFile, type CloudFile } from './cloud-file';
import { ensureSchema } from './migrations';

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
