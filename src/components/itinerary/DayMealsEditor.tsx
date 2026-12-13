import React, { useState, useEffect } from 'react';
import { Utensils, Save, CheckCircle2, EyeOff, Eye } from 'lucide-react';
import { DayMealsIncluded, ItineraryDay, ItineraryMealPlan } from '../../types';
import {
  DAY_MEALS_INCLUDED_OPTIONS,
  formatDayMealsLabel,
  resolveDayMealsIncluded,
} from '../../utils/mealPlanUtils';

interface DayMealsEditorProps {
  day: ItineraryDay;
  tripMealPlan?: ItineraryMealPlan;
  hideMealsOnLiveLink?: boolean;
  onToggleHideMealsOnLiveLink?: (hide: boolean) => void;
  onSave: (meals: DayMealsIncluded) => void;
}

export const DayMealsEditor: React.FC<DayMealsEditorProps> = ({
  day,
  tripMealPlan,
  hideMealsOnLiveLink = false,
  onToggleHideMealsOnLiveLink,
  onSave,
}) => {
  const savedValue = resolveDayMealsIncluded(day, tripMealPlan);
  const [selectedValue, setSelectedValue] = useState<DayMealsIncluded>(savedValue);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setSelectedValue(resolveDayMealsIncluded(day, tripMealPlan));
    setSavedNotice(false);
  }, [day.id, day.mealsIncluded, tripMealPlan]);

  const hasUnsavedChanges = selectedValue !== savedValue || day.mealsIncluded === undefined;

  const handleSave = () => {
    onSave(selectedValue);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-200/80">
      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <Utensils className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                Meals Included &bull; Day {day.dayNumber}
              </span>
              {hideMealsOnLiveLink && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold inline-flex items-center gap-1">
                  <EyeOff className="w-3 h-3" />
                  <span>Hidden on Live Link</span>
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-slate-900">
              Current: {formatDayMealsLabel(savedValue)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {DAY_MEALS_INCLUDED_OPTIONS.map((opt) => {
              const isSelected = selectedValue === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setSelectedValue(opt.value);
                    setSavedNotice(false);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-amber-400 border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                hasUnsavedChanges
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>

            {onToggleHideMealsOnLiveLink && (
              <button
                type="button"
                onClick={() => onToggleHideMealsOnLiveLink(!hideMealsOnLiveLink)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                  hideMealsOnLiveLink
                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
                title="Toggle whether Meals Included appears on the client live link for this itinerary"
              >
                {hideMealsOnLiveLink ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show Meals on Live Link</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Hide Meals on Live Link</span>
                  </>
                )}
              </button>
            )}

            {savedNotice && (
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Saved</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
