import { beforeEach,describe,expect,it,vi } from 'vitest';
import { load,resetPractice,practiceRequest,SOURCE,SAMPLE_FLOW,PRACTICE_ID } from './data';
import { validateFlow } from '@/lib/flow';
import { readIdentity } from '@/lib/engine/identity';
const request=(path:string,method='GET',body?:unknown)=>practiceRequest(path,{method,...(body?{body:JSON.stringify(body)}:{})});
describe('native Studio learning sandbox',()=>{
 beforeEach(()=>resetPractice());
 it('uses an isolated project and never sends requests to a network',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('no network'));
  try{const res=await request('/api/v1/projects');expect((await res.json()).projects[0].id).toBe(PRACTICE_ID);expect((await request('/api/v1/publish','POST',{})).status).toBe(403);expect((await request('/api/v1/user/settings','PUT',{})).status).toBe(403);expect((await request('/api/wallet/checkout','POST',{})).status).toBe(403);expect(fetch).not.toHaveBeenCalled()}finally{fetch.mockRestore()}
 });
 it('provides actual flow chunks and a supporting exact quotation',async()=>{
  const d=await (await request('/api/v1/flows/draft','POST',{})).json();
  expect(d.chunks.map((c:any)=>c.layer)).toEqual([1,2,3,4,5]);expect(SOURCE.includes(SAMPLE_FLOW[1].source_quote!)).toBe(true);expect(validateFlow(d.title,d.chunks,{rights:'own'})).toEqual([]);
  const saved=await (await request('/api/v1/drafts','POST',{title:d.title,type:'flow',layers:d.chunks})).json();expect(load().milestones).toContain('flow-saved');expect((await(await request('/api/v1/drafts/'+saved.draft.id)).json()).draft.layers_json).toEqual(d.chunks)
 });
 it('creates and updates practice cards without altering seed data on reset',async()=>{
  const created=await(await request('/api/v1/cloud-items','POST',{cloud_type:'arc',title:'New scene',content:'New event'})).json();expect((await request('/api/v1/cloud-items/'+created.item.id,'PATCH',{title:'Edited scene'})).ok).toBe(true);expect(load().items.find(i=>i.id===created.item.id)?.title).toBe('Edited scene');expect((await request('/api/v1/cloud-items/real-id','DELETE')).status).toBe(404);resetPractice();expect(load().items.length).toBe(16)
 });
 it('generates a portable identity, casts real states and pins a real formula to the graph',async()=>{
  const res=await(await request('/api/v1/engine/generate','POST',{mode:'generate',description:'An inspector'})).json();
  const id=readIdentity(res.character);expect(id.name).toBe('Hazel');
  const newChar=await(await request('/api/v1/cloud-items','POST',{cloud_type:'characters',title:id.name,content:id.summary,metadata:{engine:{identity:id}}})).json();
  const scene=await(await request('/api/v1/cloud-items','POST',{cloud_type:'arc',title:'The inspector arrives',content:'Hazel arrives'})).json();
  const states=(await(await request('https://contextube.ai/api/v1/states')).json()).states;
  const play=await(await request('/api/v1/audition','POST',{cast:[{state:states[0],weight:30},{state:states[1],weight:70}],name:id.name,scene:'Hazel warns the pigs at the brick house.'})).json();
  expect(play.formula.base.length).toBeGreaterThan(0);const response=await request('/api/v1/cloud-items/'+newChar.item.id+'/state-arc','POST',{beat:scene.item.title,state:'Calm',formula:{base:['hope'],missing:['fear'],modifier:'calm'},audition:play.take});
  expect(response.ok).toBe(true);const g=await(await request('/api/v1/graph-build','POST',{scene_ids:[scene.item.id]})).json();
  const after=g.nodes.find((n:any)=>n.id==='stateout_'+newChar.item.id+'_'+scene.item.id);expect(after.data.stateFormula.base).toEqual(['hope','fear']);expect(g.edges.every((e:any)=>g.nodes.some((n:any)=>n.id===e.source)&&g.nodes.some((n:any)=>n.id===e.target))).toBe(true)
 });
 it('uses valid stage/world and theme handles in the source graph',async()=>{
  const g=await(await request('/api/v1/graph-build','POST',{})).json();expect(g.nodes.some((n:any)=>n.type==='stageIn')).toBe(true);expect(g.edges.some((e:any)=>e.targetHandle==='plot')).toBe(true)
 });
 it('uses different prepared visual examples by style',async()=>{
  await request('/api/v1/projects/'+PRACTICE_ID+'/illustration-style','PUT',{style:'Graphic novel'});
  const first=await(await request('/api/v1/cloud-items/learn-wolf/illustrate','POST',{})).json();expect(first.image.url).toContain('wolf-graphic.svg');
  await request('/api/v1/projects/'+PRACTICE_ID+'/illustration-style','PUT',{style:'Cinematic twilight'});const next=await(await request('/api/v1/cloud-items/learn-wolf/illustrate','POST',{})).json();expect(next.image.url).toContain('wolf-twilight.svg')
 });
})

