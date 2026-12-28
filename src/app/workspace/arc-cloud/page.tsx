'use client';

import { studioFetch, practiceKey } from '@/lib/learning/client';

import { tr } from '@/i18n/client';
import React, { Fragment, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { practiceHref } from '@/lib/learning/client';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import PublishCloud from '@/components/PublishCloud';
import CloudFileButtons from '@/components/CloudFileButtons';
import ProjectIllustrations from '@/components/ProjectIllustrations';
import ItemIllustration, { type ItemImage } from '@/components/ItemIllustration';
import { useProject } from '@/context/ProjectContext';
import AlternativeControls from '@/components/cloud-items/AlternativeControls';
import type { AlternativeChoice } from '@/lib/context-alternatives';

interface CloudItem {
  id: string;
  cloud_type: string;
  title: string;
  content: string;
}

interface ArcScene {
  id: string;
  title: string;
  content: string;
  sort_order: number;
  attached_count: number;
  act?: string | null;
  when_told?: string | null;
  image?: ItemImage | null;
}

interface AttachedItem {
  id: string;
  title: string;
  content: string;
  cloud_type: string;
  tags: string[];
  metadata: Record<string, string>;
}

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  characters: { label: 'Characters', color: '#6366f1' },
  references: { label: 'References', color: '#f97316' },
  scenes:     { label: 'Stage',      color: '#10b981' },
  world:      { label: 'World',      color: '#06b6d4' },
  ideas:      { label: 'Ideas',      color: '#eab308' },
};

const inputCls = 'w-full border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors bg-white';

