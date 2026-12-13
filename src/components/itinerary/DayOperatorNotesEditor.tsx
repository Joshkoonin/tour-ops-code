import React, { useState, useEffect } from 'react';
import { Lock, EyeOff, Save, CheckCircle2, ClipboardList } from 'lucide-react';
import { ItineraryDay } from '../../types';

interface DayOperatorNotesEditorProps {
  day: ItineraryDay;
  onSave: (notes: string | undefined) => void;
}

const MAX_OPERATOR_NOTES_LENGTH = 5000;

export const DayOperatorNotesEditor: React.FC<DayOperatorNotesEditorProps> = ({
  day,
  onSave,
}) => {
  const savedNotes = day.operatorNotes || '';
  const [draftNotes, setDraftNotes] = useState<string>(savedNotes);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraftNotes(day.operatorNotes || '');
    setSavedNotice(false);
  }, [day.id, day.operatorNotes]);

  const hasUnsavedChanges = draftNotes !== savedNotes;

  const handleSave = () => {
    const cleaned = draftNotes.trim().slice(0, MAX_OPERATOR_NOTES_LENGTH);
    onSave(cleaned ? cleaned : undefined);
    setDraftNotes(cleaned);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="mt-3">
      <div className="p-4 bg-slate-900/[0.03] border border-slate-300/90 rounded-2xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                  Operator Notes &bull; Day {day.dayNumber}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/90 text-slate-700 border border-slate-300">
                  <EyeOff className="w-3 h-3 text-slate-600" />
                  <span>Internal Only &mdash; Hidden from Client Live Link</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Private logistics, guide reminders, driver notes, or supplier confirmations for this day.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <span className="text-[11px] font-semibold text-amber-700">
                Unsaved changes
              </span>
            )}
            {savedNotice && !hasUnsavedChanges && (
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Saved</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                hasUnsavedChanges
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-900 text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Notes</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <textarea
            rows={3}
            maxLength={MAX_OPERATOR_NOTES_LENGTH}
            value={draftNotes}
            onChange={(e) => {
              setDraftNotes(e.target.value);
              setSavedNotice(false);
            }}
            placeholder={`Add internal operator notes for Day ${day.dayNumber} (e.g. guide briefing, VIP entrance codes, driver staging location, dietary reminders for restaurant)...`}
            className="w-full px-3.5 py-2.5 text-xs text-slate-800 bg-white border border-slate-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl outline-none leading-relaxed resize-y"
          />
          <div className="flex items-center justify-between mt-1 px-0.5 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1 font-medium">
              <Lock className="w-2.5 h-2.5" />
              <span>Never displayed on client live links or client print views</span>
            </span>
            <span>{draftNotes.length} / {MAX_OPERATOR_NOTES_LENGTH}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
