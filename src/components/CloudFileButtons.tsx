'use client';

import { studioFetch } from '@/lib/learning/client';

import { tr } from '@/i18n/client';
import { useRef, useState } from 'react';
import { useProject } from '@/context/ProjectContext';
import { load, practiceLocale, practiceText } from '@/lib/learning/data';
import { MAX_CLOUD_FILE_BYTES } from '@/lib/cloud-file';

/**
 * "Save cloud file" downloads the selected project's whole cloud as one .cloud.json file;
 * "Open cloud file" makes a new project from such a file. No AI is used either way.
 */
export default function CloudFileButtons() {
  const { activeProjectId, setActiveProjectId, refreshProjects, practice } = useProject();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const open = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      if (file.size > MAX_CLOUD_FILE_BYTES) throw new Error('This file is larger than 8 MB, so it is not a cloud file.');
      const res = await studioFetch('/api/v1/import/cloud-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await file.text() });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'The file could not be opened.');
      await refreshProjects();
      setActiveProjectId(d.project.id);
      setMessage({ ok: true, text: tr("Opened \"{title}\" as a new project: {imported} items.", { title: d.project.title, imported: d.imported }) });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const practiceExport=()=>{const kind:Record<string,string>={arc:"plot",characters:"characters",scenes:"stage",world:"universe",ideas:"ideas",references:"references"};const file={format:"context-cloud",version:1,exported_at:new Date().toISOString(),generator:"ContextCloud Studio Learning",cloud:{title:practiceText("The Three Little Pigs — Practice"),description:practiceText("Original tutorial retelling"),rights:"own",language:practiceLocale(),source_author:practiceText("Traditional")},elements:load().items.map(i=>({kind:kind[i.cloud_type],title:i.title,text:i.content,metadata:Object.fromEntries(Object.entries(i.metadata).filter(([k])=>k!=="image"))}))};const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="three-little-pigs.cloud.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
  const button = 'px-4 py-2 rounded-lg text-sm font-medium border border-border text-foreground hover:bg-gray-50 transition-colors disabled:opacity-50 whitespace-nowrap';
  return (
    <div className="relative flex items-center gap-3">
      {practice ? <button data-learning-target="cloud-download" className={button} onClick={practiceExport}>{tr("Save cloud file")}</button> : activeProjectId && (
        <a href={`/api/v1/projects/${activeProjectId}/cloud-file`} className={button}>{tr("Save cloud file")}</a>
      )}
      <button type="button" className={button} disabled={busy || practice} title={practice?tr("Practice uses its own sample project"):undefined} onClick={() => input.current?.click()}>
        {busy ? tr("Opening…") : tr("Open cloud file")}
      </button>
      <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label={tr("Cloud file to open")}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); }} />
      {message && (
        <p role="status" className={`absolute right-0 top-full z-10 mt-2 w-72 rounded-lg border border-border bg-white p-3 text-sm shadow ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>
          {tr(message.text)}
        </p>
      )}
    </div>
  );
}
