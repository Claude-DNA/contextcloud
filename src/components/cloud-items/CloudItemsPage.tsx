'use client';

import { studioFetch, practiceKey } from '@/lib/learning/client';

import { tr } from '@/i18n/client';
import { useState, useEffect, useCallback, useRef } from 'react';
import ItemIllustration, { type ItemImage } from '@/components/ItemIllustration';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import CloudItemTransformationsModal from './CloudItemTransformationsModal';
import CloudItemFinalStateModal from './CloudItemFinalStateModal';
import AlternativeControls from './AlternativeControls';
import type { AlternativeChoice } from '@/lib/context-alternatives';
import { useProject } from '@/context/ProjectContext';

export type CloudType = 'characters' | 'references' | 'scenes' | 'world' | 'ideas' | 'arc';

export interface CloudTypeConfig {
  type: CloudType;
  label: string;
  emoji: string;
  colorHex: string;
  titlePlaceholder: string;
  contentPlaceholder: string;
  tagLabel: string;
  tagPlaceholder: string;
  fields?: {
    key: string;
    label: string;
    placeholder: string;
    options?: string[];
  }[];
}

export const CLOUD_CONFIGS: Record<CloudType, CloudTypeConfig> = {
  characters: {
    type: 'characters',
    label: 'Characters Cloud',
    emoji: '👤',
    colorHex: '#6366f1',
    titlePlaceholder: 'Character name…',
    contentPlaceholder: 'Describe this character — who they are, what drives them, how they change…',
    tagLabel: 'Traits',
    tagPlaceholder: 'determined, conflicted, loyal…',
    fields: [
      { key: 'role', label: 'Role', placeholder: 'Protagonist / Antagonist / Supporting…' },
      { key: 'arc', label: 'Arc Summary', placeholder: 'Starting state → ending state…' },
    ],
  },
  references: {
    type: 'references',
    label: 'References Cloud',
    emoji: '📚',
    colorHex: '#f97316',
    titlePlaceholder: 'Reference title…',
    contentPlaceholder: 'What it is, and the bridge to this work: a work the text names, or an association it sets off in readers (a film, series, myth, conspiracy, game, event)…',
    tagLabel: 'Tags',
    tagPlaceholder: 'parallel theme, contrast, influence…',
    fields: [
      {
        key: 'refType', label: 'Type', placeholder: 'Select type',
        options: ['book', 'film', 'series', 'game', 'music', 'art', 'article', 'myth', 'conspiracy theory', 'meme', 'historical event', 'idea', 'other'],
      },
      {
        key: 'origin', label: 'Where it comes from', placeholder: 'Select',
        options: ['text', 'association'],
      },
      {
        key: 'link', label: 'Connection', placeholder: 'Select',
        options: ['source', 'ancestor', 'echo', 'contrast', 'myth', 'history'],
      },
      { key: 'url', label: 'Link / Source', placeholder: 'https://…' },
    ],
  },
  scenes: {
    type: 'scenes',
    label: 'Stage Cloud',
    emoji: '🎭',
    colorHex: '#10b981',
    titlePlaceholder: 'Location name…',
    contentPlaceholder: 'Describe this place — atmosphere, sensory qualities, how it feels to inhabit it, what it reveals about the world…',
    tagLabel: 'Tags',
    tagPlaceholder: 'interior, vast, hostile, quiet…',
    fields: [
      {
        key: 'locationType', label: 'Type', placeholder: 'Select type',
        options: ['interior', 'exterior', 'space', 'virtual / VR', 'transitional', 'other'],
      },
      { key: 'scale', label: 'Scale / Size', placeholder: 'vast, intimate, claustrophobic…' },
    ],
  },
  world: {
    type: 'world',
    label: 'World Cloud',
    emoji: '🌍',
    colorHex: '#06b6d4',
    titlePlaceholder: 'Universe element name…',
    contentPlaceholder: 'Describe this aspect of the universe — its nature, scope, how it came to be, what it means for those who live inside it…',
    tagLabel: 'Tags',
    tagPlaceholder: 'ancient, civilisation-wide, irreversible…',
    fields: [
      { key: 'scope', label: 'Scope', placeholder: 'civilisation-wide / planetary / cosmic / personal…' },
      { key: 'origin', label: 'Origin / Age', placeholder: 'ancient / recent / unknown…' },
    ],
  },
  ideas: {
    type: 'ideas',
    label: 'Ideas Cloud',
    emoji: '💡',
    colorHex: '#eab308',
    titlePlaceholder: 'Theme or idea…',
    contentPlaceholder: 'Describe the tension inside this idea — why it matters, what it challenges…',
    tagLabel: 'Tags',
    tagPlaceholder: 'philosophical, provocative, central…',
    fields: [],
  },
  arc: {
    type: 'arc',
    label: 'Arc Cloud',
    emoji: '🎬',
    colorHex: '#ec4899',
    titlePlaceholder: 'Story beat…',
    contentPlaceholder: 'What happens at this turning point — the shift, the consequence, the surprise…',
    tagLabel: 'Tags',
    tagPlaceholder: 'inciting incident, climax, reversal…',
    fields: [],
  },
};

