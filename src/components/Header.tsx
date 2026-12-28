'use client';

import { studioFetch } from '@/lib/learning/client';

import { tr, useLocale } from '@/i18n/client';
import { originFor } from '@/i18n/core';
import { useState, useRef, useEffect } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { useProject } from '@/context/ProjectContext';
import { useRouter } from 'next/navigation';
import LearningGuide from '@/components/learning/LearningGuide';

export default function Header() {
  const { data: session, status } = useSession();
  const locale = useLocale();
  const confirmWord = tr('clear');
  const switchLanguage = () => {
    const other = locale === 'ru' ? 'en' : 'ru';
    window.location.href = originFor(other, window.location.href) + window.location.pathname + window.location.search;
  };
  const { activeProjectId, setActiveProjectId, projects, refreshProjects, practice } = useProject();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearing, setClearing] = useState(false);
  const [clearResult, setClearResult] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const activeProject = projects.find(p => p.id === activeProjectId);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    if (dropdownOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  const handleCreate = async () => {
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await studioFetch('/api/v1/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        await refreshProjects();
        setActiveProjectId(data.project.id);
        setNewTitle('');
        setShowNewModal(false);
      } else {
        const data = await res.json().catch(() => ({}));
        setCreateError(data.error || tr("Something went wrong."));
      }
    } catch { setCreateError(tr("Something went wrong.")); }
    setCreating(false);
  };

  const handleClearProject = async () => {
    if (clearConfirmText.trim().toLowerCase() !== confirmWord) return;
    setClearing(true);
    try {
      const url = activeProjectId
        ? `/api/v1/projects/${activeProjectId}/clear`
        : `/api/v1/projects/unassigned/clear`;
      const res = await studioFetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        setClearResult(tr("Deleted {deleted} items.", { deleted: data.deleted }));
        await refreshProjects();
        router.refresh();
        setTimeout(() => {
          setShowClearModal(false);
          setClearConfirmText('');
          setClearResult(null);
        }, 1800);
      } else {
        setClearResult(data.error || tr("Failed to clear project."));
      }
    } catch {
      setClearResult(tr("Something went wrong."));
    }
    setClearing(false);
  };

  if (practice) return <><header className="h-14 border-b border-border flex items-center justify-between gap-2 px-3 md:px-6 bg-card-bg shrink-0">
    <div className="px-3 py-1.5 font-medium text-sm truncate">{activeProject?.title}</div><div className="flex items-center gap-3"><span className="hidden sm:inline text-xs text-muted">{tr("Practice only · prepared AI responses · no charges or publication")}</span><a href="/workspace/arc-cloud" data-learning-exit className="text-xs text-accent font-medium">{tr("Exit practice")}</a></div>
  </header><LearningGuide/></>;
  return (
    <>
      <header className="h-14 border-b border-border flex items-center justify-between gap-2 px-3 md:px-6 bg-card-bg">
        {/* Project switcher */}
        <div className="relative" ref={dropdownRef}>
          <button
            disabled={status !== 'authenticated'}
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 text-sm text-foreground hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors"
          >
            <span className="font-medium truncate max-w-[95px] sm:max-w-[200px]">
              {activeProject ? activeProject.title : tr("All Projects")}
            </span>
            <svg className={`w-3.5 h-3.5 text-muted transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {dropdownOpen && (
            <div className="absolute top-full left-0 mt-1 w-64 bg-white border border-border rounded-xl shadow-lg z-50 overflow-hidden">
              <div className="py-1">
                <button
                  onClick={() => { setActiveProjectId(null); setDropdownOpen(false); }}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${!activeProjectId ? 'text-accent font-medium' : 'text-foreground'}`}
                >{tr("All Projects")}</button>
                {projects.map(p => (
                  <button
                    key={p.id}
                    onClick={() => { setActiveProjectId(p.id); setDropdownOpen(false); }}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors flex items-center justify-between ${activeProjectId === p.id ? 'text-accent font-medium' : 'text-foreground'}`}
                  >
                    <span className="truncate">{p.title}</span>
                    <span className="text-xs text-muted ml-2 shrink-0">{p.item_count}</span>
                  </button>
                ))}
              </div>
              <div className="border-t border-border">
                <button
                  onClick={() => { setDropdownOpen(false); setCreateError(null); setShowNewModal(true); }}
                  className="w-full text-left px-4 py-2 text-sm text-accent hover:bg-gray-50 transition-colors font-medium"
                >{tr("+ New Project")}</button>
                <button
                  onClick={() => { setDropdownOpen(false); setClearConfirmText(''); setClearResult(null); setShowClearModal(true); }}
                  className="w-full text-left px-4 py-2 text-sm text-red-500 hover:bg-red-50 transition-colors font-medium border-t border-border"
                >
                  🗑 {activeProjectId ? tr("Clear \"{title}\"…", { title: activeProject?.title }) : tr("Clear all unassigned items…")}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <button
            onClick={switchLanguage}
            className="text-xs text-muted hover:text-foreground transition-colors"
            title={locale === 'ru' ? 'Switch to English' : 'Перейти на русский'}
            lang={locale === 'ru' ? 'en' : 'ru'}
          >{locale === 'ru' ? 'English' : 'Русский'}</button>
          {status === 'loading' ? (
            <div className="w-8 h-8 rounded-full bg-gray-200 animate-pulse" />
          ) : session?.user ? (
            <div className="flex items-center gap-3">
              <span className="hidden sm:inline text-sm text-foreground/70 truncate max-w-40">{session.user.name || session.user.email}</span>
              {session.user.image ? (
                <img
                  src={session.user.image}
                  alt=""
                  className="w-8 h-8 rounded-full"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center text-xs font-medium">
                  {(session.user.name || session.user.email || '?')[0].toUpperCase()}
                </div>
              )}
              <button
                onClick={() => signOut()}
                className="text-xs text-muted hover:text-foreground transition-colors"
              >{tr("Sign out")}</button>
            </div>
          ) : (
            <Link
              href="/auth/signin"
              className="px-4 py-1.5 bg-accent text-white text-sm rounded-lg hover:bg-accent-hover transition-colors"
            >{tr("Sign in")}</Link>
          )}
        </div>
      </header>

      {/* New Project Modal */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowNewModal(false)}>
          <div className="bg-white rounded-xl border border-border shadow-xl w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-foreground mb-4">{tr("New Project")}</h2>
            <input
              autoFocus
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
              placeholder={tr("Project title...")}
              className="w-full border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors bg-white"
            />
            {createError && <p role="alert" className="text-sm text-red-600 mt-2">{createError}</p>}
            <div className="flex gap-2 mt-4 justify-end">
              <button
                onClick={() => { setShowNewModal(false); setNewTitle(''); }}
                className="px-4 py-2 rounded-lg text-sm text-muted hover:text-foreground hover:bg-gray-50 transition-colors border border-border"
              >{tr("Cancel")}</button>
              <button
                onClick={handleCreate}
                disabled={creating || !newTitle.trim()}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-accent hover:bg-accent-hover disabled:opacity-40 transition-colors"
              >
                {creating ? tr("Creating...") : tr("Create")}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Clear Project Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
          onClick={() => { if (!clearing) { setShowClearModal(false); setClearConfirmText(''); setClearResult(null); } }}
        >
          <div
            className="bg-white rounded-xl border border-border shadow-xl w-full max-w-sm p-6"
            onClick={e => e.stopPropagation()}
          >
            {/* Warning header */}
            <div className="flex items-start gap-3 mb-4">
              <span className="text-2xl mt-0.5">⚠️</span>
              <div>
                <h2 className="text-base font-semibold text-gray-900">
                  {activeProjectId ? tr("Clear all items in \"{title}\"?", { title: activeProject?.title }) : tr("Clear all unassigned items?")}
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  {activeProjectId
                    ? <>{tr("This permanently deletes")}{" "}<strong>{tr("all cloud items")}</strong>{" "}{tr("in this project — characters, scenes, world, arc, ideas, references. The project itself will remain.")}</>
                    : <>{tr("This permanently deletes")}{" "}<strong>{tr("all items not assigned to a project")}</strong>{" "}{tr("— everything currently visible under \"All Projects\" that has no project tag.")}</>
                  }
                </p>
                <p className="text-sm text-red-500 font-medium mt-2">{tr("This cannot be undone.")}</p>
              </div>
            </div>

            {/* Type "clear" input */}
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-600 mb-1.5">{tr("Type the word")}{" "}<span className="font-mono bg-gray-100 px-1 rounded">{confirmWord}</span>{" "}{tr("to confirm")}</label>
              <input
                autoFocus
                value={clearConfirmText}
                onChange={e => setClearConfirmText(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && clearConfirmText.trim().toLowerCase() === confirmWord && handleClearProject()}
                placeholder={tr("clear")}
                disabled={clearing}
                className="w-full border border-border rounded-lg px-3 py-2 text-sm font-mono text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-red-400/30 focus:border-red-400 transition-colors bg-white disabled:opacity-50"
              />
            </div>

            {/* Result message */}
            {clearResult && (
              <p className={`text-sm mb-3 font-medium ${clearResult.startsWith('Deleted') ? 'text-green-600' : 'text-red-500'}`}>
                {clearResult}
              </p>
            )}

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => { setShowClearModal(false); setClearConfirmText(''); setClearResult(null); }}
                disabled={clearing}
                className="px-4 py-2 rounded-lg text-sm text-muted hover:text-foreground hover:bg-gray-50 transition-colors border border-border disabled:opacity-40"
              >{tr("Cancel")}</button>
              <button
                onClick={handleClearProject}
                disabled={clearing || clearConfirmText.trim().toLowerCase() !== confirmWord}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-500 hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {clearing ? tr("Clearing…") : tr("Clear all items")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