describe('Russian native learning sandbox',()=>{
 it('localizes the same project and source, preserving stable card IDs and exact L2 evidence',async()=>{
  vi.stubGlobal('document',{documentElement:{lang:'ru'}});
  try{
   resetPractice();
   const p=await(await request('/api/v1/projects')).json();
   expect(p.projects[0].title).toBe('Три поросёнка · Учебный проект');
   expect(load().items.find(i=>i.id==='learn-first')?.title).toBe('Первый поросёнок');
   const d=await(await request('/api/v1/flows/draft','POST',{})).json();
   const {practiceSource,practiceStoragePrefix}=await import('./data');
   expect(practiceSource('ru')).toContain(d.chunks[1].source_quote);
   expect(d.chunks[1].source_quote).toBe('Волк попробовал ещё раз, но кирпичный дом устоял.');
   expect(validateFlow(d.title,d.chunks,{rights:'own'})).toEqual([]);
   expect(practiceStoragePrefix()).toBe('cc-learning-ru:');
   expect((await request('/api/v1/publish-cloud','POST',{})).status).toBe(403);
  }finally{vi.unstubAllGlobals()}
 });
 it('generates Russian identity, audition, graph and illustration samples without translation of canonical ids',async()=>{
  vi.stubGlobal('document',{documentElement:{lang:'ru'}});
  try{
   resetPractice();
   const id=readIdentity((await(await request('/api/v1/engine/generate','POST',{mode:'generate',description:'Строительный инспектор'})).json()).character);
   expect(id.name).toBe('Хейзел');expect(id.summary).toContain('инспектор');
   const newChar=await(await request('/api/v1/cloud-items','POST',{cloud_type:'characters',title:id.name,content:id.summary,metadata:{engine:{identity:id}}})).json();
   const scene=await(await request('/api/v1/cloud-items','POST',{cloud_type:'arc',title:'Приходит строительный инспектор',content:'Хейзел помогает'})).json();
   const states=(await(await request('https://contextube.ai/api/v1/states')).json()).states;
   expect(states[0].character).toBe('Первый поросёнок');expect(states[0].base).toEqual(['fear','shame']);
   const play=await(await request('/api/v1/audition','POST',{cast:[{state:states[0],weight:25},{state:states[1],weight:75}],name:id.name,scene:'Хейзел у кирпичного дома предупреждает братьев.'})).json();
   expect(play.take).toMatch(/^Хейзел.*[а-я]/i);
   expect((await request('/api/v1/cloud-items/'+newChar.item.id+'/state-arc','POST',{beat:scene.item.title,state:'Спокойствие',formula:{base:['hope'],missing:['fear'],modifier:'calm'},audition:play.take})).ok).toBe(true);
   const g=await(await request('/api/v1/graph-build','POST',{})).json();
   expect(g.nodes.some((n:any)=>n.data.title==='Состояние перед сценой')).toBe(true);
   expect(g.nodes.find((n:any)=>n.id==='stateout_'+newChar.item.id+'_'+scene.item.id).data.stateFormula.base).toEqual(['hope','fear']);
   await request('/api/v1/projects/'+PRACTICE_ID+'/illustration-style','PUT',{style:'Графический роман'});
   expect((await(await request('/api/v1/cloud-items/learn-wolf/illustrate','POST',{})).json()).image.url).toContain('wolf-graphic.svg');
  }finally{vi.unstubAllGlobals()}
 });
 it('keeps English practice separate from the Russian reset',()=>{
  resetPractice();
  expect(load().items.find(i=>i.id==='learn-first')?.title).toBe('First pig');
  vi.stubGlobal('document',{documentElement:{lang:'ru'}});
  try{resetPractice();expect(load().items.find(i=>i.id==='learn-first')?.title).toBe('Первый поросёнок')}finally{vi.unstubAllGlobals()}
  expect(load().items.find(i=>i.id==='learn-first')?.title).toBe('First pig');
 });
});