interface CloudItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  metadata: Record<string, string>;
  created_at: string;
}

/* ── Shared input / textarea classes ── */
const inputCls = 'w-full border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors bg-white';
const textareaCls = `${inputCls} resize-y`;

interface ItemFormProps {
  config: CloudTypeConfig;
  initial?: Partial<CloudItem>;
  onSave: (data: Omit<CloudItem, 'id' | 'created_at'> & AlternativeChoice) => Promise<void>;
  onActivated?: () => void | Promise<void>;
  onCancel: () => void;
  saving: boolean;
}

function ItemForm({ config, initial, onSave, onCancel, saving, onActivated }: ItemFormProps) {
  const [title, setTitle] = useState(initial?.title || '');
  const [content, setContent] = useState(initial?.content || '');
  const [tagsRaw, setTagsRaw] = useState((initial?.tags || []).join(', '));
  const [meta, setMeta] = useState<Record<string, string>>(initial?.metadata || {});
  const [generatingTags, setGeneratingTags] = useState(false);
  const [choice, setChoice] = useState<AlternativeChoice>({});
  const [versionBusy,setVersionBusy]=useState(false);
  const { activeProjectId: tagProjectId } = useProject();

  const handleGenerateTags = async () => {
    if (!title.trim() && !content.trim()) return;
    setGeneratingTags(true);
    try {
      const res = await studioFetch('/api/v1/cloud-items/generate-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloudType: config.type, title, content, project_id: tagProjectId || undefined }),
      });
      const data = await res.json();
      if (data.tags?.length) {
        const existing = tagsRaw.split(',').map((t: string) => t.trim()).filter(Boolean);
        const merged = [...new Set([...existing, ...data.tags])];
        setTagsRaw(merged.join(', '));
      }
    } catch { /* ignore */ }
    setGeneratingTags(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || versionBusy) return;
    await onSave({
      title: title.trim(),
      content,
      tags: tagsRaw.split(',').map(t => t.trim()).filter(Boolean),
      metadata: meta,
      ...(initial?.id ? choice : {}),
    });
  };

  return (
    <form data-learning-form="cloud" onSubmit={handleSubmit} className="space-y-3">
      <input
        data-learning-target="cloud-title"
        autoFocus
        value={title}
        onChange={e => setTitle(e.target.value)}
        placeholder={tr(config.titlePlaceholder)}
        className={inputCls}
      />
      <textarea
        data-learning-target="cloud-description"
        value={content}
        onChange={e => setContent(e.target.value)}
        placeholder={tr(config.contentPlaceholder)}
        rows={4}
        className={textareaCls}
      />
      <div className="flex gap-2 items-center">
        <input
          value={tagsRaw}
          onChange={e => setTagsRaw(e.target.value)}
          placeholder={`${tr(config.tagLabel)}: ${tr(config.tagPlaceholder)}`}
          className={inputCls}
        />
        <button
          type="button"
          onClick={handleGenerateTags}
          disabled={generatingTags || (!title.trim() && !content.trim())}
          className="shrink-0 px-3 py-2 rounded-lg text-sm font-medium border border-border text-muted hover:text-foreground hover:bg-gray-50 disabled:opacity-40 transition-colors whitespace-nowrap"
          title={tr("Generate tags from title + description")}
        >
          {generatingTags ? '…' : tr("✦ Generate")}
        </button>
      </div>
      {(config.fields || []).map(f => (
        <div key={f.key}>
          <label className="text-xs text-muted mb-1 block">{tr(f.label)}</label>
          {f.options ? (
            <select
              value={meta[f.key] || ''}
              onChange={e => setMeta(m => ({ ...m, [f.key]: e.target.value }))}
              className={inputCls}
            >
              <option value="">{tr("— select —")}</option>
              {f.options.map(o => <option key={o} value={o}>{tr(o)}</option>)}
            </select>
          ) : (
            <input
              value={meta[f.key] || ''}
              onChange={e => setMeta(m => ({ ...m, [f.key]: e.target.value }))}
              placeholder={tr(f.placeholder)}
              className={inputCls}
            />
          )}
        </div>
      ))}
      {initial?.id && onActivated && <AlternativeControls id={initial.id} choice={choice} onChoice={setChoice} onActivated={onActivated} disabled={saving || versionBusy} onWriteBusy={setVersionBusy} />}
      <div className="flex gap-2 pt-1">
        <button
          data-learning-target="cloud-save"
          type="submit"
          disabled={saving || versionBusy || !title.trim()}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-40 transition-colors"
          style={{ background: config.colorHex }}
        >
          {saving ? tr("Saving…") : tr("Save")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm text-muted hover:text-foreground hover:bg-gray-50 transition-colors border border-border"
        >{tr("Cancel")}</button>
      </div>
    </form>
  );
}

