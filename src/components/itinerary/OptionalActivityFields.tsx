import React, { useMemo, useState } from 'react';
import { EyeOff, Plus, Sparkles, UserPlus, Users, X } from 'lucide-react';

interface OptionalActivityFieldsProps {
  isOptional: boolean;
  optionalParticipants: string[];
  suggestedParticipants?: string[];
  onChangeOptional: (isOptional: boolean) => void;
  onChangeParticipants: (participants: string[]) => void;
  compact?: boolean;
}

const MAX_PARTICIPANTS_PER_ACTIVITY = 150;
const MAX_PARTICIPANT_NAME_LEN = 120;

export function sanitizeOptionalParticipants(names: string[] | undefined): string[] | undefined {
  if (!Array.isArray(names)) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of names) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, MAX_PARTICIPANT_NAME_LEN);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= MAX_PARTICIPANTS_PER_ACTIVITY) break;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export const OptionalActivityFields: React.FC<OptionalActivityFieldsProps> = ({
  isOptional,
  optionalParticipants,
  suggestedParticipants = [],
  onChangeOptional,
  onChangeParticipants,
  compact = false,
}) => {
  const [nameInput, setNameInput] = useState('');

  const selectedLowerSet = useMemo(
    () => new Set(optionalParticipants.map((p) => p.trim().toLowerCase())),
    [optionalParticipants]
  );

  const uniqueSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of suggestedParticipants) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(trimmed);
    }
    return list;
  }, [suggestedParticipants]);

  const handleAddNamesFromInput = () => {
    const raw = nameInput.trim();
    if (!raw) return;
    // Allow pasting comma, semicolon, or newline separated names
    const parts = raw
      .split(/[,;\n]+/)
      .map((s) => s.trim().slice(0, MAX_PARTICIPANT_NAME_LEN))
      .filter(Boolean);
    if (parts.length === 0) return;

    const merged = [...optionalParticipants];
    const existing = new Set(merged.map((m) => m.trim().toLowerCase()));
    for (const part of parts) {
      if (merged.length >= MAX_PARTICIPANTS_PER_ACTIVITY) break;
      const key = part.toLowerCase();
      if (!existing.has(key)) {
        existing.add(key);
        merged.push(part);
      }
    }
    onChangeParticipants(merged);
    setNameInput('');
  };

  const handleRemoveName = (nameToRemove: string) => {
    const key = nameToRemove.trim().toLowerCase();
    onChangeParticipants(
      optionalParticipants.filter((p) => p.trim().toLowerCase() !== key)
    );
  };

  const handleToggleSuggestion = (name: string) => {
    const key = name.trim().toLowerCase();
    if (selectedLowerSet.has(key)) {
      handleRemoveName(name);
    } else {
      if (optionalParticipants.length >= MAX_PARTICIPANTS_PER_ACTIVITY) return;
      onChangeParticipants([...optionalParticipants, name]);
    }
  };

  return (
    <div
      className={`${
        compact ? 'p-2.5 rounded-xl' : 'p-3 rounded-2xl'
      } border transition-colors ${
        isOptional
          ? 'bg-violet-50/80 border-violet-300'
          : 'bg-slate-50/80 border-slate-200 hover:border-violet-200'
      } space-y-2.5`}
    >
      <label className="flex items-start gap-2.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={isOptional}
          onChange={(e) => {
            const checked = e.target.checked;
            onChangeOptional(checked);
            if (!checked) {
              setNameInput('');
            }
          }}
          className="mt-0.5 w-4 h-4 accent-violet-600 rounded border-violet-300 cursor-pointer shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-extrabold text-slate-900">
              Mark as Optional Activity
            </span>
            {isOptional && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-violet-600 text-white">
                <Sparkles className="w-2.5 h-2.5" />
                Optional
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-600 block mt-0.5 leading-snug">
            Designate this as an optional choice (multiple optional activities can be scheduled simultaneously).
          </span>
        </div>
      </label>

      {isOptional && (
        <div className="pt-2.5 border-t border-violet-200/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-950 flex items-center gap-1">
              <Users className="w-3 h-3 text-violet-600" />
              <span>
                Participants Who Selected This Activity
                {optionalParticipants.length > 0 ? ` (${optionalParticipants.length})` : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-white text-violet-800 border border-violet-200">
              <EyeOff className="w-2.5 h-2.5" />
              <span>Internal Only &mdash; Hidden on Client Live Link</span>
            </span>
          </div>

          {/* Manual Add Input (supports single name or comma-separated list) */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <UserPlus className="w-3.5 h-3.5 text-violet-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddNamesFromInput();
                  }
                }}
                placeholder="Type participant name(s), comma-separated, and press Enter..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-violet-200 focus:border-violet-500 focus:ring-2 focus:ring-violet-400/25 rounded-lg outline-none text-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={handleAddNamesFromInput}
              disabled={!nameInput.trim()}
              className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 disabled:bg-violet-200 disabled:text-violet-400 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1 shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          {/* Quick-pick from registered tour participants if available */}
          {uniqueSuggestions.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-bold text-violet-800/80">
                Quick-select from Tour Participants:
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 bg-white/80 rounded-lg border border-violet-100">
                {uniqueSuggestions.map((person) => {
                  const isSelected = selectedLowerSet.has(person.toLowerCase());
                  return (
                    <button
                      key={person}
                      type="button"
                      onClick={() => handleToggleSuggestion(person)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                        isSelected
                          ? 'bg-violet-600 text-white shadow-2xs'
                          : 'bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-200'
                      }`}
                    >
                      <span>{isSelected ? '✓' : '+'}</span>
                      <span>{person}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Participant Chips */}
          {optionalParticipants.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {optionalParticipants.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-violet-950 border border-violet-300 shadow-2xs"
                >
                  <span>{name}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveName(name)}
                    className="p-0.5 text-violet-400 hover:text-rose-600 rounded-full transition-colors cursor-pointer"
                    title={`Remove ${name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[10px] text-violet-800/75 italic">
              No participants listed yet. Any names entered here will display as an internal note on this day in the itinerary builder, and will never appear on the client live link.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
