'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { tr, useLocale } from '@/i18n/client';
import { load, resetPractice, practiceSource, practiceStoragePrefix } from '@/lib/learning/data';

type Instruction = { action: string; find?: string; selector?: string; within?: string; example?: string; result?: string };
type Lesson = { route: string; level: 1|2|3; title: string; steps: Instruction[]; why: string; check?: string };
const LESSONS: Lesson[] = [
 {route:'traditional',level:1,title:'Create your first Flow',check:'flow-saved',steps:[
  {action:'Click Draft with AI.',find:'Draft with AI',result:'Five editable layers appear below.'},
  {action:'In L1, replace the Extract field with this short essence.',selector:'#l1',find:'L1 · Abstract Associations',example:'preparation → safety',result:'L1 gives the reader the main idea in a few words.'},
  {action:'Open Read source below. In L2, compare Quote from the source with the original sentence.',selector:'#l2',find:'L2 · Ideas & Evidence',example:'The wolf tried again, but the brick house held.',result:'The quotation supports the claim that the house resisted the attack; it does not prove every interpretation.'},
  {action:'Review L3 Connections, L4 Synthesis, and L5 Full Narrative & Meta. Then click Save draft.',find:'Save draft',result:'The draft is stored in this practice project. Publish is disabled.'}
 ],why:'A Flow is a reading of a work in five layers. L1: gist. L2: evidence. L3: connections. L4: interpretation. L5: source text and notes. Navigator retrieves only the relevant detail; when the text does not answer a question, it must say so.'},
 {route:'arc-cloud',level:2,title:'Add an event to the Arc',check:'cloud-edit',steps:[
  {action:'Select the scene “The brick house holds.” Read what happens and expand its attached items.',find:'The brick house holds',result:'The scene links to the pigs, the brick house, a world rule and an idea.'},
  {action:'Click + Add Scene.',find:'+ Add Scene',result:'A New Scene form opens.'},
  {action:'Enter a title in Story beat and a description in the field below it.',find:'Story beat…',example:'The building inspector arrives',result:'For the description: Hazel arrives at the brick house and warns the pigs.'},
  {action:'Click Save. Find the new event in Story Structure.',find:'Save',result:'Your practice version now has a fifth scene. The original fairy tale is unchanged.'}
 ],why:'Arc holds events, not places. A scene is a turning point. The inspector is an alternative to the original plot; keeping the original separate lets us explore without rewriting it.'},
 {route:'characters-cloud',level:2,title:'Edit a character card',steps:[
  {action:'Find First pig and click Edit on that card.',find:'Edit',within:'First pig',result:'The character card opens for editing.'},
  {action:'Replace or expand the description to show what he wants and fears.',find:'Describe this character',example:'Wants a quick home; fears losing his shelter.'},
  {action:'Click Save.',find:'Save',result:'Your description appears on the First pig card.'}
 ],why:'A character card says who someone is, what drives them and how they change. A particular event belongs in Arc; a feeling in a particular moment belongs in a state.'},
 {route:'scenes-cloud',level:2,title:'Describe a location',steps:[
  {action:'Find Brick house and click Edit.',find:'Edit',within:'Brick house'},
  {action:'Add a physical detail to its description.',example:'The heavy wooden door closes firmly. A chimney leads from the hearth to the roof.',result:'Describe the place itself, not an event.'},
  {action:'Click Save.',find:'Save',result:'The stage card now contains reusable details.'}
 ],why:'Stage holds places. Arc holds what happens in them. The brick house can appear in more than one scene without needing to describe it again.'},
 {route:'world-cloud',level:2,title:'Set a world rule',steps:[
  {action:'Read the card “The wolf’s extraordinary breath.”',find:'The wolf’s extraordinary breath'},
  {action:'Click + Add World.',find:'+ Add World',result:'The new item form opens.'},
  {action:'Enter a title and a rule in the description.',example:'The wolf cannot break brick walls',result:'A rule describes what can or cannot happen in this world.'},
  {action:'Click Save.',find:'Save',result:'The new rule is visible in World.'}
 ],why:'World defines the limits and logic of the story. These rules remain available whenever the story visits the relevant situation.'},
 {route:'ideas-cloud',level:2,title:'Add an idea',steps:[
  {action:'Click + Add.',find:'+ Add',result:'The idea editor opens.'},
  {action:'Enter a theme or conflict in the idea editor.',example:'Immediate comfort versus long-term safety.'},
  {action:'Save the idea.',find:'Save',result:'The idea is available to link to story scenes.'}
 ],why:'An idea describes the meaning or tension that the events express. The pigs choosing materials is an event; comfort versus safety is the underlying idea.'},
 {route:'references-cloud',level:2,title:'Record an outside reference',steps:[
  {action:'Read The Ant and the Grasshopper card.',find:'The Ant and the Grasshopper',result:'Notice that it explains the connection rather than just naming a work.'},
  {action:'Click + Add References.',find:'+ Add References'},
  {action:'Enter a title and say what you borrow in the description.',example:'Little Red Riding Hood — a wolf uses deception instead of force.'},
  {action:'Click Save.',find:'Save',result:'The reference adds a creative technique to the project.'}
 ],why:'A reference explains the specific idea, mood or technique you want to borrow. It is not an instruction to copy a story or character.'},
 {route:'visual',level:2,title:'Build the visual story graph',check:'graph',steps:[
  {action:'Click Build graph in the canvas toolbar.',find:'Build graph'},
  {action:'Leave the intended beats checked, then click Build graph in the dialog.',find:'Build graph',result:'Scene nodes and their connections appear on the canvas.'},
  {action:'Click Fit View to see the connected graph.',find:'Fit View',result:'Follow the scene chain and see the state, place and rule nodes.'},
  {action:'Select the Entering state node and inspect its formula.',find:'Entering state',result:'The formula distinguishes feelings from the emotion shown to others.'}
 ],why:'The graph visualizes the connections between events, people, states, rules and ideas. A state is a character’s condition in a specific moment, not a second identity.'},
 {route:'character-generator',level:3,title:'Generate and save Hazel',check:'identity',steps:[
  {action:'Choose Generate and enter this idea in the description field.',selector:'#desc',find:'Your idea, in a sentence or two',example:'A building inspector who wants to protect the pigs.'},
  {action:'Click Generate the character.',find:'Generate the character',result:'Hazel appears with an editable identity.'},
  {action:'Scroll to Temperature and move its slider. Watch the test responses in Try them in a situation.',find:'Temperature: how predictable',result:'A higher temperature makes responses less predictable.'},
  {action:'Click Add to this project as a new character.',find:'Add to this project as a new character',result:'Hazel is now in the Characters cloud.'}
 ],why:'Drives, fears and values define a portable identity. Temperature changes predictability; persistence changes how long feelings last. Generate starts with an idea; Interview asks questions; Extract from a text reconstructs a character from existing material.'},
 {route:'audition',level:3,title:'Cast, audition and keep a state',check:'kept',steps:[
  {action:'In State library, click First pig and Third pig. Change their Weight sliders.',find:'State library',result:'The mix formula changes as you adjust the weights.'},
  {action:'Enter Hazel in Your character and “A building inspector” in Who they are.',find:'Your character'},
  {action:'Describe the scene in the scene field.',find:'Scene: where, who else is there, what is happening',example:'At the brick house, the brothers arrive frightened and the wolf approaches.'},
  {action:'Click Audition.',find:'Audition',result:'A prepared sample performance appears.'},
  {action:'Enter a direction in the note field. Click Direct the actor.',find:'What happens next, or a note to the actor',example:'Quieter, hide the fear.',result:'Compare the new take with the previous one.'},
  {action:'Under Keep this state, click Use in a scene, choose your inspector scene and Hazel, then click Use in this scene.',find:'Use in a scene',result:'The state is pinned to Hazel in that scene.'}
 ],why:'Cast states, not identities. Plus joins felt emotions, minus marks a missing or suppressed feeling, × is the outward mask. A take is a rehearsal; keeping the state makes it available for the selected scene.'},
 {route:'visual-advanced',level:3,title:'See Hazel in the graph',check:'graph-saved',steps:[
  {action:'Click Build graph and confirm the selected beats.',find:'Build graph'},
  {action:'Click Fit View. Find Hazel and her pinned state by The building inspector arrives.',find:'Fit View',result:'The graph now includes the new character and the state you kept.'},
  {action:'Click Save in the graph toolbar.',find:'Save',result:'The adapted graph is saved in your practice drafts.'}
 ],why:'Review how a choice changes the context and its consequences. Rebuilding should preserve states you intentionally pinned.'},
 {route:'illustrations',level:3,title:'Illustrate your project',check:'illustration',steps:[
  {action:'Click Illustrations.',find:'Illustrations',result:'The project-wide style panel opens.'},
  {action:'Choose Graphic novel from Start from a preset.',find:'Start from a preset',result:'The selection becomes the style for the whole project.'},
  {action:'Click Illustrate all.',find:'Illustrate all',result:'Prepared sample pictures appear on your cards. No image model or credits are used.'},
  {action:'Click Save cloud file to download your practice project.',find:'Save cloud file',result:'You can import this file later into a real Studio project.'}
 ],why:'A project-wide visual style helps maintain continuity. In Studio, the image tools can select suitable public-domain art or generate original pictures in that style. This tutorial uses prepared visual examples.'}
];

