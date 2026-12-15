'use client';

import { tr, pageLocale } from '@/i18n/client';
import { useState, useEffect, useCallback } from 'react';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import AiSettings from '@/components/settings/AiSettings';
import ImageSettings from '@/components/settings/ImageSettings';

interface ApiKey {
  id: string;
  label: string;
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
  is_active: boolean;
}

export default function SettingsPage() {
  // ── API keys ────────────────────────────────────────────────────────────────
  const [apiKeys, setApiKeys]             = useState<ApiKey[]>([]);
  const [keysLoading, setKeysLoading]     = useState(true);
  const [newKeyLabel, setNewKeyLabel]     = useState('');
  const [generatingKey, setGeneratingKey] = useState(false);
  const [newKeyValue, setNewKeyValue]     = useState<string | null>(null); // shown once
  const [newKeyCopied, setNewKeyCopied]   = useState(false);
  const [revokingId, setRevokingId]       = useState<string | null>(null);

  useEffect(() => {
    loadApiKeys();
  }, []);

  const loadApiKeys = useCallback(() => {
    setKeysLoading(true);
    fetch('/api/v1/user/api-keys')
      .then(r => r.json())
      .then(d => { setApiKeys(d.keys ?? []); setKeysLoading(false); });
  }, []);

  async function generateApiKey() {
    setGeneratingKey(true);
    const res = await fetch('/api/v1/user/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: newKeyLabel.trim() || 'Unnamed key' }),
    });
    const d = await res.json();
    if (d.key) {
      setNewKeyValue(d.key);
      setNewKeyLabel('');
      loadApiKeys();
    }
    setGeneratingKey(false);
  }

  async function revokeKey(id: string) {
    setRevokingId(id);
    await fetch(`/api/v1/user/api-keys/${id}`, { method: 'DELETE' });
    setRevokingId(null);
    loadApiKeys();
  }

  async function copyKey(key: string) {
    await navigator.clipboard.writeText(key);
    setNewKeyCopied(true);
    setTimeout(() => setNewKeyCopied(false), 2000);
  }

  function formatDate(iso: string | null) {
    if (!iso) return tr('Never');
    return new Date(iso).toLocaleDateString(pageLocale() === 'ru' ? 'ru-RU' : 'en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 ml-60 flex flex-col">
        <Header />
        <a href="/wallet" className="block px-6 py-3 text-sm text-amber-300">Manage balance and AI payment preferences →</a>
    <div className="w-full max-w-xl mx-auto py-10 px-4 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground mb-1">{tr("Settings")}</h1>
        <p className="text-sm text-muted">{tr("Configure your workspace preferences.")}</p>
      </div>

      <AiSettings />

      <ImageSettings />

      {/* ── API Access Keys ────────────────────────────────────────────────── */}
      <div className="border border-border rounded-xl p-6 bg-card-bg space-y-5">
        <div>
          <h2 className="text-base font-semibold text-foreground">{tr("API Access Keys")}</h2>
          <p className="text-sm text-muted mt-1">{tr("Use these keys to access the Context Cloud API from scripts, agents, or integrations. Pass as")}{" "}<code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded">Authorization: Bearer &lt;key&gt;</code>{" "}{tr("header. Keys are shown once — store them securely.")}</p>
        </div>

        {/* New key revealed */}
        {newKeyValue && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
            <p className="text-sm font-semibold text-emerald-800">{tr("✓ New key generated — copy it now. You won't see it again.")}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono bg-white border border-emerald-200 rounded-lg px-3 py-2 text-emerald-900 break-all select-all">
                {newKeyValue}
              </code>
              <button onClick={() => copyKey(newKeyValue)}
                className="shrink-0 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors">
                {newKeyCopied ? tr("✓ Copied") : tr("Copy")}
              </button>
            </div>
            <button onClick={() => setNewKeyValue(null)} className="text-xs text-emerald-700 hover:text-emerald-900 transition-colors">{tr("I've saved it — dismiss")}</button>
          </div>
        )}

        {/* Generate new key */}
        <div className="flex flex-wrap gap-2">
          <input
            type="text" placeholder={tr("Key label (e.g. Navigator, My Script…)")}
            value={newKeyLabel} onChange={e => setNewKeyLabel(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && generateApiKey()}
            className="min-w-0 flex-1 basis-48 border border-border rounded-lg px-3 py-2 text-sm text-foreground bg-transparent focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <button onClick={generateApiKey} disabled={generatingKey}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-accent text-white hover:bg-accent/90 disabled:opacity-50 transition-colors whitespace-nowrap">
            {generatingKey ? tr("Generating…") : tr("+ Generate key")}
          </button>
        </div>

        {/* Key list */}
        {keysLoading ? (
          <p className="text-sm text-muted">{tr("Loading keys…")}</p>
        ) : apiKeys.length === 0 ? (
          <p className="text-sm text-muted italic">{tr("No API keys yet.")}</p>
        ) : (
          <div className="space-y-2">
            {apiKeys.map(k => (
              <div key={k.id} className="flex items-center gap-3 bg-gray-50 border border-border rounded-lg px-4 py-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground truncate">{tr(k.label)}</span>
                    <code className="text-xs font-mono text-muted bg-gray-100 px-1.5 rounded">{k.key_prefix}</code>
                  </div>
                  <div className="text-xs text-muted mt-0.5">{tr("Created {created} · Last used {used}", { created: formatDate(k.created_at), used: formatDate(k.last_used_at) })}
                  </div>
                </div>
                <button
                  onClick={() => revokeKey(k.id)}
                  disabled={revokingId === k.id}
                  className="shrink-0 text-xs text-red-500 hover:text-red-700 font-medium transition-colors disabled:opacity-50"
                >
                  {revokingId === k.id ? tr("Revoking…") : tr("Revoke")}
                </button>
              </div>
            ))}
          </div>
        )}

        <p className="text-xs text-muted border-t border-border pt-3">{tr("Maximum 10 active keys. Full API reference:")}{" "}<a href="/docs" className="text-accent hover:underline">{tr("/docs")}</a>
        </p>
      </div>
    </div>
      </main>
    </div>
  );
}
