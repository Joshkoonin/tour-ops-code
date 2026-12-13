import React from 'react';
import { BedDouble, Car, Compass, Calculator } from 'lucide-react';
import { CurrencyCode, TourCrewCostConfig } from '../../types';
import { calculateTourCrewCosts, getCurrencySymbol } from '../../utils/crewCostUtils';

interface TourCrewCostsSetupSectionProps {
  value: TourCrewCostConfig;
  onChange: (next: TourCrewCostConfig) => void;
  totalTourDays: number;
  currency: CurrencyCode;
  compact?: boolean;
}

export const TourCrewCostsSetupSection: React.FC<TourCrewCostsSetupSectionProps> = ({
  value,
  onChange,
  totalTourDays,
  currency,
  compact = false,
}) => {
  const safeDays = Math.max(1, Number(totalTourDays) || 1);
  const sym = getCurrencySymbol(currency);
  const calc = calculateTourCrewCosts(value, safeDays);

  const updateField = (field: keyof TourCrewCostConfig, raw: string) => {
    const parsed = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
    if (field === 'daysWithoutGuide' || field === 'daysWithoutDriver') {
      onChange({
        ...value,
        [field]: Math.min(safeDays, Math.floor(parsed)),
      });
      return;
    }
    if (field === 'guideRoomNights' || field === 'driverRoomNights') {
      onChange({
        ...value,
        [field]: Math.floor(parsed),
      });
      return;
    }
    onChange({
      ...value,
      [field]: parsed,
    });
  };

  return (
    <div
      className={`${
        compact ? 'p-3.5' : 'p-4'
      } bg-slate-50 border border-slate-200 rounded-2xl space-y-3.5`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
            <Calculator className="w-3.5 h-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
              Guide &amp; Driver Global Costs
            </h4>
            <p className="text-[11px] text-slate-500">
              Daily fees &amp; hotel rooms with group — factored automatically into Global Tour Costs
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Crew Global Cost
          </div>
          <div className="text-sm font-black font-mono tabular-nums text-slate-900">
            {sym}
            {calc.totalCrewGlobalCost.toLocaleString()} {currency}
          </div>
        </div>
      </div>

      {/* Part 1: Guide & Driver Daily Fees */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Guide Daily Card */}
        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-emerald-600" />
              <span>Tour Guide Daily Cost</span>
            </span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-emerald-700">
              {sym}
              {calc.guideTotalCost.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Daily Guide Cost ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={value.guideDailyCost || ''}
                onChange={(e) => updateField('guideDailyCost', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Days Without Guide
              </label>
              <input
                type="number"
                min={0}
                max={safeDays}
                step={1}
                placeholder="0"
                value={value.daysWithoutGuide || ''}
                onChange={(e) => updateField('daysWithoutGuide', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>
              Billable: <strong className="text-slate-800">{calc.guideBillableDays}</strong> of {safeDays}{' '}
              {safeDays === 1 ? 'day' : 'days'}
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {calc.guideBillableDays} &times; {sym}
              {calc.guideDailyCost.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Driver Daily Card */}
        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5 text-blue-600" />
              <span>Driver Daily Cost</span>
            </span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-blue-700">
              {sym}
              {calc.driverTotalCost.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Daily Driver Cost ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={value.driverDailyCost || ''}
                onChange={(e) => updateField('driverDailyCost', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Days Without Driver
              </label>
              <input
                type="number"
                min={0}
                max={safeDays}
                step={1}
                placeholder="0"
                value={value.daysWithoutDriver || ''}
                onChange={(e) => updateField('daysWithoutDriver', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>
              Billable: <strong className="text-slate-800">{calc.driverBillableDays}</strong> of {safeDays}{' '}
              {safeDays === 1 ? 'day' : 'days'}
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {calc.driverBillableDays} &times; {sym}
              {calc.driverDailyCost.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Part 2: Guide & Driver Hotel Rooms with Group */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Guide Room Card */}
        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <BedDouble className="w-3.5 h-3.5 text-amber-600" />
              <span>Guide Room with Group</span>
            </span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-amber-700">
              {sym}
              {calc.guideRoomTotalCost.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Guide Room Nights
              </label>
              <input
                type="number"
                min={0}
                max={60}
                step={1}
                placeholder="0"
                value={value.guideRoomNights || ''}
                onChange={(e) => updateField('guideRoomNights', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Nightly Room Cost ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={value.guideRoomNightlyCost || ''}
                onChange={(e) => updateField('guideRoomNightlyCost', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>
              Nights needing room: <strong className="text-slate-800">{calc.guideRoomNights}</strong>
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {calc.guideRoomNights} &times; {sym}
              {calc.guideRoomNightlyCost.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Driver Room Card */}
        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <BedDouble className="w-3.5 h-3.5 text-sky-600" />
              <span>Driver Room with Group</span>
            </span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-sky-700">
              {sym}
              {calc.driverRoomTotalCost.toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Driver Room Nights
              </label>
              <input
                type="number"
                min={0}
                max={60}
                step={1}
                placeholder="0"
                value={value.driverRoomNights || ''}
                onChange={(e) => updateField('driverRoomNights', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase">
                Nightly Room Cost ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={value.driverRoomNightlyCost || ''}
                onChange={(e) => updateField('driverRoomNightlyCost', e.target.value)}
                className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
            <span>
              Nights needing room: <strong className="text-slate-800">{calc.driverRoomNights}</strong>
            </span>
            <span className="font-mono tabular-nums text-slate-700">
              {calc.driverRoomNights} &times; {sym}
              {calc.driverRoomNightlyCost.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Live Global Cost Totals Bar */}
      <div className="px-3.5 py-2.5 bg-slate-900 text-white rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="flex items-center justify-between sm:block">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Guide &amp; Driver Daily Total
          </span>
          <div className="font-mono font-extrabold tabular-nums text-white mt-0.5">
            {sym}
            {calc.totalDailyCrewCost.toLocaleString()} {currency}
          </div>
        </div>
        <div className="flex items-center justify-between sm:block">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Guide &amp; Driver Rooms Total
          </span>
          <div className="font-mono font-extrabold tabular-nums text-white mt-0.5">
            {sym}
            {calc.totalCrewRoomsCost.toLocaleString()} {currency}
          </div>
        </div>
        <div className="flex items-center justify-between sm:block sm:text-right border-t sm:border-t-0 pt-1.5 sm:pt-0 border-slate-700">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
            Added to Global Costs
          </span>
          <div className="font-mono font-black tabular-nums text-amber-400 text-sm mt-0.5">
            {sym}
            {calc.totalCrewGlobalCost.toLocaleString()} {currency}
          </div>
        </div>
      </div>
    </div>
  );
};