export default function ArcCloudPage() {
  const router = useRouter();
  const { activeProjectId, projectReady } = useProject();
  const [scenes, setScenes] = useState<ArcScene[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [attachedItems, setAttachedItems] = useState<Record<string, AttachedItem[]>>({});
  const [attachedLoading, setAttachedLoading] = useState<string | null>(null);

  // Legacy migration
  const [hasLegacyData, setHasLegacyData] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const LEGACY_DISMISSED_KEY = 'arc_legacy_banner_dismissed';

  // Attach items modal state
  const [attachModalSceneId, setAttachModalSceneId] = useState<string | null>(null);
  const [attachAllItems, setAttachAllItems] = useState<Record<string, CloudItem[]>>({});
  const [attachChecked, setAttachChecked] = useState<Set<string>>(new Set());
  const [attachGroupCollapsed, setAttachGroupCollapsed] = useState<Set<string>>(new Set());
  const [attachLoadingModal, setAttachLoadingModal] = useState(false);
  const [attachSaving, setAttachSaving] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }, []);

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [choice, setChoice] = useState<AlternativeChoice>({});

  const latestScenes = useRef(0);
  const fetchScenes = useCallback(async () => {
    if (!projectReady) return;
    const call = ++latestScenes.current;
    setLoading(true);
    try {
      // Each project is its own story: show its beats, or the beats in no project.
      const res = await studioFetch(`/api/v1/arc-scenes?project_id=${activeProjectId ?? 'unassigned'}`);
      const data = await res.json();
      if (call !== latestScenes.current) return; // a newer request (another project) is in flight
      if (!res.ok) throw new Error(data.error || 'Could not load scenes');
      setScenes(data.scenes || []);
    } catch (err) {
      if (call === latestScenes.current) {
        showToast(err instanceof Error ? err.message : tr('Failed to load items'));
      }
    }
    if (call === latestScenes.current) setLoading(false);
  }, [activeProjectId, projectReady, showToast]);

  useEffect(() => {
    studioFetch('/api/v1/ping').catch(() => {});
  }, []);

  useEffect(() => { fetchScenes(); }, [fetchScenes]);

  // Check for legacy arc data that needs migration (skip if user already dismissed)
  useEffect(() => {
    try {
      if (localStorage.getItem(practiceKey(LEGACY_DISMISSED_KEY))) return; // dismissed — never show again
    } catch { /* ignore */ }
    studioFetch('/api/v1/arc-scenes/migrate-legacy')
      .then(r => r.json())
      .then(d => setHasLegacyData(d.hasLegacy || false))
      .catch(() => {});
  }, [LEGACY_DISMISSED_KEY]);

  const handleMigrateLegacy = async () => {
    setMigrating(true);
    try {
      const res = await studioFetch('/api/v1/arc-scenes/migrate-legacy', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || tr("Migration failed — try again"));
      showToast(data.message || tr("Migration complete"));
      try { localStorage.setItem(practiceKey(LEGACY_DISMISSED_KEY), '1'); } catch { /* ignore */ }
      setHasLegacyData(false);
      await fetchScenes();
    } catch {
      showToast(tr("Migration failed — try again"));
    }
    setMigrating(false);
  };

  const handleDismissLegacy = () => {
    try { localStorage.setItem(practiceKey(LEGACY_DISMISSED_KEY), '1'); } catch { /* ignore */ }
    setHasLegacyData(false);
  };

  const fetchAttached = useCallback(async (arcItemId: string) => {
    setAttachedLoading(arcItemId);
    try {
      const res = await studioFetch(`/api/v1/arc-scenes/${arcItemId}/items`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load attachments');
      setAttachedItems(prev => ({ ...prev, [arcItemId]: data.items || [] }));
    } catch (err) {
      console.error('Failed to fetch attached items:', err);
    }
    setAttachedLoading(null);
  }, []);

  // Open "Attach items" modal for a scene
  const openAttachModal = useCallback(async (sceneId: string) => {
    setAttachModalSceneId(sceneId);
    setAttachAllItems({});
    setAttachChecked(new Set());
    setAttachGroupCollapsed(new Set());
    setAttachLoadingModal(true);
    try {
      const params = new URLSearchParams({ project_id: activeProjectId ?? 'unassigned' });
      // to-nodes returns all types in one call: {nodes: [{id, cloud_type, title, content, ...}]}
      const [res, attachedRes] = await Promise.all([
        studioFetch(`/api/v1/cloud-items/to-nodes?${params}`),
        studioFetch(`/api/v1/arc-scenes/${sceneId}/items`),
      ]);
      if (!res.ok || !attachedRes.ok) throw new Error('Could not load items');
      const data = await res.json();
      const items: CloudItem[] = (data.nodes || [])
        .filter((i: CloudItem) => i.cloud_type !== 'arc')
        .map((i: CloudItem & { item_id?: string }) => ({ ...i, id: i.item_id || i.id.replace(/^cloud_/, '') }));
      const groups: Record<string, CloudItem[]> = {};
      for (const item of items) {
        if (!groups[item.cloud_type]) groups[item.cloud_type] = [];
        groups[item.cloud_type].push(item);
      }
      setAttachAllItems(groups);
      // Pre-check items already attached to this scene
      const attachedData = await attachedRes.json();
      const alreadyAttached: AttachedItem[] = attachedData.items || [];
      setAttachedItems(prev => ({ ...prev, [sceneId]: alreadyAttached }));
      setAttachChecked(new Set(alreadyAttached.map(i => i.id)));
    } catch {
      showToast(tr("Failed to load items"));
      setAttachModalSceneId(null);
    }
    setAttachLoadingModal(false);
  }, [activeProjectId, showToast]);

  // Confirm attach: compare new selection vs already attached, add/remove as needed
  const handleAttachConfirm = useCallback(async () => {
    if (!attachModalSceneId) return;
    setAttachSaving(true);
    try {
      const alreadyAttached = new Set((attachedItems[attachModalSceneId] || []).map(i => i.id));
      const toAttach = [...attachChecked].filter(id => !alreadyAttached.has(id));
      const toDetach = [...alreadyAttached].filter(id => !attachChecked.has(id));

      const responses = await Promise.all([
        ...toAttach.map(id =>
          studioFetch('/api/v1/arc-scenes/attach', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cloud_item_id: id, arc_item_id: attachModalSceneId }),
          })
        ),
        ...toDetach.map(id =>
          studioFetch('/api/v1/arc-scenes/attach', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cloud_item_id: id, arc_item_id: attachModalSceneId }),
          })
        ),
      ]);

      // Reconcile even when one operation failed; never report a failed HTTP action as saved.
      await fetchAttached(attachModalSceneId);
      await fetchScenes();
      if (responses.some(r => !r.ok)) throw new Error('Could not save every attachment');
      setAttachModalSceneId(null);
      showToast(tr("{length} attached, {length2} detached", { length: toAttach.length, length2: toDetach.length }));
    } catch {
      showToast(tr("Failed to save changes"));
      await fetchAttached(attachModalSceneId);
      await fetchScenes();
      setAttachModalSceneId(null);
    }
    setAttachSaving(false);
  }, [attachModalSceneId, attachChecked, attachedItems, fetchAttached, fetchScenes, showToast]);

  const handleExpand = (sceneId: string) => {
    if (expandedId === sceneId) {
      setExpandedId(null);
    } else {
      setExpandedId(sceneId);
      if (!attachedItems[sceneId]) {
        fetchAttached(sceneId);
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSaving(true);
    try {
      const res = await studioFetch('/api/v1/cloud-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloud_type: 'arc', title: formTitle.trim(), content: formContent, tags: [], metadata: {}, project_id: activeProjectId || undefined }),
      });
      if (res.ok) {
        setAdding(false);
        setFormTitle('');
        setFormContent('');
        await fetchScenes();
      } else showToast((await res.json().catch(() => ({}))).error || tr('Failed to save changes'));
    } catch { showToast(tr('Failed to save changes')); }
    setSaving(false);
  };

  const handleUpdate = async (id: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSaving(true);
    try {
      const res = await studioFetch(`/api/v1/cloud-items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: formTitle.trim(), content: formContent, ...choice }),
      });
      if (res.ok) {
        setEditingId(null);
        setFormTitle('');
        setFormContent('');
        await fetchScenes();
      } else showToast((await res.json().catch(() => ({}))).error || tr('Failed to save changes'));
    } catch { showToast(tr('Failed to save changes')); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm(tr("Delete this scene and detach all items? This cannot be undone."))) return;
    try {
      const res = await studioFetch(`/api/v1/cloud-items/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || tr('Something went wrong.'));
      if (expandedId === id) setExpandedId(null);
      await fetchScenes();
    } catch (err) {
      showToast(err instanceof Error ? err.message : tr('Something went wrong.'));
    }
  };

  const startEdit = (scene: ArcScene) => {
    setChoice({});
    setEditingId(scene.id);
    setAdding(false);
    setFormTitle(scene.title);
    setFormContent(scene.content);
  };

  const cancelForm = () => {
    setAdding(false);
    setEditingId(null);
    setFormTitle('');
    setFormContent('');
  };

  // Group attached items by cloud_type
  const groupItems = (items: AttachedItem[]) => {
    const grouped: Record<string, AttachedItem[]> = {};
    for (const item of items) {
      if (!grouped[item.cloud_type]) grouped[item.cloud_type] = [];
      grouped[item.cloud_type].push(item);
    }
    return grouped;
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-60 flex flex-col">
        <Header />
        <div className="flex-1 p-8 w-full">
          <div className="max-w-3xl mx-auto">

            {/* Title bar */}
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h1 className="text-xl font-semibold text-foreground">{tr("Story Structure")}</h1>
                <p className="text-sm text-muted mt-0.5">{tr("Build your arc. Each scene is a turning point.")}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 [&_button]:whitespace-nowrap">
              <ProjectIllustrations onDone={fetchScenes} />
              <CloudFileButtons />
              <PublishCloud />
              <button
                data-learning-target="arc-add" onClick={() => { setAdding(true); setEditingId(null); setFormTitle(''); setFormContent(''); }}
                disabled={adding}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                style={{ background: '#ec4899' }}
              >{tr("+ Add Scene")}</button>
              </div>
            </div>

            {/* Legacy migration banner */}
            {hasLegacyData && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-3">
                <span className="text-amber-600 text-lg">📦</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-amber-800">{tr("You have story structure from the old Arc Cloud")}</p>
                  <p className="text-xs text-amber-600 mt-0.5">{tr("Import your existing arcs & chapters into the new format with one click.")}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleDismissLegacy}
                    className="px-3 py-2 rounded-lg text-xs text-amber-700 hover:bg-amber-100 transition-colors"
                  >{tr("Dismiss")}</button>
                  <button
                    onClick={handleMigrateLegacy}
                    disabled={migrating}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 transition-opacity hover:opacity-90"
                    style={{ background: '#f59e0b' }}
                  >
                    {migrating ? tr("Importing…") : tr("Import now")}
                  </button>
                </div>
              </div>
            )}

            {/* Add form */}
            {adding && (
              <div className="mb-4 rounded-xl border border-border bg-card-bg p-4">
                <p className="text-xs text-muted uppercase tracking-wider mb-3">{tr("New Scene")}</p>
                <form data-learning-form="arc" onSubmit={handleCreate} className="space-y-3">
                  <input
                    autoFocus
                    value={formTitle}
                    onChange={e => setFormTitle(e.target.value)}
                    placeholder={tr("Story beat…")}
                    className={inputCls}
                  />
                  <textarea
                    value={formContent}
                    onChange={e => setFormContent(e.target.value)}
                    placeholder={tr("What happens at this turning point — the shift, the consequence, the surprise…")}
                    rows={3}
                    className={`${inputCls} resize-y`}
                  />
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={saving || !formTitle.trim()}
                      className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-40 transition-colors"
                      style={{ background: '#ec4899' }}
                    >
                      {saving ? tr("Saving…") : tr("Save")}
                    </button>
                    <button type="button" onClick={cancelForm} className="px-4 py-2 rounded-lg text-sm text-muted hover:text-foreground hover:bg-gray-50 transition-colors border border-border">{tr("Cancel")}</button>
                  </div>
                </form>
              </div>
            )}

            {/* Scene list */}
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-20 rounded-xl bg-card-bg border border-border animate-pulse" />
                ))}
              </div>
            ) : scenes.length === 0 && !adding ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">🎬</div>
                <p className="text-muted text-sm mb-4">{tr("No arc scenes yet. Add your first scene to start building the scaffold.")}</p>
                <button
                  onClick={() => { setAdding(true); setFormTitle(''); setFormContent(''); }}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity"
                  style={{ background: '#ec4899' }}
                >{tr("+ Add Scene")}</button>
              </div>
            ) : (
              <div className="space-y-3">
                {scenes.map((scene, i) => (
                  <Fragment key={scene.id}>
                  {scene.act && scene.act !== scenes[i - 1]?.act && (
                    <h2 className={`text-sm font-semibold text-foreground ${i > 0 ? 'pt-4' : ''}`}>{scene.act}</h2>
                  )}
                  <div
                    className="rounded-xl border border-border bg-card-bg overflow-hidden group"
                    style={{ borderLeftColor: '#ec4899', borderLeftWidth: 3 }}
                  >
                    {editingId === scene.id ? (
                      <div className="p-4">
                        <form onSubmit={(e) => handleUpdate(scene.id, e)} className="space-y-3">
                          <input
                            autoFocus
                            value={formTitle}
                            onChange={e => setFormTitle(e.target.value)}
                            placeholder={tr("Story beat…")}
                            className={inputCls}
                          />
                          <textarea
                            value={formContent}
                            onChange={e => setFormContent(e.target.value)}
                            placeholder={tr("What happens at this turning point…")}
                            rows={3}
                            className={`${inputCls} resize-y`}
                          />
                          <AlternativeControls id={scene.id} choice={choice} onChoice={setChoice} onActivated={async()=>{ cancelForm(); await fetchScenes(); }} disabled={saving} onWriteBusy={setSaving} />
                          <div className="flex gap-2 pt-1">
                            <button
                              type="submit"
                              disabled={saving || !formTitle.trim()}
                              className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-40 transition-colors"
                              style={{ background: '#ec4899' }}
                            >
                              {saving ? tr("Saving…") : tr("Save")}
                            </button>
                            <button type="button" onClick={cancelForm} className="px-4 py-2 rounded-lg text-sm text-muted hover:text-foreground hover:bg-gray-50 transition-colors border border-border">{tr("Cancel")}</button>
                          </div>
                        </form>
                      </div>
                    ) : (
                      <div>
                        {/* Scene header — clickable to expand */}
                        <div
                          data-learning-scene={scene.id} onClick={() => handleExpand(scene.id)}
                          onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); handleExpand(scene.id); } }}
                          role="button"
                          tabIndex={0}
                          aria-expanded={expandedId === scene.id}
                          className="w-full text-left p-4 hover:bg-gray-50/50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <h3 className="font-semibold text-foreground">{scene.title}</h3>
                                {(scene.when_told === 'flashback' || scene.when_told === 'flash_forward') && (
                                  <span className="text-xs text-muted">{scene.when_told === 'flashback' ? tr("Flashback") : tr("Flash-forward")}</span>
                                )}
                                {scene.attached_count > 0 && (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                                    style={{ background: '#ec489918', color: '#ec4899' }}
                                  >
                                    {scene.attached_count}{" "}{tr("attached")}</span>
                                )}
                              </div>
                              {scene.content && (
                                <p className="mt-1 text-sm text-muted leading-relaxed line-clamp-2">{scene.content}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <div data-learning-actions className="flex gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                                <button
                                  onClick={() => startEdit(scene)}
                                  className="px-2 py-1 text-xs text-muted hover:text-foreground hover:bg-gray-100 rounded transition-colors"
                                >{tr("Edit")}</button>
                                <button
                                  onClick={() => handleDelete(scene.id)}
                                  className="px-2 py-1 text-xs text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                >{tr("Delete")}</button>
                              </div>
                              <svg
                                className={`w-4 h-4 text-muted transition-transform ${expandedId === scene.id ? 'rotate-180' : ''}`}
                                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                              </svg>
                            </div>
                          </div>
                        </div>

                        {/* Expanded: attached items grouped by type */}
                        {expandedId === scene.id && (
                          <div className="border-t border-border px-4 py-3 bg-gray-50/30">
                            <div className="mb-3 max-w-md">
                              <ItemIllustration
                                itemId={scene.id}
                                title={scene.title}
                                image={scene.image}
                                compact
                                onChange={(img) => setScenes((prev) => prev.map((s) => (s.id === scene.id ? { ...s, image: img } : s)))}
                              />
                            </div>
                            {attachedLoading === scene.id ? (
                              <p className="text-xs text-muted py-2">{tr("Loading attached items...")}</p>
                            ) : !attachedItems[scene.id] || attachedItems[scene.id].length === 0 ? (
                              <div className="text-center py-4">
                                <p className="text-xs text-muted mb-2">{tr("No items attached to this scene yet.")}</p>
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    onClick={() => openAttachModal(scene.id)}
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-pink-300 text-pink-600 hover:bg-pink-50 transition-colors"
                                  >{tr("+ Attach items")}</button>
                                  <button
                                    onClick={() => router.push(practiceHref(`/workspace/visual?scene=${scene.id}&sceneName=${encodeURIComponent(scene.title)}`))}
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-white hover:opacity-90 transition-opacity"
                                    style={{ background: '#ec4899' }}
                                  >{tr("Open in Editor")}</button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                {Object.entries(groupItems(attachedItems[scene.id])).map(([type, items]) => {
                                  const typeInfo = TYPE_LABELS[type] || { label: type, color: '#6b7280' };
                                  return (
                                    <div key={type}>
                                      <p className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: typeInfo.color }}>
                                        {tr(typeInfo.label)} ({items.length})
                                      </p>
                                      <div className="space-y-1">
                                        {items.map(item => (
                                          <div
                                            key={item.id}
                                            className="px-3 py-2 rounded-lg bg-card-bg border border-border text-sm"
                                            style={{ borderLeftColor: typeInfo.color, borderLeftWidth: 2 }}
                                          >
                                            <span className="font-medium text-foreground">{item.title}</span>
                                            {item.content && (
                                              <p className="text-xs text-muted mt-0.5 line-clamp-1">{item.content}</p>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                                <div className="pt-1 flex items-center gap-2">
                                  <button
                                    onClick={() => openAttachModal(scene.id)}
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-pink-300 text-pink-600 hover:bg-pink-50 transition-colors"
                                  >{tr("✏️ Edit attached")}</button>
                                  <button
                                    onClick={() => router.push(practiceHref(`/workspace/visual?scene=${scene.id}&sceneName=${encodeURIComponent(scene.title)}`))}
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-white hover:opacity-90 transition-opacity"
                                    style={{ background: '#ec4899' }}
                                  >{tr("Open in Editor")}</button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  </Fragment>
                ))}
              </div>
            )}

          </div>
        </div>
      </main>

      {/* ── Attach Items Modal ────────────────────────────────────────────────── */}
      {attachModalSceneId && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAttachModalSceneId(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-gray-100">
              <div>
                <h2 className="text-base font-semibold text-gray-800">{tr("Attach Items to Scene")}</h2>
                <p className="text-xs text-gray-400 mt-0.5">{tr("Select items from your Clouds to connect to this scene.")}</p>
              </div>
              <button
                onClick={() => setAttachModalSceneId(null)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                ×
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 min-h-0">
              {attachLoadingModal ? (
                <div className="flex items-center justify-center py-10 text-gray-400 gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>{tr("Loading items...")}</div>
              ) : Object.keys(attachAllItems).length === 0 ? (
                <div className="text-center py-10 text-gray-400 text-sm">{tr("No cloud items found. Add some items to your Clouds first.")}</div>
              ) : (
                <div className="space-y-2">
                  {/* Select all / clear */}
                  <div className="flex items-center justify-between mb-1 pb-2 border-b border-gray-100">
                    <span className="text-xs text-gray-500">{attachChecked.size}{" "}{tr("selected")}</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setAttachChecked(new Set(Object.values(attachAllItems).flat().map(i => i.id)))}
                        className="text-xs text-indigo-600 hover:underline"
                      >{tr("Select all")}</button>
                      <button
                        onClick={() => setAttachChecked(new Set())}
                        className="text-xs text-gray-400 hover:underline"
                      >{tr("Clear")}</button>
                    </div>
                  </div>

                  {Object.entries(attachAllItems).map(([cloudType, items]) => {
                    const TYPE_INFO: Record<string, { label: string; emoji: string }> = {
                      characters: { label: tr("Characters"), emoji: '👤' },
                      scenes:     { label: tr("Stage"),      emoji: '🎬' },
                      world:      { label: tr("World"),      emoji: '🌍' },
                      ideas:      { label: tr("Ideas"),      emoji: '💡' },
                      references: { label: tr("References"), emoji: '📑' },
                    };
                    const info = TYPE_INFO[cloudType] || { label: cloudType, emoji: '☁️' };
                    const isCollapsed = attachGroupCollapsed.has(cloudType);
                    const groupCheckedCount = items.filter(i => attachChecked.has(i.id)).length;
                    const allChecked = groupCheckedCount === items.length;

                    return (
                      <div key={cloudType} className="border border-gray-200 rounded-lg overflow-hidden">
                        <div
                          className="flex items-center gap-2 px-3 py-2 bg-gray-50 cursor-pointer select-none hover:bg-gray-100 transition-colors"
                          onClick={() => setAttachGroupCollapsed(prev => {
                            const next = new Set(prev);
                            isCollapsed ? next.delete(cloudType) : next.add(cloudType);
                            return next;
                          })}
                        >
                          <span className="text-xs text-gray-400">{isCollapsed ? '▶' : '▼'}</span>
                          <input
                            type="checkbox"
                            checked={allChecked}
                            onChange={e => {
                              e.stopPropagation();
                              setAttachChecked(prev => {
                                const next = new Set(prev);
                                items.forEach(i => allChecked ? next.delete(i.id) : next.add(i.id));
                                return next;
                              });
                            }}
                            className="rounded border-gray-300"
                          />
                          <span>{info.emoji}</span>
                          <span className="text-sm font-medium text-gray-700">{tr(info.label)}</span>
                          <span className="text-xs text-gray-400 ml-auto">{groupCheckedCount}/{items.length}</span>
                        </div>
                        {!isCollapsed && (
                          <div className="px-3 py-1 space-y-0.5 max-h-40 overflow-y-auto">
                            {items.map(item => (
                              <label key={item.id} className="flex items-center gap-2 py-1 px-1 rounded hover:bg-gray-50 cursor-pointer text-sm">
                                <input
                                  type="checkbox"
                                  checked={attachChecked.has(item.id)}
                                  onChange={() => setAttachChecked(prev => {
                                    const next = new Set(prev);
                                    next.has(item.id) ? next.delete(item.id) : next.add(item.id);
                                    return next;
                                  })}
                                  className="rounded border-gray-300"
                                />
                                <span className="text-gray-700 truncate">{item.title || '(untitled)'}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-4 border-t border-gray-100">
              <button
                onClick={() => setAttachModalSceneId(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
              >{tr("Cancel")}</button>
              <button
                onClick={handleAttachConfirm}
                disabled={attachSaving}
                className="px-5 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                style={{ background: '#ec4899' }}
              >
                {attachSaving ? tr("Saving...") : tr("Save ({size} items)", { size: attachChecked.size })}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 px-4 py-2 bg-gray-900 text-white text-sm rounded-lg shadow-lg z-50 transition-opacity">
          {tr(toast)}
        </div>
      )}
    </div>
  );
}
