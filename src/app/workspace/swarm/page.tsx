'use client';

import { useEffect,useState,useCallback } from 'react';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import { useProject } from '@/context/ProjectContext';
import { useLocale } from '@/i18n/client';
import { studioFetch } from '@/lib/learning/client';

type Grant={id:string;parent_id:string|null;label:string;role:string;permissions:string[];cloud_types:string[];key_prefix:string;expires_at:string;revoked_at:string|null};
type Snapshot={id:string;label:string;created_at:string};
type Proposal={id:string;snapshot_id:string;label:string;author:string|null;task_ref:string;status:string;resolution?:string|null;created_at:string};
type Diff={change:{op:string;id:string;title?:string;content?:string;tags?:string[];cloud_type?:string};before:{title:string;content:string;tags:string[];cloud_type:string}|null};
type Status={snapshots:Snapshot[];grants:Grant[];proposals:Proposal[]};
const types=['arc','characters','scenes','world','ideas','references'];
const pane='border border-border rounded-xl bg-card-bg p-5 space-y-4';
const button='px-4 py-2 border border-border rounded-lg text-sm font-medium disabled:opacity-50';
const primary=button+' bg-accent text-white';
const input='border border-border rounded-lg px-3 py-2 w-full bg-background text-foreground';
export default function SwarmPage(){
  const {activeProjectId,projects,projectReady,practice}=useProject();
  const ru=useLocale()==='ru';
  const project=projects.find(p=>p.id===activeProjectId);
  return <div className="flex min-h-screen"><Sidebar/><main className="flex-1 ml-60 min-w-0 flex flex-col"><Header/>
    <div className="max-w-5xl w-full mx-auto px-4 py-8 space-y-5">
      <div><div className="text-xs uppercase tracking-wider text-muted">{ru?'Техническая версия':'Technical preview'}</div>
        <h1 className="text-2xl font-semibold">{ru?'Рабочее пространство роя':'Swarm workspace'}</h1>
        <p className="mt-2 text-sm text-muted">{ru?'Подключите внешний оркестратор. Агенты работают с версиями контекста и предлагают изменения; общий проект меняется только после разрешённого принятия предложения.':'Connect an external orchestrator. Agents work with versions of the context and submit proposals; the shared project changes only after authorized acceptance.'}</p>
      </div>
      {practice||!projectReady||!project?<div className={pane}>{ru?'Выберите сохранённый проект в верхней панели. Учебный режим не подключает агентов.':'Select a saved project in the top bar. Practice mode does not connect agents.'}</div>:<Workspace key={project.id} projectId={project.id} title={project.title} ru={ru}/>}
    </div>
    </main></div>;
}

