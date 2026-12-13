import React from 'react';
import { Type, Image as ImageIcon } from 'lucide-react';

interface HeroHeaderDisplayToggleProps {
  value: boolean;
  onChange: (show: boolean) => void;
  compact?: boolean;
}

export const HeroHeaderDisplayToggle: React.FC<HeroHeaderDisplayToggleProps> = ({
  value,
  onChange,
  compact = false,
}) => {
  return (
    <div
      className={`${
        compact ? 'p-3' : 'p-3.5'
      } bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
    >
      <div className="min-w-0">
        <div className="text-xs font-extrabold text-slate-900">
          Display tour name and dates on top banner of live link?
        </div>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Choose <strong>No</strong> if your top banner artwork already includes the tour title and dates.
        </p>
      </div>

      <div className="inline-flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 shrink-0 self-start sm:self-center">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            value
              ? 'bg-slate-900 text-amber-400 shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          <span>Yes, Show</span>
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            !value
              ? 'bg-slate-900 text-amber-400 shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>No, Banner Only</span>
        </button>
      </div>
    </div>
  );
};