describe('practice card alternatives',()=>{
  beforeEach(()=>resetPractice());
  it('retains and switches a world rule without leaking the old rule into the graph or other cards',async()=>{
    const path='/api/v1/cloud-items/learn-breath';
    const initial=load().items.find(i=>i.id==='learn-breath')!;
    const old=initial.content;
    expect((await request(path,'PATCH',{content:'The wolf can break brick.',retain_previous:true,alternative_label:'Original rule'})).status).toBe(200);
    const alternatives=(await (await request(path+'/alternatives')).json()).alternatives;
    expect(alternatives).toHaveLength(1);
    expect(alternatives[0]).toMatchObject({label:'Original rule',content:old});
    const graph=(await (await request('/api/v1/cloud-items/to-nodes')).json()).nodes;
    expect(graph.find((n:any)=>n.item_id==='learn-breath').content).toBe('The wolf can break brick.');
    expect((await request('/api/v1/cloud-items/learn-wolf/alternatives','POST',{alternative_id:alternatives[0].id})).status).toBe(404);
    expect((await request(path+'/alternatives','POST',{alternative_id:alternatives[0].id})).status).toBe(200);
    expect(load().items.find(i=>i.id==='learn-breath')?.content).toBe(old);
    expect((await (await request(path+'/alternatives')).json()).alternatives.map((a:any)=>a.content)).toContain('The wolf can break brick.');
    resetPractice();
    expect((await (await request(path+'/alternatives')).json()).alternatives).toHaveLength(0);
  });
  it('uses the actual Ideas editor PUT operation with the same retention semantics',async()=>{
    const id='learn-preparation';
    const old=load().items.find(i=>i.id===id)!.content;
    const changed=await request('/api/v1/ideas/'+id,'PUT',{text:'Revised idea.',retain_previous:true});
    expect(changed.status).toBe(200);
    const a=(await (await request('/api/v1/cloud-items/'+id+'/alternatives')).json()).alternatives;
    expect(a[0].content).toBe(old);
    expect(load().items.find(i=>i.id===id)?.content).toBe('Revised idea.');
  });
});

describe('practice step back',()=>{
  beforeEach(()=>resetPractice());
  it('retains ten edits and leaves pinned alternatives untouched by undo',async()=>{
    const path='/api/v1/cloud-items/learn-breath';
    const original=load().items.find(i=>i.id==='learn-breath')!.content;
    for(let i=1;i<=12;i++)expect((await request(path,'PATCH',{content:'Version '+i,retain_previous:i===1})).ok).toBe(true);
    const list=async()=>await(await request(path+'/alternatives')).json();
    expect((await list()).history_count).toBe(10);
    for(let i=11;i>=2;i--){expect((await request(path+'/alternatives','POST',{action:'undo'})).ok).toBe(true);expect(load().items.find(i=>i.id==='learn-breath')?.content).toBe('Version '+i);}
    expect((await request(path+'/alternatives','POST',{action:'undo'})).status).toBe(409);
    expect((await list()).alternatives[0].content).toBe(original);
    expect((await request(path+'/alternatives','DELETE')).status).toBe(404);
    expect((await request(path+'/alternatives?alternative_id='+(await list()).alternatives[0].id,'DELETE')).ok).toBe(true);
    expect((await list()).alternatives).toHaveLength(0);
  });
});

describe('practice baseline',()=>{
  beforeEach(()=>resetPractice());
  it('preserves the seed baseline independently of history and branches',async()=>{
    const path='/api/v1/cloud-items/learn-breath';
    const list=async()=>await(await request(path+'/alternatives')).json();
    const base=(await list()).baseline;
    expect(base).toMatchObject({is_current:true,origin:'initial'});
    for(let i=1;i<=12;i++)await request(path,'PATCH',{content:'Change '+i,retain_previous:i===3,alternative_label:'Branch'});
    expect((await list()).baseline).toEqual({...base,is_current:false});
    const alt=(await list()).alternatives[0];
    expect(alt.label).toBe('Branch');
    expect((await request(path+'/alternatives','POST',{alternative_id:alt.id})).ok).toBe(true);
    expect((await list()).alternatives.find((a:any)=>a.id===alt.id).is_current).toBe(true);
    expect((await request(path+'/alternatives','POST',{action:'baseline'})).ok).toBe(true);
    expect((await list()).baseline).toEqual(base);
    expect((await list()).alternatives.some((a:any)=>a.id===alt.id)).toBe(true);
  });
  it('captures the initial custom card with no need to create a named alternative first',async()=>{
    const created=await(await request('/api/v1/cloud-items','POST',{cloud_type:'world',title:'Custom',content:'Original'})).json();
    const path='/api/v1/cloud-items/'+created.item.id;
    await request(path,'PATCH',{content:'Changed'});
    const data=await(await request(path+'/alternatives')).json();
    expect(data.baseline).toMatchObject({title:'Custom',content:'Original',origin:'initial',is_current:false});
  });
});