function Workspace({projectId,title,ru}:{projectId:string;title:string;ru:boolean}){
  const t=(en:string,r:string)=>ru?r:en;
  const {refreshProjects}=useProject();
  const [data,setData]=useState<Status|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [label,setLabel]=useState(''),[days,setDays]=useState(7),[merge,setMerge]=useState(false),[propose,setPropose]=useState(true),[selectedTypes,setSelectedTypes]=useState(types);
  const [token,setToken]=useState(''),[copy,setCopy]=useState(false),[snapshotLabel,setSnapshotLabel]=useState('');
  const [review,setReview]=useState<(Proposal&{diff:Diff[]})|null>(null),[reason,setReason]=useState(''),[reset,setReset]=useState('');
  const call=useCallback(async(action:string,args:Record<string,unknown>={})=>{
    const response=await studioFetch('/api/v1/swarm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project_id:projectId,action,...args})});
    const json=await response.json();
    if(!response.ok)throw new Error(json.error+(json.details?.conflicts?.length?' ('+json.details.conflicts.join(', ')+')':''));
    return json;
  },[projectId]);
  const load=useCallback(async()=>{try{setData(await call('status'));}catch(e){setError(String(e instanceof Error?e.message:e));}},[call]);
  useEffect(()=>{void load();},[load]);
  async function act(action:string,args:Record<string,unknown>,after?:(v:any)=>void){ // API responses depend on action
    setBusy(true);setError('');
    try{const out=await call(action,args);after?.(out);await load();}
    catch(e){setError(String(e instanceof Error?e.message:e));}
    finally{setBusy(false);}
  }
  const typeLabel=(v:string)=>({arc:t('Arc','Сюжет'),characters:t('Characters','Персонажи'),scenes:t('Stage','Локации'),world:t('World','Мир'),ideas:t('Ideas','Идеи'),references:t('References','Источники')}[v]??v);
  const stateLabel=(v:string)=>({pending:t('Pending','На рассмотрении'),accepted:t('Accepted','Принято'),rejected:t('Rejected','Отклонено')}[v]??v);
  const date=(v:string)=>new Date(v).toLocaleString(ru?'ru-RU':'en-CA');
  return <>
    <div className={pane}>
      <h2 className="font-semibold">{title}</h2>
      <p className="text-sm text-muted">{t('Project ID','ID проекта')}: <code className="break-all">{projectId}</code></p>
      <div className="flex flex-wrap gap-4 text-sm text-accent">
        <a className="underline" href="/api/v1/swarm/guide" target="_blank" rel="noreferrer">{t('Machine-readable instructions','Машиночитаемая инструкция')}</a>
        <span className="break-all">MCP: /api/v1/swarm/mcp</span>
        <a className="underline" href="https://contextube.ai/for-agents" target="_blank" rel="noreferrer">{t('ConteXtube library','Библиотека ConteXtube')}</a>
      </div>
      <p className="text-xs text-muted">{t('Only selected cloud card types in this project are exposed, including their saved snapshots. Keep personal memories in separate projects. Account credentials, billing, manuscript files and publication remain outside this protocol. Store tokens in your trusted orchestrator configuration, not in messages.','Доступны только выбранные типы карточек этого проекта, включая сохранённые версии. Храните личные воспоминания в отдельных проектах. Ключи аккаунта, платежи, рукописи и публикация исключены из протокола. Храните токены в настройках доверенного оркестратора, а не в сообщениях.')}</p>
    </div>
    {error&&<div role="alert" className="border border-red-300 rounded-lg p-3 text-red-700 break-words">{error}</div>}
    <section className={pane}>
      <h2 className="font-semibold">{t('1. Authorize an orchestrator','1. Разрешите доступ оркестратору')}</h2>
      <p className="text-sm text-muted">{t('Create a separate, expiring credential. The orchestrator can delegate narrower access to its agents.','Создайте отдельный ключ с ограниченным сроком действия. Оркестратор может делегировать агентам более узкие права.')}</p>
      <label className="block text-sm">{t('Orchestrator name','Имя оркестратора')}<input className={input} maxLength={100} value={label} onChange={e=>setLabel(e.target.value)}/></label>
      <label className="block text-sm max-w-xs">{t('Expires in days (1–30)','Срок действия в днях (1–30)')}<input className={input} type="number" min={1} max={30} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
      <div className="flex flex-wrap gap-3 text-sm">{types.map(v=><label className="flex items-center gap-2" key={v}><input type="checkbox" checked={selectedTypes.includes(v)} onChange={e=>setSelectedTypes(old=>e.target.checked?[...old,v]:old.filter(x=>x!==v))}/>{typeLabel(v)}</label>)}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={propose} onChange={e=>setPropose(e.target.checked)}/>{t('Allow proposals','Разрешить предложения')}</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={merge} onChange={e=>setMerge(e.target.checked)}/>{t('Allow orchestrator to accept proposals into this project (otherwise owner review required)','Разрешить оркестратору принимать предложения в проект (иначе необходима проверка владельцем)')}</label>
      <button disabled={busy||!label.trim()||!selectedTypes.length||days<1||days>30||!Number.isInteger(days)} className={primary} onClick={()=>void act('grant',{label,days,cloud_types:selectedTypes,permissions:['read',...(propose?['propose']:[]),...(merge?['merge']:[])]},v=>{setToken(v.token);setCopy(false);setLabel('');setMerge(false);})}>{t('Generate scoped key','Создать ключ доступа')}</button>
      {token&&<div className="border border-amber-300 p-4 rounded-lg space-y-2"><p className="font-semibold text-sm">{t('Copy this token now. It is shown once.','Скопируйте токен сейчас. Он показывается один раз.')}</p><code className="block break-all text-sm select-all">{token}</code><div className="flex gap-2"><button className={button} onClick={async()=>{try{await navigator.clipboard.writeText(token);setCopy(true);}catch{setError(t('Copy manually.','Скопируйте вручную.'));}}}>{copy?t('Copied','Скопировано'):t('Copy','Копировать')}</button><button className={button} onClick={()=>setToken('')}>{t('Hide token','Скрыть токен')}</button></div></div>}
      <div className="space-y-2">{data?.grants.map(g=><div key={g.id} className="border border-border p-3 rounded-lg flex flex-wrap justify-between gap-2 text-sm">
        <div className="min-w-0"><strong>{g.label}</strong> · {g.role}<p className="text-xs text-muted break-all">{g.key_prefix} · {g.permissions.join(', ')} · {g.cloud_types.map(typeLabel).join(', ')}</p><p className="text-xs text-muted">{g.revoked_at?t('Revoked','Отозван'):date(g.expires_at)}</p></div>
        {!g.revoked_at&&<button className={button} disabled={busy} onClick={()=>void act('revoke',{grant_id:g.id},()=>setToken(''))}>{t('Revoke','Отозвать')}</button>}
      </div>)}</div>
    </section>
    <section className={pane}>
      <h2 className="font-semibold">{t('2. Save a project snapshot','2. Сохраните версию проекта')}</h2>
      <p className="text-sm text-muted">{t('Snapshots are immutable, private references. Agents can work independently from the same version. Editing or deleting a live card does not erase its saved snapshots; reset the swarm workspace to remove them.','Версии неизменяемы и закрыты. Агенты могут независимо работать с одной версией. Изменение или удаление карточки не стирает сохранённые версии; для этого очистите пространство роя.')}</p>
      <div className="flex flex-wrap gap-2"><input className={input+' flex-1 min-w-40'} maxLength={100} value={snapshotLabel} onChange={e=>setSnapshotLabel(e.target.value)} placeholder={t('Baseline for the next task','Базовая версия для следующей задачи')}/><button className={primary} disabled={busy||!snapshotLabel.trim()} onClick={()=>void act('snapshot',{label:snapshotLabel},()=>setSnapshotLabel(''))}>{t('Capture snapshot','Сохранить версию')}</button></div>
      {data?.snapshots.map(s=><div key={s.id} className="border border-border rounded-lg p-3 text-sm"><strong>{s.label}</strong><p className="text-xs text-muted break-all">{s.id} · {date(s.created_at)}</p></div>)}
    </section>
    <section className={pane}>
      <div className="flex justify-between gap-2 items-center"><h2 className="font-semibold">{t('3. Review agent proposals','3. Проверьте предложения агентов')}</h2><button className={button} disabled={busy} onClick={()=>void load()}>{t('Refresh','Обновить')}</button></div>
      {!data?.proposals.length&&<p className="text-sm text-muted">{t('No proposals yet. Your external orchestrator assigns the tasks.','Предложений пока нет. Задачи назначает внешний оркестратор.')}</p>}
      {data?.proposals.map(p=><button key={p.id} className="border border-border rounded-lg p-3 w-full text-left text-sm hover:border-accent" disabled={busy} onClick={()=>void act('proposal',{proposal_id:p.id},v=>{setReview(v);setReason('');})}><strong>{p.label}</strong> · {stateLabel(p.status)}<p className="text-xs text-muted">{p.author??t('Owner','Владелец')} · {p.task_ref||p.snapshot_id}</p></button>)}
      {review&&<div className="border border-accent rounded-lg p-4 space-y-3">
        <h3 className="font-semibold break-words">{review.label} · {stateLabel(review.status)}</h3>
        {review.diff.map(({change:c,before:b})=><div key={c.id} className="border border-border rounded-lg p-3 space-y-2">
          <p className="text-xs text-muted break-all">{c.op==='edit'?t('Edit','Изменить'):t('Create','Создать')} · {typeLabel(c.cloud_type??b?.cloud_type??'')} · {c.id}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0"><p className="text-xs font-semibold text-muted">{t('Before','До')}</p>{b?<><strong className="break-words">{b.title}</strong><p className="text-sm whitespace-pre-wrap break-words">{b.content}</p><p className="text-xs break-words">{b.tags.join(', ')}</p></>:<span className="text-muted">{t('New card','Новая карточка')}</span>}</div>
            <div className="min-w-0"><p className="text-xs font-semibold text-accent">{t('Proposed','Предложено')}</p><strong className="break-words">{c.title??b?.title}</strong><p className="text-sm whitespace-pre-wrap break-words">{c.content??b?.content}</p><p className="text-xs break-words">{(c.tags??b?.tags??[]).join(', ')}</p></div>
          </div>
        </div>)}
        {review.status==='pending'&&<><label className="block text-sm">{t('Review note (optional)','Комментарий (необязательно)')}<textarea className={input} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label><p className="text-xs text-muted">{t('Acceptance updates the live project cards. A stale proposal is refused, not overwritten.','Принятие изменяет карточки проекта. Устаревшие предложения отклоняются без перезаписи.')}</p><div className="flex flex-wrap gap-2"><button className={primary} disabled={busy} onClick={()=>void act('decide',{proposal_id:review.id,decision:'accept',reason},()=>{setReview(null);void refreshProjects();})}>{t('Accept changes','Принять изменения')}</button><button className={button} disabled={busy} onClick={()=>void act('decide',{proposal_id:review.id,decision:'reject',reason},()=>setReview(null))}>{t('Reject','Отклонить')}</button></div></>}
        <button className={button} onClick={()=>setReview(null)}>{t('Close review','Закрыть просмотр')}</button>
      </div>}
    </section>
    <section className={pane}>
      <h2 className="font-semibold">{t('Reset private swarm records','Очистить закрытые данные роя')}</h2>
      <p className="text-sm text-muted">{t('Revokes all keys and permanently deletes snapshots and proposals for this project. Accepted changes to Studio cards remain. Type RESET SWARM to confirm.','Отзывает все ключи и безвозвратно удаляет версии и предложения этого проекта. Уже принятые изменения карточек сохраняются. Для подтверждения введите RESET SWARM.')}</p>
      <input className={input} autoComplete="off" value={reset} onChange={e=>setReset(e.target.value)} placeholder="RESET SWARM"/>
      <button className={button+' text-red-700'} disabled={busy||reset!=='RESET SWARM'} onClick={()=>void act('reset',{confirm:reset},()=>{setReset('');setReview(null);setToken('');})}>{t('Reset swarm workspace','Очистить пространство роя')}</button>
    </section>
  </>;
}
