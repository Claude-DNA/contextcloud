import { translate, localeFromHost, type Locale } from '@/i18n/core';
import { readIdentity } from '@/lib/engine/identity';
import { blendCast, type CastState, type AuditionInput } from '@/lib/audition';
import { formatFormula } from '@/lib/state-formula';
import { arcFormula, toFormula, upsertArc, type ArcEntry } from '@/lib/state-arc';
import { rowToIdea, titleFrom } from '@/lib/ideas-adapter';
import type { FlowChunk } from '@/lib/flow';
import type { CardAlternative, CardBaseline } from '@/lib/context-alternatives';

export function practiceLocale():Locale {
 const lang=typeof document!=='undefined'?document.documentElement.lang:'';
 return lang==='ru'||lang==='en'?lang:typeof location!=='undefined'?localeFromHost(location.host):'en';
}
export function practiceText(text:string,locale:Locale=practiceLocale()){return translate(locale,text)}
export const PRACTICE_ID = 'learning-three-pigs';
export const PRACTICE_KEY = 'cc-learning:project:v1';
export function practiceStoragePrefix(locale:Locale=practiceLocale()){return locale==='ru'?'cc-learning-ru:':'cc-learning:'}
export const SOURCE = [
  'Three little pigs left home to build houses of their own. The first wanted to finish quickly, so he built with straw. The second chose sticks. The third worked longer and built a strong brick house.',
  'A hungry wolf came to the straw house. The first pig refused to let him in. The wolf blew the house down, and the pig ran to the second pig’s house.',
  'The wolf blew down the house of sticks as well. Both frightened pigs ran to their brother’s brick house.',
  'The wolf tried again, but the brick house held. He attempted to enter through the chimney, then ran away when the pigs prepared a pot of hot water. The three pigs were safe together.',
].join('\n\n');
export const PROJECT = { id:PRACTICE_ID,title:'The Three Little Pigs · Practice',description:'Private browser-only practice project. Original short retelling of a traditional folk tale.',created_at:'2026-01-01T00:00:00.000Z',item_count:16};
export function practiceSource(locale:Locale=practiceLocale()){return SOURCE.split('\n\n').map(text=>practiceText(text,locale)).join('\n\n')}
export function practiceProject(locale:Locale=practiceLocale()){return {...PROJECT,title:practiceText(PROJECT.title,locale),description:practiceText(PROJECT.description,locale)}}
type Meta = Record<string, any>;
export type PracticeItem = { id:string; cloud_type:string; title:string; content:string; tags:string[]; metadata:Meta; sort_order:number; project_id:string; created_at:string; updated_at:string; final_state_manual:null; final_state_generated:null };
function item(id:string,type:string,title:string,content:string,metadata:Meta={},sort_order=0):PracticeItem {
  return {id:'learn-'+id,cloud_type:type,title,content,tags:[],metadata,sort_order,project_id:PRACTICE_ID,created_at:PROJECT.created_at,updated_at:PROJECT.created_at,final_state_manual:null,final_state_generated:null};
}
export const INITIAL = [
  item('arc-build','arc','The pigs build houses','The three brothers choose straw, sticks and bricks.',{act:'The three houses',beat_number:1},0),
  item('arc-straw','arc','The straw house falls','The wolf destroys the first pig’s house. He runs to his brother.',{act:'The three houses',beat_number:2},1),
  item('arc-sticks','arc','The stick house falls','Both frightened pigs flee to their brother’s brick house.',{act:'The three houses',beat_number:3},2),
  item('arc-brick','arc','The brick house holds','The third pig shelters his brothers. The wolf fails to break the house and runs away.',{act:'The three houses',beat_number:4},3),
  item('first','characters','First pig','Prefers speed and comfort. When danger arrives, he seeks his brothers’ help.',{initial_state:'Carefree, impatient to finish.'}),
  item('second','characters','Second pig','Chooses sticks as a compromise between speed and durability.'),
  item('third','characters','Third pig','Patient, practical and prepared. Shelters his brothers.'),
  item('wolf','characters','Wolf','Hungry and persistent. Tries force, then another entrance.'),
  item('straw','scenes','Straw house','A fragile shelter, made quickly.'),
  item('sticks','scenes','Stick house','A moderately sturdy shelter.'),
  item('brick','scenes','Brick house','The shared refuge. Strong brick walls and a chimney.'),
  item('breath','world','The wolf’s extraordinary breath','It can destroy straw and sticks but not the brick house. This is a rule of this fairy-tale world.'),
  item('chimney','world','The chimney is an alternate entrance','If an attack on the walls fails, an opening offers another route.'),
  item('preparation','ideas','Preparation and cooperation','The wish for immediate ease conflicts with the need to prepare for future danger. Shared protection saves the brothers.'),
  item('tale','references','The Three Little Pigs','Traditional folk tale, retold for this tutorial.',{refType:'book',origin:'text'}),
  item('ant','references','The Ant and the Grasshopper','Creative parallel: immediate ease versus preparing for future difficulty.',{refType:'book',origin:'association'})
];
const SAMPLE_STATES:CastState[] = [
 {id:'learn-fear',character:'First pig',moment:'After the straw house falls',work:'The Three Little Pigs',situation:'His shelter has failed.',inside:'Fear and shame about the failed preparation.',outside:'Anger masks fear.',formula:'(Fear + Shame) × Rage',base:['fear','shame'],missing:[],modifier:'rage',intensity:2},
 {id:'learn-calm',character:'Third pig',moment:'Sheltering his brothers',work:'The Three Little Pigs',situation:'His brothers arrive frightened.',inside:'Concern and hope that the shelter will protect them.',outside:'Calm, practical action.',formula:'(Love + Hope) × Calm',base:['love','hope'],missing:[],modifier:'calm',intensity:2},
 {id:'learn-wolf-state',character:'Wolf',moment:'When the brick house resists',work:'The Three Little Pigs',situation:'Force has failed.',inside:'Anger and frustration.',outside:'Anger.',formula:'Rage',base:['rage'],missing:[],intensity:2}
];
export const SAMPLE_FLOW:FlowChunk[]=[
 {id:'learn-l1',layer:1,type:'idea',extract:'preparation → shared safety',text:'Preparation and cooperation protect the vulnerable.',importance:.9},
 {id:'learn-l2',layer:2,type:'idea',text:'The brick house withstands the wolf’s attack.',source_quote:'The wolf tried again, but the brick house held.',importance:.9},
 {id:'learn-l3',layer:3,type:'idea',text:'Like the Ant and the Grasshopper, the tale contrasts immediate ease with preparation.',links:['The Ant and the Grasshopper']},
 {id:'learn-l4',layer:4,type:'idea',text:'The story moves beyond individual prudence: the third pig’s shelter becomes a shared refuge.'},
 {id:'learn-l5',layer:5,type:'meta',text:'Original short retelling of the traditional folk tale, prepared for the learning project.'}
];
interface Store { baselines?:Record<string,CardBaseline>; alternatives?:Record<string,CardAlternative[]>; history?:Record<string,CardAlternative[]>; items:PracticeItem[]; attached:Record<string,string[]>; drafts:Record<string,any>; mine:any[]; style:string; milestones:string[] }
function localizedItems(locale:Locale){return INITIAL.map(i=>({...structuredClone(i),title:practiceText(i.title,locale),content:practiceText(i.content,locale),metadata:{...i.metadata,...(i.metadata.act?{act:practiceText(i.metadata.act,locale)}:{}),...(i.metadata.initial_state?{initial_state:practiceText(i.metadata.initial_state,locale)}:{})}}))}
function sampleStates(locale:Locale=practiceLocale()){return SAMPLE_STATES.map(v=>({...v,character:practiceText(v.character,locale),moment:practiceText(v.moment,locale),work:practiceText(v.work,locale),situation:practiceText(v.situation,locale),inside:practiceText(v.inside,locale),outside:practiceText(v.outside,locale)}))}
function sampleFlow(locale:Locale=practiceLocale()){return SAMPLE_FLOW.map(v=>({...structuredClone(v),text:practiceText(v.text,locale),...(v.extract?{extract:practiceText(v.extract,locale)}:{}),...(v.source_quote?{source_quote:practiceText(v.source_quote,locale)}:{}),...(v.links?{links:v.links.map(t=>practiceText(t,locale))}:{})}))}
export function fresh(locale:Locale=practiceLocale()):Store {
 return {items:localizedItems(locale),attached:{'learn-arc-brick':['learn-first','learn-second','learn-third','learn-wolf','learn-brick','learn-breath','learn-preparation']},drafts:{},mine:[],style:practiceText('Storybook watercolor',locale),milestones:[]};
}
const memory:Partial<Record<Locale,Store>>={};
export function load():Store {
 const locale=practiceLocale(),key=practiceStoragePrefix(locale)+'project:v1';
 if(!memory[locale]){try{const s=JSON.parse(localStorage.getItem(key)||'null');if(s&&Array.isArray(s.items)&&s.drafts&&s.attached&&Array.isArray(s.milestones))memory[locale]=s}catch{}}
 const s=memory[locale]??=fresh(locale); for(const i of s.items)baselineOf(s,i);return s;
}
export function save(s:Store){
 const locale=practiceLocale();for(const i of s.items)baselineOf(s,i);memory[locale]=s;
 try{localStorage.setItem(practiceStoragePrefix(locale)+'project:v1',JSON.stringify(s))}catch{}
 if(typeof window!=='undefined')window.dispatchEvent(new Event('cc-learning-update'));
}
export function resetPractice(){const locale=practiceLocale(),prefix=practiceStoragePrefix(locale);const s=fresh(locale);try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith(prefix))localStorage.removeItem(k)}}catch{}save(s)}
const snapshot=(i:PracticeItem,label?:unknown):CardAlternative=>({id:'learn-'+crypto.randomUUID(),label:typeof label==='string'&&label.trim()?label.trim().slice(0,200):i.title,title:i.title,content:i.content,tags:structuredClone(i.tags),metadata:structuredClone(i.metadata),saved_at:new Date().toISOString(),original_updated_at:i.updated_at});
const cardData=(i:PracticeItem|CardAlternative|CardBaseline)=>JSON.stringify([i.title,i.content,i.tags,i.metadata]);
function baselineOf(s:Store,i:PracticeItem):CardBaseline {
 const all=s.baselines??={};if(all[i.id])return all[i.id];
 const seed=localizedItems(practiceLocale()).find(x=>x.id===i.id);
 const versions=[...(s.alternatives?.[i.id]||[]),...(s.history?.[i.id]||[])].sort((a,b)=>(a.original_updated_at||a.saved_at).localeCompare(b.original_updated_at||b.saved_at));
 const origin=seed?'initial':versions.length?'recovered':i.created_at===i.updated_at?'initial':'existing';
 const v=seed||versions[0]||i;
 return all[i.id]={title:v.title,content:v.content,tags:structuredClone(v.tags),metadata:structuredClone(v.metadata),saved_at:'saved_at' in v?v.original_updated_at||v.saved_at:v.created_at,origin,is_current:false};
}
const retainIfChanged=(s:Store,i:PracticeItem,b:Meta,previous:CardAlternative)=>{if(cardData(previous)!==cardData(i)){(s.history??={})[i.id]=[previous,...(s.history?.[i.id]||[])].slice(0,10);if(b.retain_previous===true){(s.alternatives??={})[i.id]??=[];s.alternatives[i.id].unshift(previous)}}i.updated_at=new Date().toISOString()};
const restore=(i:PracticeItem,alt:CardAlternative|CardBaseline)=>Object.assign(i,{title:alt.title,content:alt.content,tags:structuredClone(alt.tags),metadata:structuredClone(alt.metadata),updated_at:new Date().toISOString()});
const mark=(s:Store,key:string)=>{if(!s.milestones.includes(key))s.milestones.push(key);save(s)};
const respond=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const bad=(error:string,status=400)=>respond({error:practiceText(error)},status);
const nodesMap:Record<string,string>={characters:'character',scenes:'scene',world:'world',ideas:'theme',references:'bookReference',arc:'chapterAct'};
function graph(s:Store,ids?:string[]){
 const t=practiceText;
 const scenes=s.items.filter(i=>i.cloud_type==='arc'&&(!ids?.length||ids.includes(i.id)));
 const nodes:any[]=[],edges:any[]=[];
 const add=(id:string,type:string,x:number,y:number,title:string,content:string,extra:Meta={})=>nodes.push({id,type,position:{x,y},data:{title,content,type,...extra}});
 const edge=(source:string,target:string,sourceHandle?:string,targetHandle?:string)=>edges.push({id:'e-'+source+'-'+target,source,target,...(sourceHandle?{sourceHandle}:{}),...(targetHandle?{targetHandle}:{})});
 scenes.forEach((i,k)=>{const id='scene_'+i.id;add(id,'scene',k*400+280,360,i.title,i.content);if(k)edge('scene_'+scenes[k-1].id,id,'output','prev_scene')});
 // Small deterministic graph using real node types/handles; the learner can edit the real canvas.
 const idx=scenes.findIndex(i=>i.id==='learn-arc-brick'), sc=scenes[idx];
 if(sc){
   const x=idx*400+280;
   const ch=s.items.find(i=>i.id==='learn-third');
   if(ch){const proxy='proxy_'+ch.id+'_lane',state='statein_'+ch.id+'_'+sc.id,after='stateout_'+ch.id+'_'+sc.id;const stateFormula=blendCast([{state:SAMPLE_STATES[0],weight:25},{state:SAMPLE_STATES[1],weight:75}])?.formula;add(proxy,'charactersProxy',x-220,20,ch.title,ch.content);add(state,'stateIn',x,50,t('Entering state'),t('Prepared and worried'),stateFormula?{stateFormula,stateColor:stateFormula.color}:{});add(after,'stateOut',x+230,170,t('After the scene'),t('Relieved; brothers are safe'));edge(proxy,state);edge(state,'scene_'+sc.id,undefined,'characters');edge('scene_'+sc.id,after,'output')}
   for(const [i,type,dy] of [['learn-brick','stageIn',610],['learn-breath','worldIn',800],['learn-preparation','theme',980]] as const){const r=s.items.find(v=>v.id===i);if(r){const contextId=type==='theme'?'cloud_'+r.id:type.toLowerCase()+'_'+r.id+'_'+sc.id;add(contextId,type,x,dy,r.title,r.content);edge(contextId,'scene_'+sc.id,undefined,type==='theme'?'plot':'world')}}
 }
 // Include any new identity whose author-approved state was pinned to a selected scene.
 for(const ch of s.items.filter(i=>i.cloud_type==='characters'&&i.metadata.engine?.identity)){
  const pin=(ch.metadata.state_arc||[] as ArcEntry[]).find((v:ArcEntry)=>scenes.some(sc=>sc.title===v.beat));
  const sc=pin?scenes.find(sc=>sc.title===pin.beat):scenes.find(sc=>/inspector|инспектор/i.test(sc.title));
  if(!sc)continue;
  const k=scenes.indexOf(sc),x=k*400+280,proxy='proxy_'+ch.id+'_lane',enter='statein_'+ch.id+'_'+sc.id,after='stateout_'+ch.id+'_'+sc.id;
  add(proxy,'charactersProxy',x-180,-220,ch.title,ch.content);add(enter,'stateIn',x+45,-100,ch.title+t(' entering'),t('Alert and ready to help'));edge(proxy,enter);edge(enter,'scene_'+sc.id,undefined,'characters');
  if(pin?.base?.length){const formula=toFormula(pin);add(after,'stateOut',x+300,-100,ch.title+t(' after ')+sc.title,pin.state,{stateFormula:formula,stateColor:formula.color});edge('scene_'+sc.id,after,'output')}
 }
 return {nodes,edges,meta:{itemsUsed:s.items.length,nodesGenerated:nodes.length,edgesGenerated:edges.length,scenes:scenes.length,scenesBuilt:scenes.length,scenesFailed:0}};
}
function character(body:Meta){
 const t=practiceText;
 const desc=String(body.description||'');
 const extracting=body.mode==='extract';
 const first=extracting&&/first|перв/i.test(body.name),wolf=extracting&&/wolf|волк/i.test(body.name);
 return readIdentity({name:extracting?String(body.name||t('Third pig')):t('Hazel'),summary:extracting?(first?t('Prefers speed and comfort, but seeks help when danger arrives.'):wolf?t('Hungry, persistent and willing to change tactics.'):t('Patient and practical; prepares for danger and protects his brothers.')):t('A building inspector who warns neighbors about danger and struggles with responsibility. ')+(desc? t('Practice idea: ')+desc.slice(0,200):''),drives:[{drive:first?t('Finish quickly'):wolf?t('Reach food'):t('Keep others safe'),weight:.8},{drive:t('Earn trust'),weight:.55}],fears:[{fear:t('Being ignored'),weight:.65}],values:[t('Safety'),t('Fairness')],contradictions:[{between:[t('Duty'),t('Belonging')],note:t('Illustrative character proposal. Review and edit.')}],temperature:{value:.35},persistence:{overall:.55},history:[]})
}
/** No network is ever used here. Unsupported operations fail closed, including publishing. */
export async function practiceRequest(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const t=practiceText;
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,'https://practice.invalid');
 const path=url.pathname,method=(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase(),q=url.searchParams;
 let b:Meta={};try{if(typeof init?.body==='string')b=JSON.parse(init.body)}catch{return bad('Invalid practice input.')}
 const s=load(),items=s.items,lookup=(id:string)=>items.find(i=>i.id===id);
 if(!path.startsWith('/api/v1/'))return bad('This operation is not available in Practice mode.',403);
 if(path==='/api/v1/ping')return respond({ok:true});
 if(path==='/api/v1/projects'&&method==='GET')return respond({projects:[{...practiceProject(),item_count:items.length}]});
 if(path==='/api/v1/arc-scenes/migrate-legacy'&&method==='GET')return respond({hasLegacy:false});
 if(path==='/api/v1/arc-scenes'&&method==='GET')return respond({scenes:items.filter(i=>i.cloud_type==='arc').map(i=>({...i,act:i.metadata.act,when_told:i.metadata.when,attached_count:s.attached[i.id]?.length??0,image:i.metadata.image}))});
 const arc=path.match(/^\/api\/v1\/arc-scenes\/([^/]+)\/items$/);if(arc&&method==='GET'){const attached=items.filter(i=>s.attached[arc[1]]?.includes(i.id));return respond({items:attached,grouped:attached.reduce<Record<string,PracticeItem[]>>((g,i)=>{(g[i.cloud_type]??=[]).push(i);return g},{})})}
 if(path==='/api/v1/arc-scenes/attach'&&method==='POST'){const sc=String(b.arc_item_id||b.arcItemId||'');const vals=Array.isArray(b.cloud_item_ids)?b.cloud_item_ids:[b.cloud_item_id||b.item_id];if(!lookup(sc))return bad('Practice scene not found.');s.attached[sc]=[...new Set([...(s.attached[sc]||[]),...vals.filter((v:any)=>lookup(v))])];mark(s,'attachments');return respond({attached:vals.length})}
 if(path==='/api/v1/arc-scenes/attach'&&method==='DELETE'){const sc=String(b.arc_item_id||q.get('arc_item_id'));const vals=Array.isArray(b.cloud_item_ids)?b.cloud_item_ids:[b.cloud_item_id||q.get('cloud_item_id')];s.attached[sc]=(s.attached[sc]||[]).filter(i=>!vals.includes(i));save(s);return respond({detached:vals.length})}
 if(path==='/api/v1/cloud-items/to-nodes'&&method==='GET')return respond({nodes:items.map((i,k)=>({id:'cloud_'+i.id,item_id:i.id,type:nodesMap[i.cloud_type],cloud_type:i.cloud_type,title:i.title,content:i.content,position:{x:80+(k%5)*380,y:80+Math.floor(k/5)*220}})),edges:[]});
 if(path==='/api/v1/cloud-items'&&method==='GET')return respond({items:items.filter(i=>!q.get('type')||i.cloud_type===q.get('type'))});
 if(path==='/api/v1/cloud-items'&&method==='POST'){if(!Object.keys(nodesMap).includes(b.cloud_type)||!String(b.title||'').trim())return bad('Add a title and select a cloud.');const i=item(crypto.randomUUID(),b.cloud_type,String(b.title).slice(0,200),String(b.content||'').slice(0,6000),b.metadata||{},items.length);i.tags=Array.isArray(b.tags)?b.tags:[];items.push(i);mark(s,b.cloud_type==='characters'&&b.metadata?.engine?.identity?'identity':'cloud-edit');return respond({item:i},201)}
 if(path==='/api/v1/cloud-items/generate-tags'&&method==='POST')return respond({tags:[t('fairy tale'),t('practice')]});
 const ci=path.match(/^\/api\/v1\/cloud-items\/([^/]+)(?:\/(.+))?$/);
 if(ci){const i=lookup(ci[1]);if(!i)return bad('Practice card not found.',404);const sub=ci[2];if(!sub&&method==='PATCH'){const previous=snapshot(i,b.alternative_label);if(b.title!==undefined)i.title=String(b.title).slice(0,200);if(b.content!==undefined)i.content=String(b.content).slice(0,6000);if(b.metadata)i.metadata={...i.metadata,...b.metadata};if(b.tags)i.tags=b.tags;retainIfChanged(s,i,b,previous);mark(s,'cloud-edit');return respond({item:i})}
 if(sub==='alternatives'&&method==='GET'){const baseline=baselineOf(s,i);return respond({alternatives:(s.alternatives?.[i.id]||[]).map(a=>({...a,is_current:cardData(a)===cardData(i)})),baseline:{...baseline,is_current:cardData(baseline)===cardData(i)},current_title:i.title,history_count:s.history?.[i.id]?.length||0})}
 if(sub==='alternatives'&&method==='POST'){if(b.action==='undo'){const hist=s.history?.[i.id]||[];const previous=hist.shift();if(!previous)return bad('No history',409);restore(i,previous);save(s);return respond({item:i})}const list=s.alternatives?.[i.id]||[];const baseline=baselineOf(s,i);const alt=b.action==='baseline'?baseline:list.find(a=>a.id===b.alternative_id);if(!alt)return bad('Practice card not found.',404);const previous=snapshot(i);if(cardData(baseline)!==cardData(previous)&&!list.some(a=>cardData(a)===cardData(previous)))(s.alternatives??={})[i.id]=[previous,...list];restore(i,alt);retainIfChanged(s,i,{},previous);save(s);return respond({item:i})}
 if(sub==='alternatives'&&method==='DELETE'){const a=s.alternatives?.[i.id]||[];const id=q.get('alternative_id');if(!a.some(v=>v.id===id))return bad('Practice card not found.',404);s.alternatives![i.id]=a.filter(v=>v.id!==id);save(s);return respond({success:true})}
 if(!sub&&method==='DELETE'){if(s.baselines)delete s.baselines[i.id];if(s.alternatives)delete s.alternatives[i.id];if(s.history)delete s.history[i.id];s.items=items.filter(j=>j.id!==i.id);for(const k in s.attached)s.attached[k]=s.attached[k].filter(j=>j!==i.id);save(s);return respond({deleted:true})}
 if(sub==='transformations'&&method==='GET')return respond({transformations:[]});
 if(sub==='state-arc'&&method==='GET')return respond({state_arc:i.metadata.state_arc||[]});
 if(sub==='state-arc'&&method==='POST'){const previous=snapshot(i);const formula=arcFormula(b.formula);if(!formula||!String(b.beat||'').trim())return bad('Choose a scene and a valid state.');const entry:ArcEntry={beat:String(b.beat),state:String(b.state||formula.formula),delta:'unchanged',...formula,pinned:true,audition:String(b.audition||'').slice(0,600)};i.metadata.state_arc=upsertArc(i.metadata.state_arc||[],entry);retainIfChanged(s,i,{},previous);mark(s,'kept');return respond({state_arc:i.metadata.state_arc,entry})}
 if(sub==='illustrate'&&method==='POST'){const previous=snapshot(i);const palette=/graphic|графическ/i.test(s.style)?'-graphic':/twilight|сумерк/i.test(s.style)?'-twilight':'';const image={url:'/learning/'+(i.cloud_type==='characters'?((i.id==='learn-wolf'||/wolf|волк/i.test(i.title))?'wolf':'pig'):'house')+palette+'.svg',alt:i.title,credit:t('Learning Lab · prepared sample illustration'),kind:'upload'};i.metadata.image=image;retainIfChanged(s,i,{},previous);mark(s,'illustration');return respond({image})}
 if(sub==='illustrate'&&method==='DELETE'){const previous=snapshot(i);delete i.metadata.image;retainIfChanged(s,i,{},previous);save(s);return respond({ok:true})}
 if(sub==='illustrate/candidates')return respond({visual:i.title,candidates:[]});
 }
 if(path==='/api/v1/ideas'&&method==='GET')return respond({ideas:items.filter(i=>i.cloud_type==='ideas').map(rowToIdea)});
 if(path==='/api/v1/ideas'&&method==='POST'){const i=item(crypto.randomUUID(),'ideas',titleFrom(String(b.text||'')),String(b.text||''),{weight:b.weight},items.length);items.push(i);mark(s,'cloud-edit');return respond({idea:rowToIdea(i)},201)}
 const ir=path.match(/^\/api\/v1\/ideas\/([^/]+)(?:\/(.+))?$/);if(ir){const i=lookup(ir[1]);if(!i)return bad('Practice idea not found.',404);if(ir[2]==='transformations'&&method==='GET')return respond({transformations:[]});if(!ir[2]&&['PATCH','PUT'].includes(method)){const previous=snapshot(i,b.alternative_label);if(typeof b.text==='string'){i.content=b.text;i.title=titleFrom(b.text)}for(const k of ['weight','locked','image_url'])if(b[k]!==undefined)i.metadata[k]=b[k];retainIfChanged(s,i,b,previous);mark(s,'cloud-edit');return respond({idea:rowToIdea(i)})}}
 if(path==='/api/v1/flows/draft'&&method==='GET')return respond({items:items.length,has_source:true});
 if(path==='/api/v1/flows/draft'&&method==='POST'){mark(s,'flow-drafted');return respond({title:t('The Three Little Pigs'),description:t('Preparation and cooperation in a traditional fairy tale.'),source_title:t('The Three Little Pigs'),source_author:t('Traditional · original tutorial retelling'),chunks:sampleFlow(),has_source:true,unverified:0})}
 if(path==='/api/v1/drafts'&&method==='GET')return respond({drafts:Object.values(s.drafts)});
 if(path==='/api/v1/drafts'&&['POST','PUT'].includes(method)){const id=typeof b.id==='string'&&s.drafts[b.id]?b.id:'learn-'+crypto.randomUUID();const d={id,title:b.title,description:b.description,type:b.type,layers_json:b.layers,meta_json:b.meta,canvas_json:b.canvas,updated_at:new Date().toISOString()};s.drafts[id]=d;mark(s,b.type==='flow'?'flow-saved':'graph-saved');return respond({draft:d})}
 const dr=path.match(/^\/api\/v1\/drafts\/([^/]+)$/);if(dr&&method==='GET')return s.drafts[dr[1]]?respond({draft:s.drafts[dr[1]]}):bad('Practice draft not found.',404);
 if(path==='/api/v1/engine'&&method==='GET')return respond({characters:items.filter(i=>i.cloud_type==='characters').map(i=>({...i,engine:i.metadata.engine||{}})),scenes:items.filter(i=>i.cloud_type==='arc').map(i=>({...i,engine:i.metadata.engine||{}})),settings:{}});
 if(path==='/api/v1/engine/generate'&&method==='POST'){if(b.mode==='interview'&&!b.finish&&!(b.answers?.length))return respond({question:t('When a warning is ignored, does the inspector challenge the neighbor or seek help first?'),options:[t('Challenge the neighbor'),t('Seek help first')]});mark(s,'identity-generated');return respond({character:character(b)})}
 const ei=path.match(/^\/api\/v1\/engine\/items\/([^/]+)$/);if(ei&&method==='PATCH'){const i=lookup(ei[1]);if(!i)return bad('Character not found.',404);const previous=snapshot(i);i.metadata.engine={...i.metadata.engine,...b.engine};retainIfChanged(s,i,{},previous);mark(s,'identity');return respond({ok:true})}
 if(path==='/api/v1/states'&&method==='GET'){return respond(url.origin==='https://practice.invalid'||url.origin===globalThis.location?.origin?{mine:s.mine,studio:[],states:sampleStates()}:{states:sampleStates()})}
 if(path==='/api/v1/states'&&method==='POST'){const saved=(b.states||[]).filter((v:any)=>v.state).map((x:any)=>({...x.state,id:'learn-'+crypto.randomUUID(),source:'mine',in_library:true,review:'none'}));s.mine.push(...saved);mark(s,'kept');return respond({saved})}
 if(path==='/api/v1/states/generate'&&method==='POST')return respond({known:true,work:t('The Three Little Pigs'),character:b.character,options:sampleStates(),note:t('Prepared practice states.')});
 if(path==='/api/v1/audition'&&method==='POST'){const a=b as AuditionInput;const blend=blendCast(a.cast||[],a.adjustments||[],a.shows,a.intensity);if(!blend||String(a.scene||'').length<10)return bad('Cast a state and describe the scene first.');const name=String(a.name||t('The inspector')).slice(0,80);const last=a.turns?.at(-1);const felt=blend.formula.base[0],shown=blend.formula.modifier;const take=last?.role==='direction'?name+t(' speaks in a softer voice. “Come inside. We can talk once the door is shut.”'):last?.role==='scene'?name+t(' turns toward the speaker. “The brick house held before. Let’s use what we know.”'):last?.role==='character'?name+t(' opens the door a fraction. “First, everyone inside. Then we work out how to help.”'):felt==='fear'&&shown!=='calm'?name+t(' glances nervously at the path and clutches the latch. “Please, hurry inside. We do not have much time.”'):name+t(' checks the latch, then motions the brothers toward the doorway. “Inside, quickly. We can work out the rest when we are safe.”');mark(s,'audition');return respond({take,formula:blend.formula,formula_text:formatFormula(blend.formula),strengths:blend.strengths})}
 if(path==='/api/v1/graph-build'&&method==='POST'){mark(s,'graph');return respond(graph(s,b.scene_ids))}
 if(path.match(/^\/api\/v1\/projects\/[^/]+\/illustration-style$/)){if(method==='GET')return respond({style:s.style,presets:[t('Storybook watercolor'),t('Graphic novel'),t('Cinematic twilight')]});if(method==='PUT'){s.style=String(b.style);save(s);return respond({style:s.style})}if(method==='POST')return respond({suggestions:[t('Soft illustrated folk tale'),t('Bold storybook ink')]})}
 if(path==='/api/v1/publish'||path==='/api/v1/publish-cloud')return bad('Practice mode never publishes. Save your draft or exit to a real project.',403);
 return bad('This operation is not part of the practice lesson. No request was sent to Studio.',403);
}
