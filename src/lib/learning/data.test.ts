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
