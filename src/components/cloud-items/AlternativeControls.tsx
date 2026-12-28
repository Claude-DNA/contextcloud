'use client';

import { useEffect, useState } from 'react';
import { tr } from '@/i18n/client';
import { studioFetch } from '@/lib/learning/client';
import type { AlternativeChoice, CardAlternative } from '@/lib/context-alternatives';

export default function AlternativeControls({ id, choice, onChoice, onActivated, disabled = false, onWriteBusy }:
  { id: string; choice: AlternativeChoice; onChoice: (v: AlternativeChoice) => void; onActivated: () => void | Promise<void>; disabled?: boolean; onWriteBusy?: (v:boolean)=>void }) {
  const [open, setOpen] = useState(false);
  const [alternatives, setAlternatives] = useState<CardAlternative[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const endpoint = '/api/v1/cloud-items/' + encodeURIComponent(id) + '/alternatives';
  useEffect(() => {
    let active = true;
    studioFetch(endpoint).then(async res => {
      if (!res.ok) throw new Error('Unavailable');
      const data = await res.json();
      if(active) {setAlternatives(data.alternatives ?? []);setHistoryCount(Number(data.history_count)||0);}
    }).catch(()=>{if(active)setError(tr('Could not load alternatives.'));})
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[endpoint]);
  const write = async (body: Record<string,unknown>, message: string) => {
    setBusy(true); setError(''); onWriteBusy?.(true);
    try {
      const res = await studioFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if (!res.ok) throw new Error(message);
      await onActivated();
    } catch { setError(message); }
    finally { setBusy(false); onWriteBusy?.(false); }
  };
  const activate = async (alt: CardAlternative) => {
    if (!confirm(tr('Make this alternative current? The current saved card will become an alternative. Unsaved edits will be discarded.'))) return;
    await write({alternative_id:alt.id},tr('Could not activate alternative.'));
  };
  const undo = async () => {
    if (!confirm(tr('Undo the last saved change to this card? Unsaved edits will be discarded. Named alternatives will remain available.'))) return;
    await write({action:'undo'},tr('Could not undo the last edit.'));
  };
  const remove = async (alt:CardAlternative) => {
    if (!confirm(tr('Delete this named alternative? The current card and undo history will not change.'))) return;
    setBusy(true);setError('');onWriteBusy?.(true);
    try {
      const res=await studioFetch(endpoint+'?alternative_id='+encodeURIComponent(alt.id),{method:'DELETE'});
      if(!res.ok)throw new Error('Could not delete');
      setAlternatives(prev=>prev.filter(a=>a.id!==alt.id));
    } catch {setError(tr('Could not delete alternative.'));}
    finally {setBusy(false);onWriteBusy?.(false);}
  };
  return <section className="space-y-2 border-t border-border pt-3">
    <div className="flex items-center gap-3 flex-wrap">
      <button type="button" onClick={undo} disabled={disabled || busy || historyCount===0}
        className="px-3 py-1.5 text-xs font-medium border border-border rounded bg-card-bg hover:bg-accent/5 disabled:opacity-40"
        title={tr('Studio keeps up to 10 saved changes for this card.')}>{tr('↶ Undo last saved edit')} {historyCount>0&&<span className="text-muted">({historyCount})</span>}</button>
      <span className="text-xs text-muted">{tr('Up to 10 saved changes')}</span>
    </div>
    <label className="flex items-start gap-2 text-sm text-foreground">
      <input type="checkbox" checked={choice.retain_previous === true} disabled={disabled || busy}
        onChange={e=>onChoice({...choice,retain_previous:e.target.checked})} className="mt-1 accent-accent" />
      <span>{tr('Preserve previous version as an alternative')}</span>
    </label>
    {choice.retain_previous && <input value={choice.alternative_label || ''} maxLength={200} disabled={disabled || busy}
      onChange={e=>onChoice({...choice,alternative_label:e.target.value})}
      placeholder={tr('Name for the previous version (optional)')}
      className="w-full px-3 py-2 border border-border rounded-lg text-sm bg-card-bg" />}
    <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} disabled={disabled || busy}
      className="text-xs font-medium text-accent hover:underline disabled:opacity-50">{tr(open?'Hide alternatives':'View alternatives')} {alternatives.length>0&&<span>({alternatives.length})</span>}</button>
    {busy && <p className="text-xs text-muted">{tr('Loading…')}</p>}
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {open && <div className="space-y-2">
      <p className="text-xs text-muted">{tr('Alternatives are private card versions, not current context. The card keeps its existing scene links.')}</p>
      {!busy && !error && !alternatives.length && <p className="text-xs text-muted">{tr('No saved alternatives yet.')}</p>}
      {alternatives.map(alt=><div key={alt.id} className="border border-border rounded-lg p-3 space-y-1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-medium text-sm break-all">{alt.label}</div>
          <time className="text-xs text-muted" dateTime={alt.saved_at}>{new Date(alt.saved_at).toLocaleString()}</time>
        </div>
        {alt.label!==alt.title && <div className="text-sm font-medium">{alt.title}</div>}
        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{alt.content}</p>
        {!!alt.tags?.length && <p className="text-xs text-muted">{alt.tags.join(', ')}</p>}
        <div className="flex gap-2">
          <button type="button" disabled={disabled || busy} onClick={()=>activate(alt)} className="text-xs font-medium px-2 py-1 border border-border rounded bg-card-bg hover:bg-accent/5 disabled:opacity-50">{tr('Make current')}</button>
          <button type="button" disabled={disabled || busy} onClick={()=>remove(alt)} className="text-xs text-red-600 px-2 py-1 hover:bg-red-50 rounded disabled:opacity-50">{tr('Delete alternative')}</button>
        </div>
      </div>)}
    </div>}
  </section>;
}
