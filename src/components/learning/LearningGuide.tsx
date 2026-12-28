'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { load, resetPractice, SOURCE } from '@/lib/learning/data';
import { tr } from '@/i18n/client';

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
  {action:'Leave the five beats checked, then click Build graph in the dialog.',find:'Build graph',result:'Scene nodes and their connections appear on the canvas.'},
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

const PROGRESS='cc-learning:steps';
const STEP_KEY='cc-learning:instruction:';
function storedStep(route:string,max:number){try{const n=Number(localStorage.getItem(STEP_KEY+route)||0);return Number.isInteger(n)?Math.max(0,Math.min(max-1,n)):0}catch{return 0}}
function labelOf(e:HTMLElement){return [e.textContent?.trim(),e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('placeholder')].filter(Boolean).join(' ')}
export default function LearningGuide(){
 const pathname=usePathname(),slug=pathname.split('/')[2]||'traditional';
 const index=Math.max(0,LESSONS.findIndex(l=>l.route===slug)),lesson=LESSONS[index],next=LESSONS[index+1];
 const [open,setOpen]=useState(true),[completed,setCompleted]=useState<string[]>([]),[markers,setMarkers]=useState<string[]>([]),[hint,setHint]=useState('');
 const [position,setPosition]=useState({route:'',n:0});
 const n=position.route===slug?Math.min(position.n,lesson.steps.length-1):0;
 const step=lesson.steps[n],last=n===lesson.steps.length-1;
 useEffect(()=>{const update=()=>setMarkers([...load().milestones]);update();try{setCompleted(JSON.parse(localStorage.getItem(PROGRESS)||'[]'));setOpen(localStorage.getItem('cc-learning:guide')!=='closed')}catch{}window.addEventListener('cc-learning-update',update);return()=>window.removeEventListener('cc-learning-update',update)},[]);
 useEffect(()=>{setPosition({route:slug,n:storedStep(slug,lesson.steps.length)});setHint('')},[slug,lesson.steps.length]);
 const verified=!!lesson.check&&markers.includes(lesson.check);
 function complete(){const list=[...new Set([...completed,lesson.route])];setCompleted(list);try{localStorage.setItem(PROGRESS,JSON.stringify(list))}catch{}}
 function select(k:number){setPosition({route:slug,n:k});setHint('');try{localStorage.setItem(STEP_KEY+slug,String(k))}catch{}}
 function locate(i:Instruction){
  document.querySelectorAll('.learning-highlight').forEach(e=>e.classList.remove('learning-highlight'));
  let el=i.selector?document.querySelector<HTMLElement>(i.selector):null;
  if(!el&&i.find){
   const text=tr(i.find),candidates=[...document.querySelectorAll<HTMLElement>('main button, main input, main textarea, main select, main label, main [role="tab"], main h2, main h3, main [role="button"]')].filter(e=>!e.closest('[data-learning-guide]')&&e.getBoundingClientRect().width>0);
   let matching=candidates.filter(e=>labelOf(e).includes(text));
   if(i.within){const card=candidates.find(e=>e.tagName==='H3'&&e.textContent?.trim()===i.within);if(card){let parent=card.parentElement;while(parent&&!parent.querySelector('button'))parent=parent.parentElement;if(parent){const inner=matching.filter(e=>parent!.contains(e));if(inner.length)matching=inner;else{let outer=parent.parentElement;while(outer&&outer!==document.querySelector('main')){const found=matching.filter(e=>outer!.contains(e));if(found.length===1){matching=found;break}outer=outer.parentElement}}}}}
   el=matching.find(e=>e.textContent?.trim()===text||e.getAttribute('aria-label')===text)||matching[matching.length-1]||null;
  }
  if(el){el.classList.add('learning-highlight');el.scrollIntoView({behavior:'smooth',block:'center'});setHint('Look for the orange outline.');setTimeout(()=>el?.classList.remove('learning-highlight'),6000)}
  else setHint('Open the relevant card or panel first, then try Find again.');
 }
 const choose=(v:boolean)=>{setOpen(v);try{localStorage.setItem('cc-learning:guide',v?'open':'closed')}catch{}};
 return <section data-learning-guide className="sticky top-0 z-20 shrink-0 border-b border-indigo-200 bg-indigo-50 px-4 py-3 md:px-6" aria-label="Practice guide">
  <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-semibold text-indigo-700"><span>LEVEL {lesson.level} · LESSON {index+1}/{LESSONS.length}</span><span className="rounded bg-white px-2 py-0.5 text-indigo-800">{completed.length} completed</span></div><div className="flex gap-3 items-center"><button className="text-xs text-indigo-700 underline" onClick={()=>choose(!open)}>{open?'Hide guide':'Show guide'}</button><button className="text-xs text-muted hover:text-red-700" onClick={()=>{if(confirm('Reset the practice project and lessons? Your real Studio projects will not change.')){resetPractice();window.location.href='/learn'}}}>Reset</button></div></div>
  {open&&<div className="mt-2 max-w-5xl"><div className="flex flex-wrap gap-2 items-center"><h2 className="text-base font-semibold text-foreground">{lesson.title}</h2><span className="text-sm text-indigo-700 font-medium">Step {n+1} of {lesson.steps.length}</span></div>
   <div className="flex gap-1 my-2" aria-label="Lesson instructions">{lesson.steps.map((_,k)=><button key={k} onClick={()=>select(k)} className={'flex-1 max-w-16 h-1.5 rounded-full '+(k<=n?'bg-indigo-600':'bg-indigo-200')} aria-label={'Go to instruction '+(k+1)} aria-current={k===n?'step':undefined}/>)}</div>
   <div className="rounded-lg border border-indigo-200 bg-white p-3 flex flex-wrap gap-3 items-start justify-between">
    <div className="min-w-0 flex-1"><div className="flex gap-2 items-start"><span className="shrink-0 rounded bg-indigo-600 text-white px-2 text-sm font-bold">{n+1}</span><p className="font-semibold text-sm sm:text-base text-foreground">{step.action}</p></div>
     {step.example&&<div className="mt-2 flex items-center gap-2 flex-wrap"><span className="text-xs font-semibold text-muted">TRY THIS:</span><code className="px-2 py-1 rounded bg-indigo-50 text-sm text-indigo-900 break-words whitespace-pre-wrap">{step.example}</code><button className="text-xs text-indigo-700 underline" onClick={async()=>{try{await navigator.clipboard.writeText(step.example!);setHint('Example copied. Paste it into the field.')}catch{setHint('Select and copy the example text manually.')}}}>Copy</button></div>}
     {step.result&&<p className="mt-1 text-sm text-muted"><strong>Look for:</strong> {step.result}</p>}
     {hint&&<p role="status" className="mt-1 text-xs text-indigo-700">{hint}</p>}
    </div>
    {step.find&&<button onClick={()=>locate(step)} className="shrink-0 px-3 py-2 rounded-lg border border-indigo-200 text-sm font-semibold text-indigo-700 bg-indigo-50">Find control</button>}
   </div>
   <div className="mt-2 flex items-center flex-wrap gap-2">
    {n>0?<button className="px-3 py-1.5 rounded-lg text-sm text-indigo-700" onClick={()=>select(n-1)}>Back one step</button>:index>0&&<Link className="px-3 py-1.5 rounded-lg text-sm text-indigo-700" href={'/learn/'+LESSONS[index-1].route}>Previous lesson</Link>}
    {!last?<button onClick={()=>select(n+1)} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">Done · next step</button>:next?<Link onClick={complete} href={'/learn/'+next.route} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">Done · next lesson</Link>:<button onClick={complete} className="px-3 py-2 rounded-lg text-sm font-semibold bg-accent text-white">Finish training</button>}
    {verified&&<span className="text-xs font-medium text-emerald-700">✓ Practice action saved</span>}
    <details className="text-sm"><summary className="cursor-pointer text-indigo-700 font-medium">Why?</summary><p className="mt-2 max-w-xl text-muted">{lesson.why}</p></details>
    {lesson.level===1&&<details className="text-sm"><summary className="cursor-pointer text-indigo-700 font-medium">Read source</summary><p className="whitespace-pre-line mt-2 text-muted max-w-3xl">{SOURCE}</p><p className="mt-2 text-xs text-muted"><a href="https://contextube.ai/for-agents" target="_blank" rel="noopener" className="underline">ConteXtube agent guide</a></p></details>}
    <details className="text-xs text-muted"><summary className="cursor-pointer font-medium">All lessons</summary><div className="mt-2 flex flex-wrap gap-2 max-w-3xl">{LESSONS.map(l=><Link key={l.route} href={'/learn/'+l.route} className="px-2 py-1 bg-white border rounded text-indigo-700">{completed.includes(l.route)?'✓ ':''}{l.level} · {l.title}</Link>)}</div></details>
   </div>
   {completed.length===LESSONS.length&&<p className="mt-2 text-sm font-semibold text-emerald-700">Training complete. Exit practice to create your own project.</p>}
  </div>}
 </section>
}
