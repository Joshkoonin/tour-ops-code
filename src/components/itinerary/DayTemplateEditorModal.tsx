import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ShieldAlert,
  Utensils,
  Clock,
  MapPin,
  Sparkles,
  Check,
  Building2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CurrencyCode,
  DayTemplate,
  ItineraryDay,
  TemplateActivityPositionRule,
  TemplateDayActivity,
} from '../../types';
import {
  ACTIVITY_POSITION_RULE_OPTIONS,
  WEEKDAY_SHORT,
  getActivityPositionRuleLabel,
} from '../../utils/aiItineraryScheduler';
import { getGuideSortedSuppliers } from '../../utils/guideAvailability';

interface DayTemplateEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingTemplate?: DayTemplate | null;
  seedFromItineraryDay?: ItineraryDay | null;
  defaultDestination?: string;
  onSaved?: (template: DayTemplate) => void;
}

export const DayTemplateEditorModal: React.FC<DayTemplateEditorModalProps> = ({
  isOpen,
  onClose,
  editingTemplate,
  seedFromItineraryDay,
  defaultDestination = '',
  onSaved,
}) => {
  const { dayTemplates, addDayTemplate, updateDayTemplate, activityCatalog, suppliers, hotels } = useApp();

  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [summary, setSummary] = useState('');
  const [recommendedHotelName, setRecommendedHotelName] = useState('');
  const [requiredStayLocation, setRequiredStayLocation] = useState('');
  const [disallowedWeekdays, setDisallowedWeekdays] = useState<number[]>([]);
  const [requiredWeekdays, setRequiredWeekdays] = useState<number[]>([]);
  const [excludeJewishIsraeliHolidays, setExcludeJewishIsraeliHolidays] = useState(false);
  const [mustNotBeFirstDay, setMustNotBeFirstDay] = useState(false);
  const [pairedTemplateId, setPairedTemplateId] = useState('');
  const [pairingMode, setPairingMode] = useState<'adjacent_either' | 'immediately_before' | 'immediately_after'>('adjacent_either');
  const [preferredPosition, setPreferredPosition] = useState<'any' | 'first' | 'last'>('any');
  const [customDayStartTime, setCustomDayStartTime] = useState('');
  const [customLastActivityTime, setCustomLastActivityTime] = useState('');
  const [customDayEndTime, setCustomDayEndTime] = useState('');
  const [customMinGapMinutes, setCustomMinGapMinutes] = useState<string>('');
  const [customLunchWindowStart, setCustomLunchWindowStart] = useState('');
  const [customLunchWindowEnd, setCustomLunchWindowEnd] = useState('');
  const [disableAutoLunch, setDisableAutoLunch] = useState(false);
  const [aiRuleNotes, setAiRuleNotes] = useState('');
  const [activities, setActivities] = useState<TemplateDayActivity[]>([]);

  // Inline new activity composer
  const [catalogPickId, setCatalogPickId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newDurationHours, setNewDurationHours] = useState(2);
  const [newPreferredStart, setNewPreferredStart] = useState('');
  const [newIsFixedTime, setNewIsFixedTime] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newIsLunch, setNewIsLunch] = useState(false);
  const [newPositionRule, setNewPositionRule] = useState<TemplateActivityPositionRule>('none');
  const [newCostEstimate, setNewCostEstimate] = useState(0);
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('USD');
  const [isSaving, setIsSaving] = useState(false);

  const sortedSuppliers = getGuideSortedSuppliers(suppliers);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTemplate) {
      setName(editingTemplate.name || '');
      setDestination(editingTemplate.destination || '');
      setSummary(editingTemplate.summary || '');
      setRecommendedHotelName(editingTemplate.recommendedHotelName || '');
      setRequiredStayLocation(editingTemplate.requiredStayLocation || '');
      setDisallowedWeekdays(editingTemplate.disallowedWeekdays || []);
      setRequiredWeekdays(editingTemplate.requiredWeekdays || []);
      setExcludeJewishIsraeliHolidays(Boolean(editingTemplate.excludeJewishIsraeliHolidays));
      setMustNotBeFirstDay(Boolean(editingTemplate.mustNotBeFirstDay));
      setPairedTemplateId(editingTemplate.pairedTemplateId || '');
      setPairingMode(editingTemplate.pairingMode || 'adjacent_either');
      setPreferredPosition(
        editingTemplate.mustNotBeFirstDay && editingTemplate.preferredPosition === 'first'
          ? 'any'
          : editingTemplate.preferredPosition || 'any'
      );
      setCustomDayStartTime(editingTemplate.customDayStartTime || '');
      setCustomLastActivityTime(editingTemplate.customLastActivityTime || '');
      setCustomDayEndTime(editingTemplate.customDayEndTime || '');
      setCustomMinGapMinutes(
        editingTemplate.customMinGapMinutes !== undefined
          ? String(editingTemplate.customMinGapMinutes)
          : ''
      );
      setCustomLunchWindowStart(editingTemplate.customLunchWindowStart || '');
      setCustomLunchWindowEnd(editingTemplate.customLunchWindowEnd || '');
      setDisableAutoLunch(Boolean(editingTemplate.disableAutoLunch));
      setAiRuleNotes(editingTemplate.aiRuleNotes || '');
      setActivities(editingTemplate.activities || []);
    } else if (seedFromItineraryDay) {
      const seededHotel = seedFromItineraryDay.hotelId
        ? hotels.find((h) => h.id === seedFromItineraryDay.hotelId)
        : undefined;
      setName(
        seedFromItineraryDay.title?.replace(/^Day \d+:\s*/i, '') ||
          `Template Day ${seedFromItineraryDay.dayNumber}`
      );
      setDestination(defaultDestination || '');
      setSummary(seedFromItineraryDay.summary || '');
      setRecommendedHotelName(seedFromItineraryDay.hotelName || '');
      setRequiredStayLocation(seededHotel?.city || '');
      setDisallowedWeekdays([]);
      setRequiredWeekdays([]);
      setExcludeJewishIsraeliHolidays(false);
      setMustNotBeFirstDay(false);
      setPairedTemplateId('');
      setPairingMode('adjacent_either');
      setPreferredPosition('any');
      setCustomDayStartTime('');
      setCustomLastActivityTime('');
      setCustomDayEndTime('');
      setCustomMinGapMinutes('');
      setCustomLunchWindowStart('');
      setCustomLunchWindowEnd('');
      setDisableAutoLunch(false);
      setAiRuleNotes('');
      setActivities(
        (seedFromItineraryDay.activities || []).map((act, idx) => {
          const [sh, sm] = (act.startTime || '09:00').split(':').map(Number);
          const [eh, em] = (act.endTime || '11:00').split(':').map(Number);
          const dur = Math.max(0.5, ((eh * 60 + em) - (sh * 60 + sm)) / 60 || 2);
          const isLunchGuess =
            act.category === 'Dining' && act.title.toLowerCase().includes('lunch');
          return {
            id: `tact-${Date.now()}-${idx}`,
            title: act.title,
            description: act.description || '',
            location: act.location,
            category: act.category || undefined,
            durationHours: Math.round(dur * 10) / 10,
            preferredStartTime: act.startTime,
            isLunch: isLunchGuess,
            supplierId: act.supplierId,
            included: act.included !== false,
            costEstimate: act.costEstimate ?? act.ourCost ?? 0,
            ourCost: act.ourCost,
            costToClient: act.costToClient,
            costBasis: act.costBasis,
            currency: act.currency || 'USD',
            internalNotes: act.internalNotes,
          };
        })
      );
    } else {
      setName('');
      setDestination(defaultDestination);
      setSummary('');
      setRecommendedHotelName('');
      setRequiredStayLocation('');
      setDisallowedWeekdays([]);
      setRequiredWeekdays([]);
      setExcludeJewishIsraeliHolidays(false);
      setMustNotBeFirstDay(false);
      setPairedTemplateId('');
      setPairingMode('adjacent_either');
      setPreferredPosition('any');
      setCustomDayStartTime('');
      setCustomLastActivityTime('');
      setCustomDayEndTime('');
      setCustomMinGapMinutes('');
      setCustomLunchWindowStart('');
      setCustomLunchWindowEnd('');
      setDisableAutoLunch(false);
      setAiRuleNotes('');
      setActivities([]);
    }
    setCatalogPickId('');
    setNewTitle('');
    setNewLocation('');
    setNewDescription('');
    setNewDurationHours(2);
    setNewPreferredStart('');
    setNewIsFixedTime(false);
    setNewCategory('');
    setNewSupplierId('');
    setNewIsLunch(false);
    setNewPositionRule('none');
    setNewCostEstimate(0);
    setNewCurrency('USD');
  }, [isOpen, editingTemplate, seedFromItineraryDay, defaultDestination]);

  if (!isOpen) return null;

  const toggleWeekday = (wd: number) => {
    setDisallowedWeekdays((prev) => {
      const adding = !prev.includes(wd);
      if (adding) {
        setRequiredWeekdays((req) => req.filter((d) => d !== wd));
      }
      return adding ? [...prev, wd].sort((a, b) => a - b) : prev.filter((d) => d !== wd);
    });
  };

  const toggleRequiredWeekday = (wd: number) => {
    setRequiredWeekdays((prev) => {
      const adding = !prev.includes(wd);
      if (adding) {
        setDisallowedWeekdays((dis) => dis.filter((d) => d !== wd));
      }
      return adding ? [...prev, wd].sort((a, b) => a - b) : prev.filter((d) => d !== wd);
    });
  };

  const applyRequiredPreset = (days: number[]) => {
    setRequiredWeekdays(days);
    if (days.length > 0) {
      setDisallowedWeekdays((dis) => dis.filter((d) => !days.includes(d)));
    }
  };

  const applyDisallowedPreset = (days: number[]) => {
    setDisallowedWeekdays(days);
    if (days.length > 0) {
      setRequiredWeekdays((req) => req.filter((d) => !days.includes(d)));
    }
  };

  const handleSelectCatalog = (id: string) => {
    setCatalogPickId(id);
    const found = activityCatalog.find((a) => a.id === id);
    if (!found) return;
    setNewTitle(found.name);
    setNewDescription(found.description || '');
    setNewLocation('');
    setNewDurationHours(found.durationHours || 2);
    setNewCategory(found.category || '');
    setNewSupplierId(found.supplierId || '');
    setNewCostEstimate(found.costEstimate || 0);
    setNewCurrency(found.currency || 'USD');
    setNewIsLunch(found.name.toLowerCase().includes('lunch'));
  };

  const handleAddActivity = () => {
    if (!newTitle.trim()) return;
    const item: TemplateDayActivity = {
      id: `tact-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: newTitle.trim(),
      description: newDescription.trim(),
      location: newLocation.trim(),
      category: newIsLunch ? 'Dining' : newCategory.trim() || undefined,
      durationHours: Math.max(0.5, Number(newDurationHours) || 1),
      preferredStartTime: newPreferredStart.trim() || undefined,
      isFixedTime: Boolean(newPreferredStart.trim() && newIsFixedTime),
      isLunch: newIsLunch,
      positionRule: newPositionRule !== 'none' ? newPositionRule : undefined,
      supplierId: newSupplierId || undefined,
      included: true,
      costEstimate: Number(newCostEstimate) || 0,
      currency: newCurrency,
    };
    setActivities((prev) => [...prev, item]);
    setCatalogPickId('');
    setNewTitle('');
    setNewDescription('');
    setNewCategory('');
    setNewDurationHours(2);
    setNewPreferredStart('');
    setNewIsFixedTime(false);
    setNewSupplierId('');
    setNewIsLunch(false);
    setNewPositionRule('none');
    setNewCostEstimate(0);
  };

  const moveActivity = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= activities.length) return;
    const copy = [...activities];
    const tmp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = tmp;
    setActivities(copy);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      const parsedGap = customMinGapMinutes.trim() !== '' ? Number(customMinGapMinutes) : undefined;
      const payload: DayTemplate = {
        id: editingTemplate?.id || `tpl-day-${Date.now()}`,
        name: name.trim(),
        destination: destination.trim() || 'Custom Region',
        summary: summary.trim() || name.trim(),
        disallowedWeekdays,
        requiredWeekdays: requiredWeekdays.length > 0 ? requiredWeekdays : undefined,
        excludeJewishIsraeliHolidays,
        mustNotBeFirstDay,
        pairedTemplateId: pairedTemplateId.trim() || undefined,
        pairingMode: pairedTemplateId.trim() ? pairingMode : undefined,
        requiredStayLocation: requiredStayLocation.trim() || undefined,
        preferredPosition: mustNotBeFirstDay && preferredPosition === 'first' ? 'any' : preferredPosition,
        recommendedHotelName: recommendedHotelName.trim() || undefined,
        customDayStartTime: customDayStartTime.trim() || undefined,
        customLastActivityTime: customLastActivityTime.trim() || undefined,
        customDayEndTime: customDayEndTime.trim() || undefined,
        customMinGapMinutes: Number.isFinite(parsedGap) ? parsedGap : undefined,
        customLunchWindowStart: customLunchWindowStart.trim() || undefined,
        customLunchWindowEnd: customLunchWindowEnd.trim() || undefined,
        disableAutoLunch,
        aiRuleNotes: aiRuleNotes.trim() || undefined,
        activities,
        createdAt: editingTemplate?.createdAt || new Date().toISOString(),
      };
      if (editingTemplate) {
        await updateDayTemplate(payload);
      } else {
        await addDayTemplate(payload);
      }
      onSaved?.(payload);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
              Reusable Day Blueprint
            </span>
            <h3 className="text-lg font-extrabold text-slate-900 mt-1">
              {editingTemplate
                ? 'Edit Template Day'
                : seedFromItineraryDay
                ? `Save Day ${seedFromItineraryDay.dayNumber} as Reusable Template Day`
                : 'Create New Template Day'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 uppercase">Template Day Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Jerusalem Old City & Tunnels (No Fri/Sat)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 uppercase">Region / Destination *</label>
              <input
                type="text"
                required
                placeholder="e.g. Jerusalem / Galilee / Tel Aviv"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl text-slate-800 outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 uppercase">Day Theme / Summary</label>
            <input
              type="text"
              placeholder="Brief overview of what happens on this template day..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl text-slate-800 outline-none focus:border-amber-500"
            />
          </div>

          {/* Weekday, Holiday & Position Rules */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            {/* Required Weekday (Must ONLY fall on) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                    Required Day of Week (Must ONLY fall on)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyRequiredPreset([1, 4])}
                    className="px-2.5 py-1 text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    Mon &amp; Thu Only
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRequiredPreset([])}
                    className="px-2 py-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Any Day
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT.map((label, wd) => {
                  const required = requiredWeekdays.includes(wd);
                  return (
                    <button
                      key={`modal-req-${label}`}
                      type="button"
                      onClick={() => toggleRequiredWeekday(wd)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                        required
                          ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="text-[9px] font-semibold opacity-80">
                        {required ? 'REQUIRED' : 'ANY'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                    Weekday Exclusion Rules (Must NOT fall on)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDisallowedPreset([5, 6])}
                    className="px-2.5 py-1 text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg cursor-pointer"
                  >
                    No Fri &amp; Sat (Shabbat)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDisallowedPreset([0])}
                    className="px-2.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                  >
                    No Sunday
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDisallowedPreset([])}
                    className="px-2 py-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT.map((label, wd) => {
                  const blocked = disallowedWeekdays.includes(wd);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleWeekday(wd)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                        blocked
                          ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-amber-400'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="text-[9px] font-semibold opacity-80">
                        {blocked ? 'BLOCKED' : 'OK'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-start gap-2 pt-2 border-t border-slate-200/80 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeJewishIsraeliHolidays}
                onChange={(e) => setExcludeJewishIsraeliHolidays(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-amber-600"
              />
              <span className="text-xs font-bold text-slate-800">
                Cannot fall on Jewish or Israeli national holidays (not including Shabbat)
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase">
                    Preferred Position in Tour
                  </label>
                  <select
                    value={preferredPosition}
                    onChange={(e) => {
                      const val = e.target.value as 'any' | 'first' | 'last';
                      setPreferredPosition(val);
                      if (val === 'first') setMustNotBeFirstDay(false);
                    }}
                    className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-semibold text-slate-800"
                  >
                    <option value="any">Flexible (AI can reorder to avoid clashes)</option>
                    <option value="first" disabled={mustNotBeFirstDay}>
                      Prefer First Day (Arrival)
                    </option>
                    <option value="last">Prefer Last Day (Departure)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mustNotBeFirstDay}
                    onChange={(e) => {
                      setMustNotBeFirstDay(e.target.checked);
                      if (e.target.checked && preferredPosition === 'first') {
                        setPreferredPosition('any');
                      }
                    }}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <span>Must NOT be First Day (Never Day 1)</span>
                </label>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-amber-600" />
                  <span>Recommended Overnight Hotel (Optional)</span>
                </label>
                <input
                  type="text"
                  list="template-hotel-suggestions"
                  placeholder="e.g. The King David Heritage Hotel"
                  value={recommendedHotelName}
                  onChange={(e) => setRecommendedHotelName(e.target.value)}
                  className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
                />
                <datalist id="template-hotel-suggestions">
                  {hotels.map((h) => (
                    <option key={h.id} value={h.name} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
              <div>
                <label className="text-[11px] font-bold text-slate-600 uppercase">
                  Pair With Another Template Day (Optional)
                </label>
                <select
                  value={pairedTemplateId}
                  onChange={(e) => setPairedTemplateId(e.target.value)}
                  className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-semibold text-slate-800"
                >
                  <option value="">-- Not paired with another day --</option>
                  {dayTemplates
                    .filter((t) => t.id !== editingTemplate?.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.destination})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-600 uppercase">
                  Pairing Order
                </label>
                <select
                  value={pairingMode}
                  disabled={!pairedTemplateId}
                  onChange={(e) => setPairingMode(e.target.value as any)}
                  className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 disabled:opacity-45"
                >
                  <option value="adjacent_either">Either Immediately Before or Right After</option>
                  <option value="immediately_before">Must Immediately Precede Partner Day</option>
                  <option value="immediately_after">Must Come Right After Partner Day</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-600" />
                  <span>Only When Staying In (Base City Rule — Optional)</span>
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { label: 'Flexible / Any Stay', val: '' },
                    { label: 'Jerusalem', val: 'Jerusalem' },
                    { label: 'Tel Aviv', val: 'Tel Aviv' },
                    { label: 'Galilee', val: 'Galilee' },
                    { label: 'Dead Sea', val: 'Dead Sea' },
                  ].map((chip) => {
                    const active =
                      requiredStayLocation.trim().toLowerCase() === chip.val.toLowerCase();
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setRequiredStayLocation(chip.val)}
                        className={`px-2 py-0.5 text-[10px] font-bold rounded-md border cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-amber-400 border-slate-900'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="text"
                placeholder="e.g. Jerusalem (AI will only schedule this day when the group stays overnight in this city)"
                value={requiredStayLocation}
                onChange={(e) => setRequiredStayLocation(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold outline-none focus:border-amber-500"
              />
            </div>

            {/* Day-Level Timing, Gap & AI Instructions Overrides */}
            <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Day Timing, Lunch &amp; Gap Overrides (Optional)</span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disableAutoLunch}
                    onChange={(e) => setDisableAutoLunch(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <span>Skip Auto-Lunch Slot on This Day</span>
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase">First Activity</label>
                  <input
                    type="time"
                    value={customDayStartTime}
                    onChange={(e) => setCustomDayStartTime(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase">Last Activity</label>
                  <input
                    type="time"
                    value={customLastActivityTime}
                    onChange={(e) => setCustomLastActivityTime(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Day Ends</label>
                  <input
                    type="time"
                    value={customDayEndTime}
                    onChange={(e) => setCustomDayEndTime(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Min Gap (m)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    step={5}
                    placeholder="Default"
                    value={customMinGapMinutes}
                    onChange={(e) => setCustomMinGapMinutes(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Lunch From</label>
                  <input
                    type="time"
                    disabled={disableAutoLunch}
                    value={customLunchWindowStart}
                    onChange={(e) => setCustomLunchWindowStart(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Lunch Until</label>
                  <input
                    type="time"
                    disabled={disableAutoLunch}
                    value={customLunchWindowEnd}
                    onChange={(e) => setCustomLunchWindowEnd(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg font-mono disabled:opacity-40"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase">
                  AI Scheduling Instructions for This Day (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Depart hotel at 07:30 for Masada cable car before heat; keep afternoon light..."
                  value={aiRuleNotes}
                  onChange={(e) => setAiRuleNotes(e.target.value)}
                  className="w-full mt-0.5 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          {/* Activities List inside Template */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                Planned Activities &amp; Lone Providers ({activities.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Link Lone Providers / Guides here so AI scans and avoids clashes automatically
              </span>
            </div>

            {activities.length === 0 ? (
              <div className="p-4 border border-dashed border-slate-300 rounded-2xl text-center text-xs text-slate-500">
                No activities added yet. Add from your Activity Library or create custom activities below.
              </div>
            ) : (
              <div className="space-y-2">
                {activities.map((act, idx) => {
                  const sup = act.supplierId
                    ? suppliers.find((s) => s.id === act.supplierId)
                    : undefined;
                  const isExclusive = Boolean(sup && (sup.isLoneProvider || sup.category === 'Guide'));
                  return (
                    <div
                      key={act.id}
                      className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-900">{act.title}</span>
                          {act.isLunch && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <Utensils className="w-2.5 h-2.5" />
                              Lunch Slot
                            </span>
                          )}
                          {act.positionRule && act.positionRule !== 'none' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-300">
                              {getActivityPositionRuleLabel(act.positionRule)}
                            </span>
                          )}
                          {sup && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                isExclusive
                                  ? 'bg-purple-50 text-purple-900 border-purple-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {isExclusive ? '★ Lone Provider / Guide: ' : 'Supplier: '}
                              {sup.name}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {act.durationHours}h
                            {act.preferredStartTime ? ` (pref ${act.preferredStartTime})` : ''}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {act.location}
                          </span>
                          {!act.isLunch && (
                            <select
                              value={act.positionRule || 'none'}
                              onChange={(e) => {
                                const val = e.target.value as TemplateActivityPositionRule;
                                setActivities((prev) =>
                                  prev.map((a) =>
                                    a.id === act.id
                                      ? { ...a, positionRule: val !== 'none' ? val : undefined }
                                      : a
                                  )
                                );
                              }}
                              className="px-2 py-0.5 text-[11px] bg-white border border-slate-300 rounded-md font-semibold text-slate-700"
                            >
                              {ACTIVITY_POSITION_RULE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.value === 'none' ? 'Position: None (Flexible)' : opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveActivity(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveActivity(idx, 1)}
                          disabled={idx === activities.length - 1}
                          className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivities((prev) => prev.filter((a) => a.id !== act.id))
                          }
                          className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Remove Activity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Activity Sub-form */}
            <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-2xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-amber-950 uppercase flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Add Activity to Template</span>
                </span>
                <select
                  value={catalogPickId}
                  onChange={(e) => handleSelectCatalog(e.target.value)}
                  className="px-2.5 py-1 text-[11px] bg-white border border-amber-300 rounded-lg font-semibold text-slate-800 max-w-xs"
                >
                  <option value="">-- Prefill from Activity Catalog --</option>
                  {activityCatalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.durationHours}h)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Activity title..."
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-semibold outline-none"
                />
                <input
                  type="text"
                  placeholder="Location"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Duration (hrs)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="12"
                    value={newDurationHours}
                    onChange={(e) => setNewDurationHours(Number(e.target.value))}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Pref Start (Opt)</label>
                  <input
                    type="time"
                    value={newPreferredStart}
                    onChange={(e) => setNewPreferredStart(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">
                    Linked Supplier / Lone Provider
                  </label>
                  <select
                    value={newSupplierId}
                    onChange={(e) => setNewSupplierId(e.target.value)}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg font-medium"
                  >
                    <option value="">-- No Specific Supplier --</option>
                    {sortedSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.isLoneProvider || s.category === 'Guide' ? '★ ' : ''}
                        {s.name} ({s.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase">
                    Activity Position Rule
                  </label>
                  <select
                    value={newPositionRule}
                    disabled={newIsLunch}
                    onChange={(e) => setNewPositionRule(e.target.value as TemplateActivityPositionRule)}
                    className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg font-medium disabled:opacity-40"
                  >
                    {ACTIVITY_POSITION_RULE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-3">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIsLunch}
                      onChange={(e) => {
                        setNewIsLunch(e.target.checked);
                        if (e.target.checked) setNewPositionRule('none');
                      }}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Lunch / Midday Dining Slot</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIsFixedTime}
                      disabled={!newPreferredStart.trim()}
                      onChange={(e) => setNewIsFixedTime(e.target.checked)}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 disabled:opacity-40"
                    />
                    <span>Lock Preferred Start Time</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleAddActivity}
                  disabled={!newTitle.trim()}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Add Activity</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !name.trim()}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 text-amber-400" />
              <span>{isSaving ? 'Saving...' : 'Save Template Day'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
