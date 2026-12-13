import React from 'react';
import { Clock, EyeOff, Users } from 'lucide-react';
import { ItineraryActivity, ItineraryDay } from '../../types';
import { sortActivitiesChronologically } from '../../utils/itinerarySortUtils';

interface DayOptionalParticipantsNoteProps {
  day: ItineraryDay;
  onEditActivity?: (activity: ItineraryActivity) => void;
}

export const DayOptionalParticipantsNote: React.FC<DayOptionalParticipantsNoteProps> = ({
  day,
  onEditActivity,
}) => {
  const optionalWithParticipants = sortActivitiesChronologically(day.activities).filter(
    (act) =>
      Boolean(act.isOptional) &&
      Array.isArray(act.optionalParticipants) &&
      act.optionalParticipants.length > 0
  );

  if (optionalWithParticipants.length === 0) return null;

  const totalSelections = optionalWithParticipants.reduce(
    (sum, act) => sum + (act.optionalParticipants?.length || 0),
    0
  );

  return (
    <div className="p-3.5 bg-violet-50/85 border border-violet-300/90 rounded-2xl shadow-2xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Users className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-950">
                Optional Activity Selections &bull; Day {day.dayNumber}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-violet-200/80 text-violet-950">
                {optionalWithParticipants.length}{' '}
                {optionalWithParticipants.length === 1 ? 'activity' : 'activities'} &bull;{' '}
                {totalSelections}{' '}
                {totalSelections === 1 ? 'participant' : 'selections'}
              </span>
            </div>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/90 text-violet-800 border border-violet-200">
          <EyeOff className="w-3 h-3 text-violet-600" />
          <span>Builder Note Only &mdash; Hidden on Client Live Link</span>
        </span>
      </div>

      <div className="space-y-1.5">
        {optionalWithParticipants.map((act) => {
          const participants = act.optionalParticipants || [];
          return (
            <div
              key={act.id}
              onClick={onEditActivity ? () => onEditActivity(act) : undefined}
              className={`px-3 py-2 rounded-xl bg-white/95 border border-violet-200/90 flex flex-col sm:flex-row sm:items-start justify-between gap-2 ${
                onEditActivity
                  ? 'cursor-pointer hover:border-violet-400 hover:bg-white transition-colors'
                  : ''
              }`}
              title={onEditActivity ? 'Click to edit optional activity or participants' : undefined}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-mono font-bold text-violet-800 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 text-[11px]">
                    <Clock className="w-3 h-3" />
                    {act.startTime}&ndash;{act.endTime}
                  </span>
                  <span className="font-extrabold text-slate-900">{act.title}</span>
                  <span className="text-[10px] font-bold text-violet-700">
                    ({participants.length}{' '}
                    {participants.length === 1 ? 'participant' : 'participants'})
                  </span>
                </div>
                <div className="text-xs text-slate-700 leading-relaxed">
                  <span className="font-semibold text-violet-900 mr-1.5">Selected by:</span>
                  <span>{participants.join(', ')}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
