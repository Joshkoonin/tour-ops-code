import React, { useEffect, useState } from 'react';
import { StickyNote, Edit2, Save, Check, EyeOff } from 'lucide-react';

export const MAX_GENERAL_TOUR_NOTES_LENGTH = 15000;

interface TourGeneralNotesSectionProps {
  tripId: string;
  notes?: string;
  onSave: (nextNotes: string | undefined) => Promise<void> | void;
}

export const TourGeneralNotesSection: React.FC<TourGeneralNotesSectionProps> = ({
  tripId,
  notes,
  onSave,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(notes || '');
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Reset edit mode & draft whenever the active tour changes
  useEffect(() => {
    setIsEditing(false);
    setDraft(notes || '');
    setJustSaved(false);
  }, [tripId]);

  // Keep draft synced when not actively editing
  useEffect(() => {
    if (!isEditing) {
      setDraft(notes || '');
    }
  }, [notes, isEditing]);

  const handleStartEdit = () => {
    setDraft(notes || '');
    setIsEditing(true);
    setJustSaved(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const sanitized = draft.trim().slice(0, MAX_GENERAL_TOUR_NOTES_LENGTH);
      await onSave(sanitized || undefined);
      setIsEditing(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const hasNotes = Boolean(notes && notes.trim().length > 0);

  return (
    <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
            <StickyNote className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                General Tour Notes
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                <EyeOff className="w-3 h-3" />
                <span>Internal Only &bull; Not Shown on Live Link</span>
              </span>
              {justSaved && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Check className="w-3 h-3" />
                  <span>Saved</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Keep general notes, reminders, VIP preferences, logistics, or team handoff details for this tour — editable at any time.
            </p>
          </div>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="px-3.5 py-1.5 bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-900 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <Edit2 className="w-3.5 h-3.5 text-amber-600" />
            <span>{hasNotes ? 'Edit Notes' : 'Add Tour Notes'}</span>
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-3">
          <textarea
            rows={5}
            maxLength={MAX_GENERAL_TOUR_NOTES_LENGTH}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write any general notes for this tour (e.g. group dynamics, special requests, dietary/mobility overview, vendor reminders, flight notes, billing remarks...)"
            className="w-full px-3.5 py-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl outline-none text-slate-800 leading-relaxed resize-y"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {draft.length.toLocaleString()} / {MAX_GENERAL_TOUR_NOTES_LENGTH.toLocaleString()} characters
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setDraft(notes || '');
                  setIsEditing(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="px-4 py-1.5 bg-slate-900 hover:bg-black disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Tour Notes'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : hasNotes ? (
        <div
          onClick={handleStartEdit}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleStartEdit();
            }
          }}
          title="Click to edit general tour notes"
          className="p-3.5 rounded-2xl bg-amber-50/40 hover:bg-amber-50/70 border border-amber-200/70 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap transition-colors cursor-pointer"
        >
          {notes}
        </div>
      ) : (
        <button
          type="button"
          onClick={handleStartEdit}
          className="w-full text-left p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-amber-400 hover:bg-amber-50/30 text-xs text-slate-400 italic transition-colors cursor-pointer"
        >
          No general tour notes yet. Click here to add notes for this tour...
        </button>
      )}
    </div>
  );
};