type Target={selector:string; fallback?:string; prompt?:string;};
const target=(name:string)=>'[data-learning-target="'+name+'"]';
const card=(id:string)=>'[data-learning-card="'+id+'"]';
const edit=(id:string)=>card(id)+' '+target('cloud-edit');
const graphFit='.react-flow__controls-fitview';
const TARGETS:Record<string,Target[]>={
 traditional:[
  {selector:target('flow-confirm-draft')+','+target('flow-draft'),prompt:'If you already have a draft, confirm Replace them only if you want to start over.'},
  {selector:target('flow-extract-1'),fallback:target('flow-draft'),prompt:'Draft the Flow first, then return to this step.'},
  {selector:target('flow-quote'),fallback:target('flow-draft'),prompt:'Draft the Flow first, then compare the quotation.'},
  {selector:target('flow-save')}
 ],
 'arc-cloud':[
  {selector:'[data-learning-scene="learn-arc-brick"]'},
  {selector:target('arc-add')},
  {selector:'[data-learning-form="arc"]',fallback:target('arc-add'),prompt:'Open + Add Scene first.'},
  {selector:'[data-learning-form="arc"] button[type="submit"]',fallback:target('arc-add'),prompt:'Open + Add Scene first, enter the beat, then save.'}
 ],
 'characters-cloud':[
  {selector:edit('learn-first')},
  {selector:card('learn-first')+' '+target('cloud-description'),fallback:edit('learn-first'),prompt:'Open Edit on First pig first.'},
  {selector:card('learn-first')+' '+target('cloud-save'),fallback:edit('learn-first'),prompt:'Open First pig’s editor first, then save.'}
 ],
 'scenes-cloud':[
  {selector:edit('learn-brick')},
  {selector:card('learn-brick')+' '+target('cloud-description'),fallback:edit('learn-brick'),prompt:'Open Edit on Brick house first.'},
  {selector:card('learn-brick')+' '+target('cloud-save'),fallback:edit('learn-brick'),prompt:'Open Brick house’s editor first, then save.'}
 ],
 'world-cloud':[
  {selector:card('learn-breath')},
  {selector:target('cloud-add')},
  {selector:'[data-learning-form="cloud"]',fallback:target('cloud-add'),prompt:'Open + Add World first.'},
  {selector:target('cloud-save'),fallback:target('cloud-add'),prompt:'Open + Add World first, enter the title and rule, then save.'}
 ],
 'ideas-cloud':[
  {selector:target('idea-add')},
  {selector:target('idea-text'),fallback:target('idea-add'),prompt:'Open + Add first, then write your idea.'},
  {selector:target('idea-save'),fallback:target('idea-add'),prompt:'Open + Add first, enter the idea, then save.'}
 ],
 'references-cloud':[
  {selector:card('learn-ant')},
  {selector:target('cloud-add')},
  {selector:'[data-learning-form="cloud"]',fallback:target('cloud-add'),prompt:'Open + Add References first.'},
  {selector:target('cloud-save'),fallback:target('cloud-add'),prompt:'Open + Add References first, then save the new reference.'}
 ],
 visual:[
  {selector:target('graph-build')},
  {selector:target('graph-confirm'),fallback:target('graph-build'),prompt:'Open Build graph first.'},
  {selector:graphFit,fallback:target('graph-build'),prompt:'Build the graph first.'},
  {selector:'.react-flow__node[data-id^="statein_learn-third_"]',fallback:target('graph-build'),prompt:'Build the graph and use Fit View first.'}
 ],
 'character-generator':[
  {selector:'#desc',fallback:'[role="tab"]:first-child',prompt:'Choose Generate first.'},
  {selector:target('char-generate')},
  {selector:target('identity-temperature'),fallback:target('char-generate'),prompt:'Generate a character first.'},
  {selector:target('char-save'),fallback:target('char-generate'),prompt:'Generate a character first.'}
 ],
 audition:[
  {selector:'#lib-search'},
  {selector:'#name'},
  {selector:'#scene'},
  {selector:target('audition-play')},
  {selector:'#next',fallback:target('audition-play'),prompt:'Play the audition first.'},
  {selector:target('keep-scene'),fallback:target('audition-play'),prompt:'Play the audition first.'}
 ],
 'visual-advanced':[
  {selector:target('graph-build')},
  {selector:graphFit,fallback:target('graph-build'),prompt:'Build the graph first.'},
  {selector:target('graph-save')}
 ],
 illustrations:[
  {selector:target('illustrations-open')},
  {selector:'#ill-preset',fallback:target('illustrations-open'),prompt:'Open Illustrations first.'},
  {selector:target('illustrations-all'),fallback:target('illustrations-open'),prompt:'Open Illustrations first and choose a style.'},
  {selector:target('cloud-download')}
 ]
};
function clearHighlight(){document.querySelectorAll('.learning-highlight').forEach(e=>e.classList.remove('learning-highlight'))}
function shownElement(selector:string|undefined){if(!selector)return null;return [...document.querySelectorAll<HTMLElement>(selector)].find(e=>{const rect=e.getBoundingClientRect();return rect.width>0&&rect.height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[aria-hidden="true"]')})??null}

const PROGRESS=()=>practiceStoragePrefix()+'steps';
const STEP_KEY=()=>practiceStoragePrefix()+'instruction:';
function storedStep(route:string,max:number){try{const done=JSON.parse(localStorage.getItem(PROGRESS())||'[]');if(done.includes(route))return 0;const n=Number(localStorage.getItem(STEP_KEY()+route)||0);return Number.isInteger(n)?Math.max(0,Math.min(max-1,n)):0}catch{return 0}}
export default function LearningGuide(){
 const locale=useLocale();
 const pathname=usePathname(),slug=pathname.split('/')[2]||'traditional';
 const index=Math.max(0,LESSONS.findIndex(l=>l.route===slug)),lesson=LESSONS[index],next=LESSONS[index+1];
 const [open,setOpen]=useState(true),[completed,setCompleted]=useState<string[]>([]),[markers,setMarkers]=useState<string[]>([]),[hint,setHint]=useState('');
 const guideRef=useRef<HTMLElement>(null);
 const [position,setPosition]=useState({route:'',n:0});
 const n=position.route===slug?Math.min(position.n,lesson.steps.length-1):0;
 const step=lesson.steps[n],last=n===lesson.steps.length-1;
 useEffect(()=>{const update=()=>setMarkers([...load().milestones]);update();try{setCompleted(JSON.parse(localStorage.getItem(PROGRESS())||'[]'));setOpen(localStorage.getItem(practiceStoragePrefix()+'guide')!=='closed')}catch{}window.addEventListener('cc-learning-update',update);return()=>window.removeEventListener('cc-learning-update',update)},[]);
 useEffect(()=>{clearHighlight();setPosition({route:slug,n:storedStep(slug,lesson.steps.length)});setHint('');return clearHighlight},[slug,lesson.steps.length]);
 useEffect(()=>{const guide=guideRef.current;if(!guide)return;const update=()=>{const bottom=Math.min(window.innerHeight-100,Math.max(0,guide.getBoundingClientRect().bottom));document.documentElement.style.setProperty('--learning-guide-bottom',bottom+'px')};const observer=new ResizeObserver(update);observer.observe(guide);window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);update();return()=>{observer.disconnect();window.removeEventListener('scroll',update);window.removeEventListener('resize',update);document.documentElement.style.removeProperty('--learning-guide-bottom')}},[]);

 const verified=!!lesson.check&&markers.includes(lesson.check);
 function complete(){clearHighlight();const list=[...new Set([...completed,lesson.route])];setCompleted(list);try{localStorage.setItem(PROGRESS(),JSON.stringify(list))}catch{}}
 function select(k:number){clearHighlight();setPosition({route:slug,n:k});setHint('');try{localStorage.setItem(STEP_KEY()+slug,String(k))}catch{}}
 function locate(){
  clearHighlight();
  const t=TARGETS[lesson.route]?.[n];if(!t){setHint(tr('Follow the instruction shown above.'));return}
  let el=shownElement(t.selector),fallback=false;
  const openNode=document.querySelector<HTMLElement>('[data-learning-node-panel="true"]');
  let panelHint='';
  if(openNode&&(lesson.route==='visual'||lesson.route==='visual-advanced')){
   if(lesson.route==='visual'&&n===3&&openNode.dataset.learningNodeId?.startsWith('statein_')){
    const formula=shownElement(target('node-formula'));el=formula?.parentElement??shownElement(target('node-close'));panelHint=tr('Inspect the formula in the open state editor.');
   } else {el=shownElement(target('node-close'));panelHint=tr('Close the node editor first, then find the canvas control.')}
  }
  if(!el&&t.fallback){el=shownElement(t.fallback);fallback=!!el}
  if(!el){setHint(tr(t.prompt||'The control is not on screen. Return to the preceding step and try it first.'));return}
  el.classList.add('learning-highlight');
  // Keep the actual target visible until the learner changes instructions. No expiring timeout.
  // Do not hide the sidebar by horizontally scrolling the document.
  if(el.classList.contains('react-flow__node')&&el.dataset.id){window.dispatchEvent(new CustomEvent('cc-learning-focus-node',{detail:{id:el.dataset.id}}))}
  else el.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});
  if(panelHint)setHint(panelHint);
  else if(t.prompt&&fallback)setHint(tr(t.prompt)+tr(' The required control is highlighted.'));
  else if((el as HTMLButtonElement).disabled)setHint(tr('The highlighted control is disabled. Complete its required fields or preceding action first.'));
  else setHint(tr('The highlighted control is ready. Follow the instruction and press Done.'));
 }
 const choose=(v:boolean)=>{if(!v)clearHighlight();setOpen(v);try{localStorage.setItem(practiceStoragePrefix()+'guide',v?'open':'closed')}catch{}};
 return <section ref={guideRef} data-learning-guide className="sticky top-0 z-[60] shrink-0 border-b border-indigo-200 bg-indigo-50 px-4 py-3 md:px-6" aria-label={tr("Practice guide")}>
  <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-semibold text-indigo-700"><span>{tr('LEVEL {level} · LESSON {lesson}/{total}',{level:lesson.level,lesson:index+1,total:LESSONS.length})}</span><span className="rounded bg-white px-2 py-0.5 text-indigo-800">{tr('{count} completed',{count:completed.length})}</span></div><div className="flex gap-3 items-center"><button className="text-xs text-indigo-700 underline" onClick={()=>choose(!open)}>{tr(open?'Hide guide':'Show guide')}</button><button className="text-xs text-muted hover:text-red-700" onClick={()=>{if(confirm(tr('Reset the practice project and lessons? Your real Studio projects will not change.'))){resetPractice();window.location.href='/learn'}}}>{tr('Reset')}</button></div></div>
  {open&&<div className="mt-2 max-w-5xl"><div className="flex flex-wrap gap-2 items-center"><h2 className="text-base font-semibold text-foreground">{tr(lesson.title)}</h2><span className="text-sm text-indigo-700 font-medium">{tr('Step {step} of {total}',{step:n+1,total:lesson.steps.length})}</span></div>
   <div className="flex gap-1 my-2" aria-label={tr("Lesson instructions")}>{lesson.steps.map((_,k)=><button key={k} onClick={()=>select(k)} className={'flex-1 max-w-16 h-1.5 rounded-full '+(k<=n?'bg-indigo-600':'bg-indigo-200')} aria-label={tr('Go to instruction {step}',{step:k+1})} aria-current={k===n?'step':undefined}/>)}</div>
   <div className="rounded-lg border border-indigo-200 bg-white p-3 flex flex-wrap gap-3 items-start justify-between">
    <div className="min-w-0 flex-1"><div className="flex gap-2 items-start"><span className="shrink-0 rounded bg-indigo-600 text-white px-2 text-sm font-bold">{n+1}</span><p className="font-semibold text-sm sm:text-base text-foreground">{tr(step.action)}</p></div>
     {step.example&&<div className="mt-2 flex items-center gap-2 flex-wrap"><span className="text-xs font-semibold text-muted">{tr('TRY THIS:')}</span><code className="px-2 py-1 rounded bg-indigo-50 text-sm text-indigo-900 break-words whitespace-pre-wrap">{tr(step.example)}</code><button className="text-xs text-indigo-700 underline" onClick={async()=>{try{await navigator.clipboard.writeText(tr(step.example!));setHint(tr('Example copied. Paste it into the field.'))}catch{setHint(tr('Select and copy the example text manually.'))}}}>{tr('Copy')}</button></div>}
     {step.result&&<p className="mt-1 text-sm text-muted"><strong>{tr('Look for:')}</strong> {tr(step.result)}</p>}
     {hint&&<p role="status" className="mt-1 text-xs text-indigo-700">{hint}</p>}
    </div>
    {TARGETS[lesson.route]?.[n]&&<button onClick={locate} className="shrink-0 px-3 py-2 rounded-lg border border-indigo-200 text-sm font-semibold text-indigo-700 bg-indigo-50">{tr('Find control')}</button>}
   </div>
   <div className="mt-2 flex items-center flex-wrap gap-2">
    {n>0?<button className="px-3 py-1.5 rounded-lg text-sm text-indigo-700" onClick={()=>select(n-1)}>{tr('Back one step')}</button>:index>0&&<Link className="px-3 py-1.5 rounded-lg text-sm text-indigo-700" href={'/learn/'+LESSONS[index-1].route} onClick={()=>{try{localStorage.removeItem(STEP_KEY()+LESSONS[index-1].route)}catch{}}}>{tr('Previous lesson')}</Link>}
    {!last?<button onClick={()=>select(n+1)} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">{tr('Done · next step')}</button>:next?<Link onClick={complete} href={'/learn/'+next.route} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">{tr('Done · next lesson')}</Link>:<button onClick={complete} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">{tr('Finish training')}</button>}
    {verified&&<span className="text-xs font-medium text-emerald-700">{tr('✓ Practice action saved')}</span>}
    <details className="text-sm"><summary className="cursor-pointer text-indigo-700 font-medium">{tr('Why?')}</summary><p className="mt-2 max-w-xl text-muted">{tr(lesson.why)}</p></details>
    {lesson.level===1&&<details className="text-sm"><summary className="cursor-pointer text-indigo-700 font-medium">{tr('Read source')}</summary><p className="whitespace-pre-line mt-2 text-muted max-w-3xl">{practiceSource(locale)}</p><p className="mt-2 text-xs text-muted"><a href="https://contextube.ai/for-agents" target="_blank" rel="noopener" className="underline">{tr('ConteXtube agent guide')}</a></p></details>}
    <details className="text-xs text-muted"><summary className="cursor-pointer font-medium">{tr('All lessons')}</summary><div className="mt-2 flex flex-wrap gap-2 max-w-3xl">{LESSONS.map(l=><Link key={l.route} href={'/learn/'+l.route} className="px-2 py-1 bg-white border rounded text-indigo-700">{completed.includes(l.route)?'✓ ':''}{l.level} · {tr(l.title)}</Link>)}</div></details>
   </div>
   {completed.length===LESSONS.length&&<p className="mt-2 text-sm font-semibold text-emerald-700">{tr('Training complete. Exit practice to create your own project.')}</p>}
  </div>}
 </section>
}