export default function CloudItemsPage({ cloudType }: { cloudType: CloudType }) {
  const config = CLOUD_CONFIGS[cloudType];
  const { activeProjectId, projectReady } = useProject();
  const latestFetch = useRef(0);
  const [items, setItems] = useState<CloudItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [transCounts, setTransCounts] = useState<Record<string, number>>({});
  const [transModalItem, setTransModalItem] = useState<CloudItem | null>(null);
  const [fsModalItem, setFsModalItem] = useState<CloudItem | null>(null);
  const [exportingRunway, setExportingRunway] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const withTransformations = cloudType === 'characters';

  const handleClearAll = async () => {
    if (!confirm(tr("Delete ALL {label} items? This cannot be undone.", { label: tr(config.label) }))) return;
    const params = new URLSearchParams({ type: cloudType });
    if (activeProjectId) params.set('project_id', activeProjectId);
    try {
      const res = await studioFetch(`/api/v1/cloud-items?${params}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || tr('Something went wrong.'));
      await fetchItems();
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : tr('Something went wrong.'));
    }
  };

  const fetchItems = useCallback(async () => {
    if (!projectReady) return;
    const call = ++latestFetch.current;
    setLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams({ type: cloudType });
      if (activeProjectId) params.set('project_id', activeProjectId);
      const res = await studioFetch(`/api/v1/cloud-items?${params}`);
      const data = await res.json();
      if (call !== latestFetch.current) return;
      if (!res.ok) {
        setFetchError(data.error || tr("Failed to load items ({status})", { status: res.status }));
        setLoading(false);
        return;
      }
      const fetched: CloudItem[] = data.items || [];
      if (call !== latestFetch.current) return; // a newer request (another project) is in flight
      setItems(fetched);

      // Fetch transformation counts for characters
      if (cloudType === 'characters' && fetched.length > 0) {
        const counts: Record<string, number> = {};
        await Promise.all(
          fetched.map(async (item) => {
            try {
              const tRes = await studioFetch(`/api/v1/cloud-items/${item.id}/transformations`);
              const tData = await tRes.json();
              counts[item.id] = (tData.transformations || []).length;
            } catch {
              counts[item.id] = 0;
            }
          })
        );
        if (call === latestFetch.current) setTransCounts(counts);
      }
    } catch (err) {
      if (call === latestFetch.current) setFetchError(err instanceof Error ? err.message : tr("Failed to load items — check connection"));
    }
    if (call === latestFetch.current) setLoading(false);
  }, [cloudType, activeProjectId, projectReady]);

  // Warm Neon on mount before fetching — reduces cold-start blank flashes
  useEffect(() => {
    studioFetch('/api/v1/ping').catch(() => { /* silent */ });
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  const [associating, setAssociating] = useState(false);
  const [assocMessage, setAssocMessage] = useState<string | null>(null);
  const suggestAssociations = async () => {
    if (!activeProjectId) return;
    setAssociating(true);
    setAssocMessage(null);
    try {
      const res = await studioFetch(`/api/v1/projects/${activeProjectId}/associations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || d.error || tr('Could not suggest associations'));
      setAssocMessage(d.saved ? tr("Added {saved} associations. Delete any that don't ring true.", { saved: d.saved }) : tr("No new associations found."));
      await fetchItems();
    } catch (e) {
      setAssocMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setAssociating(false);
    }
  };

  const handleCreate = async (data: Omit<CloudItem, 'id' | 'created_at'>) => {
    setSaving(true);
    try {
      const res = await studioFetch('/api/v1/cloud-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloud_type: cloudType, ...data, project_id: activeProjectId || undefined }),
      });
      const json = await res.json();
      if (res.ok) { setItems(prev => [...prev, json.item]); setAdding(false); setFetchError(null); }
      else setFetchError(json.error || tr('Something went wrong.'));
    } catch (err) { setFetchError(err instanceof Error ? err.message : tr('Something went wrong.')); }
    setSaving(false);
  };

  const handleUpdate = async (id: string, data: Omit<CloudItem, 'id' | 'created_at'> & AlternativeChoice) => {
    setSaving(true);
    try {
      const res = await studioFetch(`/api/v1/cloud-items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (res.ok) { setItems(prev => prev.map(it => it.id === id ? json.item : it)); setEditingId(null); setFetchError(null); }
      else setFetchError(json.error || tr('Something went wrong.'));
    } catch (err) { setFetchError(err instanceof Error ? err.message : tr('Something went wrong.')); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm(tr("Delete this item?"))) return;
    try {
      const res = await studioFetch(`/api/v1/cloud-items/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || tr('Something went wrong.'));
      setItems(prev => prev.filter(it => it.id !== id));
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : tr('Something went wrong.'));
    }
  };

  const handleUpload = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
      for (const line of lines) {
        await studioFetch('/api/v1/cloud-items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cloud_type: cloudType, title: line, content: '', tags: [], metadata: {} }),
        });
      }
      await fetchItems();
    };
    input.click();
  }, [cloudType, fetchItems]);

  const handleExportRunway = async () => {
    setExportingRunway(true);
    setExportError(null);
    try {
      // Read stored project title from chat session if available
      let projectTitle: string | undefined;
      try { projectTitle = localStorage.getItem(practiceKey('cc_chat_title')) || undefined; } catch { /* ignore */ }
      const res = await studioFetch('/api/v1/export/runway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_title: projectTitle, project_id: activeProjectId || undefined }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || data.error || 'Export failed');
      }
      const manifest = await res.json();
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(manifest.project || 'untitled').replace(/[^a-zA-Z0-9_-]/g, '_')}-runway-manifest.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : tr("Export failed"));
    }
    setExportingRunway(false);
  };

  const filtered = search.trim()
    ? items.filter(it =>
        it.title.toLowerCase().includes(search.toLowerCase()) ||
        it.content.toLowerCase().includes(search.toLowerCase()) ||
        it.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
      )
    : items;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-60 flex flex-col">
        <Header />
        <div className="flex-1 p-8 w-full">
          <div className="max-w-3xl mx-auto">

            {/* Title bar */}
            <div className="flex flex-wrap gap-3 items-center justify-between mb-6">
              <h1 className="text-xl font-semibold text-foreground">
                {config.emoji} {tr(config.label)}
              </h1>
              <div className="flex flex-wrap gap-2">
                {cloudType === 'references' && activeProjectId && (
                  <button
                    onClick={suggestAssociations}
                    disabled={associating}
                    title={tr("References the work sets off in readers' minds: films, series, myths, conspiracy lore, games, history")}
                    className="px-3 py-2 rounded-lg text-xs font-medium border border-border text-foreground hover:bg-gray-50 disabled:opacity-50 transition-colors"
                  >
                    {associating ? tr("Thinking…") : tr("Suggest associations")}
                  </button>
                )}
                {items.length > 0 && (
                  <button
                    onClick={handleExportRunway}
                    disabled={exportingRunway}
                    className="px-3 py-2 rounded-lg text-xs font-medium border border-border text-muted hover:text-foreground hover:bg-gray-50 disabled:opacity-50 transition-colors"
                  >
                    {exportingRunway ? tr("Generating…") : tr("🎬 Export for Runway")}
                  </button>
                )}
                {items.length > 0 && (
                  <button
                    onClick={handleClearAll}
                    className="px-4 py-2 rounded-lg text-sm font-medium border border-red-200 text-red-500 hover:bg-red-50 transition-colors"
                  >{tr("Clear All")}</button>
                )}
                <button
                  onClick={handleUpload}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-border text-foreground hover:bg-gray-50 transition-colors"
                >{tr("Upload")}</button>
                <button
                  data-learning-target="cloud-add" onClick={() => { setAdding(true); setEditingId(null); }}
                  disabled={adding}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                  style={{ background: config.colorHex }}
                >{tr("+ Add {thing}", { thing: tr(config.label.replace(' Cloud', '')) })}
                </button>
              </div>
            </div>

            {assocMessage && <p role="status" className="mb-4 text-sm text-muted">{assocMessage}</p>}

            {/* Search */}
            <div className="mb-4">
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={tr("Search…")}
                className={inputCls}
              />
            </div>

            {fetchError && (
              <div className="mb-4 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-sm flex items-center justify-between gap-3">
                <span>⚠️ {tr(fetchError)}</span>
                <button
                  onClick={() => fetchItems()}
                  className="shrink-0 text-xs underline hover:no-underline"
                >{tr("Retry")}</button>
              </div>
            )}

            {exportError && (
              <div className="mb-4 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                {exportError}
              </div>
            )}

            {/* Add form */}
            {adding && (
              <div className="mb-4 rounded-xl border border-border bg-card-bg p-4">
                <p className="text-xs text-muted uppercase tracking-wider mb-3">{tr("New Item")}</p>
                <ItemForm
                  config={config}
                  onSave={handleCreate}
                  onCancel={() => setAdding(false)}
                  saving={saving}
                />
              </div>
            )}

            {/* List */}
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-16 rounded-xl bg-card-bg border border-border animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 && !adding ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">{config.emoji}</div>
                <p className="text-muted text-sm mb-4">
                  {search ? tr("No items match your search.") : tr("No {label} yet.", { label: tr(config.label).toLowerCase() })}
                </p>
                {!search && (
                  <button
                    data-learning-target="cloud-add" onClick={() => setAdding(true)}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity"
                    style={{ background: config.colorHex }}
                  >{tr("+ Add {thing}", { thing: tr(config.label.replace(' Cloud', '')) })}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map(item => (
                  <div
                    key={item.id}
                    data-learning-card={item.id}
                    className="rounded-xl border border-border bg-card-bg overflow-hidden group"
                    style={{ borderLeftColor: config.colorHex, borderLeftWidth: 3 }}
                  >
                    {editingId === item.id ? (
                      <div className="p-4">
                        <ItemForm
                          config={config}
                          initial={item}
                          onSave={data => handleUpdate(item.id, data)}
                          onActivated={async () => { setEditingId(null); await fetchItems(); }}
                          onCancel={() => setEditingId(null)}
                          saving={saving}
                        />
                      </div>
                    ) : (
                      <div className="p-4">
                        {config.type !== 'references' && (
                          <div className="mb-3 max-w-xs">
                            <ItemIllustration
                              itemId={item.id}
                              title={item.title}
                              image={(item.metadata as Record<string, unknown> | null)?.image as ItemImage | undefined}
                              onChange={(img) => setItems((prev) => prev.map((it) => it.id === item.id
                                ? { ...it, metadata: (() => { const m = { ...(it.metadata || {}) } as Record<string, unknown>; if (img) m.image = img; else delete m.image; return m as typeof it.metadata; })() }
                                : it))}
                            />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-foreground">
                              {item.title}
                              {item.metadata?.importance === 'major' && (
                                <span className="ml-2 align-middle rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted">{tr("Major")}</span>
                              )}
                              {item.metadata?.whole_work && (
                                <span className="ml-2 align-middle rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted" title={tr("Added from the work as a whole, so it has no single quote")}>{tr("Whole work")}</span>
                              )}
                            </h3>
                            {(config.fields || []).map(f => item.metadata?.[f.key] && (
                              <div key={f.key} className="mt-0.5">
                                <span className="text-xs text-muted">{tr(f.label)}: </span>
                                {f.key === 'url' ? (
                                  <a href={item.metadata[f.key]} target="_blank" rel="noopener noreferrer"
                                    className="text-xs text-accent hover:underline">{item.metadata[f.key]}</a>
                                ) : (
                                  <span className="text-xs font-medium" style={{ color: config.colorHex }}>{f.options?tr(item.metadata[f.key]):item.metadata[f.key]}</span>
                                )}
                              </div>
                            ))}
                            {item.content && (
                              <p className="mt-1.5 text-sm text-muted leading-relaxed line-clamp-3">{item.content}</p>
                            )}
                            {item.tags?.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {item.tags.map(tag => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded text-[11px] font-medium"
                                    style={{ background: `${config.colorHex}18`, color: config.colorHex }}
                                  >{tag}</span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {/* Transformation + Final State badges (characters only) */}
                            {withTransformations && (
                              <>
                                <button
                                  onClick={(e) => { e.stopPropagation(); setTransModalItem(item); }}
                                  className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                                  title={tr("Transformations")}
                                >
                                  T:{transCounts[item.id] ?? 0}
                                </button>
                                <button
                                  onClick={(e) => { e.stopPropagation(); setFsModalItem(item); }}
                                  className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                                  title={tr("Final State")}
                                >{tr("FS")}</button>
                              </>
                            )}
                            <div data-learning-actions className="flex gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                              <button
                                data-learning-target="cloud-edit" onClick={() => { setEditingId(item.id); setAdding(false); }}
                                className="px-2 py-1 text-xs text-muted hover:text-foreground hover:bg-gray-100 rounded transition-colors"
                              >{tr("Edit")}</button>
                              <button
                                onClick={() => handleDelete(item.id)}
                                className="px-2 py-1 text-xs text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              >{tr("Delete")}</button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>
      </main>

      {/* Modals — characters cloud */}
      {transModalItem && (
        <CloudItemTransformationsModal
          item={transModalItem}
          colorHex={config.colorHex}
          onClose={() => { setTransModalItem(null); fetchItems(); }}
        />
      )}
      {fsModalItem && (
        <CloudItemFinalStateModal
          item={fsModalItem}
          colorHex={config.colorHex}
          onClose={() => setFsModalItem(null)}
        />
      )}
    </div>
  );
}
