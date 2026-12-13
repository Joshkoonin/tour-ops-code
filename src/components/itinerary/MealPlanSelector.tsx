import React from 'react';
import { Utensils, Check, EyeOff, Eye } from 'lucide-react';
import { ItineraryMealPlan } from '../../types';
import { ITINERARY_MEAL_PLAN_OPTIONS } from '../../utils/mealPlanUtils';

interface MealPlanSelectorProps {
  value: ItineraryMealPlan;
  onChange: (next: ItineraryMealPlan) => void;
  hideMealsOnLiveLink?: boolean;
  onHideMealsChange?: (hide: boolean) => void;
  compact?: boolean;
}

export const MealPlanSelector: React.FC<MealPlanSelectorProps> = ({
  value,
  onChange,
  hideMealsOnLiveLink = false,
  onHideMealsChange,
  compact = false,
}) => {
  return (
    <div
      className={`${
        compact ? 'p-3' : 'p-3.5'
      } bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <Utensils className="w-3.5 h-3.5" />
          </div>
          <div>
            <label className="text-xs font-extrabold text-slate-900 uppercase tracking-wider block">
              Meal Plan
            </label>
            <p className="text-[11px] text-slate-500">
              Pre-populates Meals Included for every day (can be adjusted per day later)
            </p>
          </div>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          compact ? '' : 'lg:grid-cols-4'
        } gap-2`}
      >
        {ITINERARY_MEAL_PLAN_OPTIONS.map((option) => {
          const isChecked = value === option.value;
          return (
            <label
              key={option.value}
              onClick={() => onChange(option.value)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all select-none ${
                isChecked
                  ? 'bg-amber-50 border-amber-400 text-slate-900 shadow-2xs ring-1 ring-amber-400/50'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span
                className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  isChecked
                    ? 'bg-slate-900 border-slate-900 text-amber-400'
                    : 'bg-white border-slate-300 text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span className="leading-snug">{option.label}</span>
            </label>
          );
        })}
      </div>

      {onHideMealsChange && (
        <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideMealsOnLiveLink}
              onChange={(e) => onHideMealsChange(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-amber-500 cursor-pointer"
            />
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              {hideMealsOnLiveLink ? (
                <EyeOff className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>Do not show meals on the live link</span>
            </span>
          </label>
          <span className="text-[11px] text-slate-500">
            {hideMealsOnLiveLink
              ? 'Meals section hidden from client live link'
              : 'Meals shown on each day of live link'}
          </span>
        </div>
      )}
    </div>
  );
};
