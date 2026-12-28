'use client';

import { tr } from '@/i18n/client';
import { useState } from 'react';
import AlternativeControls from '@/components/cloud-items/AlternativeControls';
import type { AlternativeChoice } from '@/lib/context-alternatives';

interface IdeaEditModalProps {
  idea: any;
  onClose: () => void;
  onSave: (updated: any) => void | Promise<void>;
  onActivated: () => void | Promise<void>;
  onDelete: (id: string) => void;
}

export default function IdeaEditModal({ idea, onClose, onSave, onDelete, onActivated }: IdeaEditModalProps) {
  const [text, setText] = useState(idea.text || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [choice, setChoice] = useState<AlternativeChoice>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    if (!text.trim() || saving) return;
    setSaving(true); setError("");
    try { await onSave({ ...idea, text: text.trim(), ...choice }); }
    catch { setError(tr("Failed to save changes")); }
    finally { setSaving(false); }
  };

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    onDelete(idea.id);
  };

  return (
    <div data-learning-modal="idea" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card-bg rounded-2xl shadow-2xl p-6 w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-foreground">{tr("Edit Idea")}</h2>
          <button
            onClick={onClose}
            className="text-muted hover:text-foreground transition-colors text-xl leading-none"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto space-y-4">
          <textarea
            data-learning-target="idea-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tr("Write your idea...")}
            className="w-full h-64 px-3 py-2 border border-border rounded-xl text-sm text-foreground bg-card-bg resize-none focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            autoFocus
          />

          {idea.id && <AlternativeControls id={idea.id} choice={choice} onChoice={setChoice} onActivated={onActivated} disabled={saving} onWriteBusy={setSaving} />}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              disabled
              className="px-4 py-2 rounded-lg text-sm font-medium border border-border text-muted cursor-not-allowed opacity-50"
              title={tr("Coming soon")}
            >{tr("Generate Image")}</button>
            <button
              disabled
              className="px-4 py-2 rounded-lg text-sm font-medium border border-border text-muted cursor-not-allowed opacity-50"
              title={tr("Coming soon")}
            >{tr("Export as Card")}</button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
          {idea.id ? (
            <button
              onClick={handleDelete}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                confirmDelete
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'text-red-500 hover:bg-red-50'
              }`}
            >
              {confirmDelete ? tr("Confirm Delete") : tr("Delete")}
            </button>
          ) : (
            <div />
          )}
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-border text-foreground hover:bg-gray-50 transition-colors"
            >{tr("Cancel")}</button>
            <button
              data-learning-target="idea-save" onClick={handleSave}
              disabled={!text.trim() || saving}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-accent text-white hover:bg-accent-hover transition-colors disabled:opacity-50"
            >{tr("Save")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
