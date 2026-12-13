import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  Check,
  Clock,
  MapPin,
  ArrowUp,
  ArrowDown,
  Search,
  Wand2,
  Utensils,
  Lock,
  Building2,
  CalendarOff,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CurrencyCode,
  DayTemplate,
  TemplateActivityPositionRule,
  TemplateDayActivity,
} from '../../types';
import {
  ACTIVITY_POSITION_RULE_OPTIONS,
  WEEKDAY_SHORT,
  getExclusiveSupplierIdsForTemplate,
} from '../../utils/aiItineraryScheduler';
import { getGuideSortedSuppliers } from '../../utils/guideAvailability';

interface TemplateDaysBackendManagerProps {
  defaultDestination?: string;
  onLaunchAiBuilder?: (preselectedTemplateIds?: string[]) => void;
}

const COMMON_STAY_CITIES = ['Jerusalem', 'Tel Aviv', 'Galilee', 'Dead Sea', 'Eilat', 'Amalfi Coast', 'Rome'];

export const TemplateDaysBackendManager: React.FC<TemplateDaysBackendManagerProps> = ({
  defaultDestination = '',
  onLaunchAiBuilder,
}) => {
  const {
    dayTemplates,
    addDayTemplate,
    updateDayTemplate,
    deleteDayTemplate,
    suppliers,
    hotels,
    activityCatalog,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [stayFilter, setStayFilter] = useState<string>('ALL');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    () => dayTemplates[0]?.id || null
  );
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);

  // Form state for active template being edited or created
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [requiredStayLocation, setRequiredStayLocation] = useState('');
  const [recommendedHotelName, setRecommendedHotelName] = useState('');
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
  const [customMinGapMinutes, setCustomMinGapMinutes] = useState('');
  const [customLunchWindowStart, setCustomLunchWindowStart] = useState('');
  const [customLunchWindowEnd, setCustomLunchWindowEnd] = useState('');
  const [disableAutoLunch, setDisableAutoLunch] = useState(false);
  const [aiRuleNotes, setAiRuleNotes] = useState('');
  const [activities, setActivities] = useState<TemplateDayActivity[]>([]);

  // Quick activity composer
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
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedSuppliers = useMemo(() => getGuideSortedSuppliers(suppliers), [suppliers]);
  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  const uniqueStayCities = useMemo(() => {
    const set = new Set<string>();
    dayTemplates.forEach((t) => {
      if (t.requiredStayLocation?.trim()) set.add(t.requiredStayLocation.trim());
    });
    return Array.from(set).sort();
  }, [dayTemplates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dayTemplates.filter((tpl) => {
      if (stayFilter !== 'ALL') {
        if (stayFilter === 'FLEXIBLE' && tpl.requiredStayLocation?.trim()) return false;
        if (
          stayFilter !== 'FLEXIBLE' &&
          (tpl.requiredStayLocation || '').trim().toLowerCase() !== stayFilter.toLowerCase()
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.destination.toLowerCase().includes(q) ||
        tpl.summary.toLowerCase().includes(q) ||
        (tpl.requiredStayLocation || '').toLowerCase().includes(q) ||
        (tpl.aiRuleNotes || '').toLowerCase().includes(q)
      );
    });
  }, [dayTemplates, searchQuery, stayFilter]);

  const activeTemplate = useMemo(
    () => (!isCreatingNew && selectedTemplateId ? dayTemplates.find((t) => t.id === selectedTemplateId) || null : null),
    [isCreatingNew, selectedTemplateId, dayTemplates]
  );

  const loadTemplateIntoForm = (tpl: DayTemplate | null) => {
    if (tpl) {
      setName(tpl.name || '');
      setDestination(tpl.destination || '');
      setSummary(tpl.summary || '');
      setDescription(tpl.description || '');
      setRequiredStayLocation(tpl.requiredStayLocation || '');
      setRecommendedHotelName(tpl.recommendedHotelName || '');
      setDisallowedWeekdays(tpl.disallowedWeekdays || []);
      setRequiredWeekdays(tpl.requiredWeekdays || []);
      setExcludeJewishIsraeliHolidays(Boolean(tpl.excludeJewishIsraeliHolidays));
      setMustNotBeFirstDay(Boolean(tpl.mustNotBeFirstDay));
      setPairedTemplateId(tpl.pairedTemplateId || '');
      setPairingMode(tpl.pairingMode || 'adjacent_either');
      setPreferredPosition(tpl.mustNotBeFirstDay && tpl.preferredPosition === 'first' ? 'any' : (tpl.preferredPosition || 'any'));
      setCustomDayStartTime(tpl.customDayStartTime || '');
      setCustomLastActivityTime(tpl.customLastActivityTime || '');
      setCustomDayEndTime(tpl.customDayEndTime || '');
      setCustomMinGapMinutes(
        tpl.customMinGapMinutes !== undefined ? String(tpl.customMinGapMinutes) : ''
      );
      setCustomLunchWindowStart(tpl.customLunchWindowStart || '');
      setCustomLunchWindowEnd(tpl.customLunchWindowEnd || '');
      setDisableAutoLunch(Boolean(tpl.disableAutoLunch));
      setAiRuleNotes(tpl.aiRuleNotes || '');
      setActivities(tpl.activities || []);
    } else {
      setName('');
      setDestination(defaultDestination || '');
      setSummary('');
      setDescription('');
      setRequiredStayLocation('');
      setRecommendedHotelName('');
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
  };

  useEffect(() => {
    if (isCreatingNew) {
      loadTemplateIntoForm(null);
      return;
    }
    if (selectedTemplateId) {
      const found = dayTemplates.find((t) => t.id === selectedTemplateId);
      if (found) {
        loadTemplateIntoForm(found);
        return;
      }
    }
    if (dayTemplates.length > 0 && !selectedTemplateId) {
      setSelectedTemplateId(dayTemplates[0].id);
      loadTemplateIntoForm(dayTemplates[0]);
    }
  }, [selectedTemplateId, isCreatingNew]);

  const handleStartNewTemplate = () => {
    setIsCreatingNew(true);
    setSelectedTemplateId(null);
    setSaveFeedback(null);
    loadTemplateIntoForm(null);
  };

  const handleSelectTemplate = (tpl: DayTemplate) => {
    setIsCreatingNew(false);
    setSelectedTemplateId(tpl.id);
    setSaveFeedback(null);
    loadTemplateIntoForm(tpl);
  };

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

  const updateActivityField = (actId: string, patch: Partial<TemplateDayActivity>) => {
    setActivities((prev) => prev.map((a) => (a.id === actId ? { ...a, ...patch } : a)));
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

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    setSaveFeedback(null);
    try {
      const parsedGap = customMinGapMinutes.trim() !== '' ? Number(customMinGapMinutes) : undefined;
      const newId = activeTemplate?.id || `tpl-day-${Date.now()}`;
      const payload: DayTemplate = {
        id: newId,
        name: name.trim(),
        destination: destination.trim() || 'Custom Region',
        requiredStayLocation: requiredStayLocation.trim() || undefined,
        summary: summary.trim() || name.trim(),
        description: description.trim() || undefined,
        disallowedWeekdays,
        requiredWeekdays: requiredWeekdays.length > 0 ? requiredWeekdays : undefined,
        excludeJewishIsraeliHolidays,
        mustNotBeFirstDay,
        pairedTemplateId: pairedTemplateId.trim() || undefined,
        pairingMode: pairedTemplateId.trim() ? pairingMode : undefined,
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
        createdAt: activeTemplate?.createdAt || new Date().toISOString(),
      };

      if (activeTemplate) {
        await updateDayTemplate(payload);
        setSaveFeedback(`Updated "${payload.name}" — rules synced to AI Itinerary Designer.`);
      } else {
        await addDayTemplate(payload);
        setIsCreatingNew(false);
        setSelectedTemplateId(payload.id);
        setSaveFeedback(`Created "${payload.name}" — ready for selection in AI Itinerary Designer.`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateTemplate = async (tpl: DayTemplate) => {
    const copy: DayTemplate = {
      ...tpl,
      id: `tpl-day-${Date.now()}`,
      name: `${tpl.name} (Copy)`,
      createdAt: new Date().toISOString(),
      activities: (tpl.activities || []).map((a, idx) => ({
        ...a,
        id: `tact-${Date.now()}-${idx}`,
      })),
    };
    await addDayTemplate(copy);
    setIsCreatingNew(false);
    setSelectedTemplateId(copy.id);
    loadTemplateIntoForm(copy);
    setSaveFeedback(`Duplicated template as "${copy.name}".`);
  };

  const handleDeleteTemplate = async (id: string) => {
    await deleteDayTemplate(id);
    setConfirmDeleteId(null);
    if (selectedTemplateId === id) {
      const remaining = dayTemplates.filter((t) => t.id !== id);
      if (remaining.length > 0) {
        setSelectedTemplateId(remaining[0].id);
        loadTemplateIntoForm(remaining[0]);
      } else {
        setSelectedTemplateId(null);
        setIsCreatingNew(true);
        loadTemplateIntoForm(null);
      }
    }
  };

  const activeExclusiveSupplierNames = useMemo(() => {
    const ids = new Set<string>();
    activities.forEach((a) => {
      if (!a.supplierId) return;
      const sup = supplierMap.get(a.supplierId);
      if (sup && (sup.isLoneProvider || sup.category === 'Guide')) {
        ids.add(sup.name);
      }
    });
    return Array.from(ids);
  }, [activities, supplierMap]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Studio Top Bar */}
      <div className="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white">
            AI Builder Rules &amp; Backend
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Build reusable day blueprints with stay-city constraints, weekday blocks, meal/timing overrides, and Lone Provider links. Rules configured here are automatically enforced when selected in the AI Builder.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleStartNewTemplate}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-amber-600" />
            <span>New Template Day</span>
          </button>
          {onLaunchAiBuilder && (
            <button
              type="button"
              onClick={() =>
                onLaunchAiBuilder(activeTemplate ? [activeTemplate.id] : undefined)
              }
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{activeTemplate ? 'Open AI Builder with Selected' : 'Open AI Builder'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Master-Detail Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[680px]">
        {/* Left Sidebar: Saved Template Days Library */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 flex flex-col">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search template days, cities, or rules..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-amber-500 text-slate-900"
              />
            </div>

            {/* Stay-Location Segmented Filter */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setStayFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  stayFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                All ({dayTemplates.length})
              </button>
              <button
                type="button"
                onClick={() => setStayFilter('FLEXIBLE')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  stayFilter === 'FLEXIBLE'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Any Stay
              </button>
              {uniqueStayCities.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setStayFilter(city)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    stayFilter.toLowerCase() === city.toLowerCase()
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {city}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80 max-h-[680px]">
            {filteredTemplates.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-xs text-slate-500">
                  No template days match your current filter.
                </p>
                <button
                  type="button"
                  onClick={handleStartNewTemplate}
                  className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Create Template Day
                </button>
              </div>
            ) : (
              filteredTemplates.map((tpl) => {
                const isSelected = !isCreatingNew && selectedTemplateId === tpl.id;
                const exclIds = getExclusiveSupplierIdsForTemplate(tpl, suppliers);
                const requiredLabels = (tpl.requiredWeekdays || []).map((d) => WEEKDAY_SHORT[d]);
                const blockedLabels = (tpl.disallowedWeekdays || []).map((d) => WEEKDAY_SHORT[d]);

                return (
                  <div
                    key={tpl.id}
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-white ring-1 ring-inset ring-amber-400' : 'hover:bg-white/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {tpl.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                          <span className="font-medium text-slate-700">{tpl.destination}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{tpl.activities?.length || 0} activities</span>
                          {tpl.requiredStayLocation && (
                            <>
                              <span aria-hidden="true">&middot;</span>
                              <span className="text-sky-800 font-semibold">
                                Stay: {tpl.requiredStayLocation}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] pt-0.5">
                          {requiredLabels.length > 0 && (
                            <span className="text-emerald-700 font-semibold">
                              Must be: {requiredLabels.join('/')}
                            </span>
                          )}
                          {blockedLabels.length > 0 && (
                            <span className="text-rose-700 font-medium">
                              Blocked: {blockedLabels.join(', ')}
                            </span>
                          )}
                          {tpl.excludeJewishIsraeliHolidays && (
                            <span className="text-indigo-700 font-medium">No Holidays</span>
                          )}
                          {tpl.mustNotBeFirstDay && (
                            <span className="text-rose-700 font-semibold">Not Day 1</span>
                          )}
                          {tpl.pairedTemplateId && (
                            <span className="text-sky-700 font-semibold">Paired</span>
                          )}
                          {exclIds.length > 0 && (
                            <span className="text-purple-800 font-medium">
                              {exclIds.length} Lone Provider{exclIds.length > 1 ? 's' : ''}
                            </span>
                          )}
                          {(tpl.customDayStartTime ||
                            tpl.customLastActivityTime ||
                            tpl.customMinGapMinutes !== undefined ||
                            tpl.disableAutoLunch ||
                            tpl.aiRuleNotes) && (
                            <span className="text-amber-700 font-medium">Custom AI Rules</span>
                          )}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleDuplicateTemplate(tpl)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                          title="Duplicate Template Day"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === tpl.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            className="px-2 py-1 text-[10px] font-bold bg-rose-600 text-white rounded cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tpl.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete Template Day"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Workspace: Full Template & Rules Configuration */}
        <div className="lg:col-span-8 p-6 bg-white">
          <form onSubmit={handleSaveTemplate} className="space-y-6">
            {/* Header & Save Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  {isCreatingNew
                    ? 'Creating New Reusable Template Day'
                    : `Editing Template Day · ${activeTemplate?.activities?.length || 0} activities`}
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  {name.trim() || 'Untitled Template Day'}
                </h3>
              </div>

              <div className="flex items-center gap-2.5">
                {saveFeedback && (
                  <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{saveFeedback}</span>
                  </span>
                )}
                <button
                  type="submit"
                  disabled={isSaving || !name.trim()}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isSaving ? 'Saving...' : 'Save Template & Rules'}</span>
                </button>
              </div>
            </div>

            {/* Section 1: Core Blueprint Identity */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Template Day Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jerusalem Old City & Western Wall Tunnels"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold text-slate-900 outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Primary Region / Destination *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jerusalem / Galilee / Tel Aviv"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Day Summary
                  </label>
                  <input
                    type="text"
                    placeholder="Brief client-facing overview of this day's theme..."
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Recommended Overnight Hotel (Optional)</span>
                  </label>
                  <input
                    type="text"
                    list="backend-hotel-suggestions"
                    placeholder="e.g. The King David Heritage Hotel"
                    value={recommendedHotelName}
                    onChange={(e) => setRecommendedHotelName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 outline-none focus:border-amber-500"
                  />
                  <datalist id="backend-hotel-suggestions">
                    {hotels.map((h) => (
                      <option key={h.id} value={h.name} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            <hr className="border-slate-200" />

            {/* Section 2: Stay-Location & Weekday Scheduling Rules */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <CalendarOff className="w-4 h-4 text-slate-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  Placement, Overnight Stay &amp; Weekday Rules
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-600" />
                    <span>Only When Staying In (Base City Rule)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Leave blank for any stay, or e.g. Jerusalem"
                    value={requiredStayLocation}
                    onChange={(e) => setRequiredStayLocation(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-medium text-slate-900 outline-none focus:border-amber-500"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setRequiredStayLocation('')}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                        !requiredStayLocation.trim()
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Any Stay
                    </button>
                    {COMMON_STAY_CITIES.map((city) => {
                      const active =
                        requiredStayLocation.trim().toLowerCase() === city.toLowerCase();
                      return (
                        <button
                          key={city}
                          type="button"
                          onClick={() => setRequiredStayLocation(city)}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-amber-400 border-slate-900'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {city}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Preferred Position in Tour
                    </label>
                    <select
                      value={preferredPosition}
                      onChange={(e) => {
                        const val = e.target.value as 'any' | 'first' | 'last';
                        setPreferredPosition(val);
                        if (val === 'first') setMustNotBeFirstDay(false);
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800 outline-none focus:border-amber-500"
                    >
                      <option value="any">Flexible (AI can reorder freely around clashes)</option>
                      <option value="first" disabled={mustNotBeFirstDay}>
                        Prefer First Day (Arrival)
                      </option>
                      <option value="last">Prefer Last Day (Departure)</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer pt-0.5">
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
                    <span>Must NOT be First Day (Never schedule on Day 1)</span>
                  </label>
                </div>
              </div>

              {/* Day Pairing Rule */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pair With Another Template Day (Optional)
                  </label>
                  <select
                    value={pairedTemplateId}
                    onChange={(e) => setPairedTemplateId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800 outline-none focus:border-amber-500"
                  >
                    <option value="">-- Not paired with another day --</option>
                    {dayTemplates
                      .filter((t) => t.id !== activeTemplate?.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.destination})
                        </option>
                      ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Requires this template day to sit directly next to the selected partner day.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pairing Sequence Order
                  </label>
                  <select
                    value={pairingMode}
                    disabled={!pairedTemplateId}
                    onChange={(e) => setPairingMode(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800 outline-none focus:border-amber-500 disabled:opacity-45"
                  >
                    <option value="adjacent_either">
                      Either Immediately Before or Right After
                    </option>
                    <option value="immediately_before">
                      Must Immediately Precede Partner Day
                    </option>
                    <option value="immediately_after">
                      Must Come Right After Partner Day
                    </option>
                  </select>
                </div>
              </div>

              {/* Required Weekday Rule (Must fall ONLY on) */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-slate-700">
                      Required Day of Week (Must ONLY fall on)
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Leave unselected to allow any permitted weekday, or lock this template to specific day(s).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyRequiredPreset([1, 4])}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md cursor-pointer"
                    >
                      Mon &amp; Thu Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRequiredPreset([0])}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md cursor-pointer"
                    >
                      Sun Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyRequiredPreset([])}
                      className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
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
                        key={`req-${label}`}
                        type="button"
                        onClick={() => toggleRequiredWeekday(wd)}
                        className={`py-2 px-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                          required
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        <span>{label}</span>
                        <span className="text-[10px] font-medium opacity-85">
                          {required ? 'Required' : 'Optional'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Weekday Exclusions */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Weekday Exclusions (Must NOT fall on)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyDisallowedPreset([5, 6])}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-md cursor-pointer"
                    >
                      No Fri &amp; Sat (Shabbat)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDisallowedPreset([6])}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-md cursor-pointer"
                    >
                      No Saturday
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDisallowedPreset([0])}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-md cursor-pointer"
                    >
                      No Sunday
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDisallowedPreset([])}
                      className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Allow All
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
                        className={`py-2 px-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                          blocked
                            ? 'bg-rose-600 text-white border-rose-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-amber-400'
                        }`}
                      >
                        <span>{label}</span>
                        <span className="text-[10px] font-medium opacity-85">
                          {blocked ? 'Blocked' : 'Allowed'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Jewish & Israeli Holiday Exclusion */}
              <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeJewishIsraeliHolidays}
                  onChange={(e) => setExcludeJewishIsraeliHolidays(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-amber-600"
                />
                <div>
                  <span className="block text-xs font-bold text-slate-900">
                    Cannot fall on Jewish or Israeli national holidays (not including Shabbat)
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    Excludes Rosh Hashanah, Yom Kippur, Sukkot, Pesach, Shavuot, Purim, Tisha B&apos;Av, Yom HaShoah, Yom HaZikaron, Yom HaAtzmaut &amp; Yom Yerushalayim.
                  </span>
                </div>
              </label>
            </div>

            <hr className="border-slate-200" />

            {/* Section 3: Timing, Lunch, Gaps & AI Instructions */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-slate-700" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Timing, Lunch Window &amp; Gap Rules (Overrides Global AI Defaults When Set)
                  </h4>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disableAutoLunch}
                    onChange={(e) => setDisableAutoLunch(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <span>Skip Forced Lunch Slot on This Day</span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Time of First Activity
                  </label>
                  <input
                    type="time"
                    value={customDayStartTime}
                    onChange={(e) => setCustomDayStartTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Time of Last Activity
                  </label>
                  <input
                    type="time"
                    value={customLastActivityTime}
                    onChange={(e) => setCustomLastActivityTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Day End Time
                  </label>
                  <input
                    type="time"
                    value={customDayEndTime}
                    onChange={(e) => setCustomDayEndTime(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Min Gap (mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    step={5}
                    placeholder="Global default"
                    value={customMinGapMinutes}
                    onChange={(e) => setCustomMinGapMinutes(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Lunch Earliest
                  </label>
                  <input
                    type="time"
                    disabled={disableAutoLunch}
                    value={customLunchWindowStart}
                    onChange={(e) => setCustomLunchWindowStart(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Lunch Latest
                  </label>
                  <input
                    type="time"
                    disabled={disableAutoLunch}
                    value={customLunchWindowEnd}
                    onChange={(e) => setCustomLunchWindowEnd(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums disabled:opacity-40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  AI Builder Operational Rule Notes for This Day (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Avoid scheduling during peak midday heat; ensure VIP tunnels security checkpoint buffer; if Shabbat precedes this day, confirm museum opening hours..."
                  value={aiRuleNotes}
                  onChange={(e) => setAiRuleNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <hr className="border-slate-200" />

            {/* Section 4: Planned Activities & Lone Provider Links */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Template Activities &amp; Lone Providers ({activities.length})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Link Lone Providers / Guides below — when this day is picked in AI Builder, conflicting dates are scanned and avoided automatically.
                  </p>
                </div>
                {activeExclusiveSupplierNames.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-900">
                    <Lock className="w-3.5 h-3.5 text-purple-700" />
                    <span>Clash-Scanned: {activeExclusiveSupplierNames.join(', ')}</span>
                  </div>
                )}
              </div>

              {activities.length === 0 ? (
                <div className="p-6 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                  No activities in this template day yet. Add from your Activity Catalog or create one below.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {activities.map((act, idx) => {
                    const sup = act.supplierId ? supplierMap.get(act.supplierId) : undefined;
                    const isExclusive = Boolean(
                      sup && (sup.isLoneProvider || sup.category === 'Guide')
                    );

                    return (
                      <div key={act.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                            <div className="sm:col-span-5">
                              <input
                                type="text"
                                value={act.title}
                                onChange={(e) =>
                                  updateActivityField(act.id, { title: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-900 border border-slate-200 rounded-md focus:border-amber-500 outline-none"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <input
                                type="text"
                                value={act.location}
                                onChange={(e) =>
                                  updateActivityField(act.id, { location: e.target.value })
                                }
                                placeholder="Location"
                                className="w-full px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200 rounded-md focus:border-amber-500 outline-none"
                              />
                            </div>
                            <div className="sm:col-span-2 flex items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                min="0.5"
                                max="12"
                                value={act.durationHours}
                                onChange={(e) =>
                                  updateActivityField(act.id, {
                                    durationHours: Math.max(0.5, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                              />
                              <span className="text-[11px] text-slate-500 shrink-0">hrs</span>
                            </div>
                            <div className="sm:col-span-2">
                              <input
                                type="time"
                                value={act.preferredStartTime || ''}
                                onChange={(e) =>
                                  updateActivityField(act.id, {
                                    preferredStartTime: e.target.value || undefined,
                                  })
                                }
                                title="Preferred start time"
                                className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => moveActivity(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveActivity(idx, 1)}
                              disabled={idx === activities.length - 1}
                              className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setActivities((prev) => prev.filter((a) => a.id !== act.id))
                              }
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove Activity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 text-[11px]">
                          <div className="flex flex-wrap items-center gap-3">
                            <select
                              value={act.supplierId || ''}
                              onChange={(e) =>
                                updateActivityField(act.id, {
                                  supplierId: e.target.value || undefined,
                                })
                              }
                              className={`px-2.5 py-1 text-[11px] border rounded-md font-medium bg-white ${
                                isExclusive
                                  ? 'border-purple-300 text-purple-900'
                                  : 'border-slate-200 text-slate-700'
                              }`}
                            >
                              <option value="">-- No Specific Supplier --</option>
                              {sortedSuppliers.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.isLoneProvider || s.category === 'Guide' ? '★ ' : ''}
                                  {s.name} ({s.category})
                                </option>
                              ))}
                            </select>

                            <select
                              value={act.positionRule || 'none'}
                              disabled={Boolean(act.isLunch)}
                              onChange={(e) => {
                                const val = e.target.value as TemplateActivityPositionRule;
                                updateActivityField(act.id, {
                                  positionRule: val !== 'none' ? val : undefined,
                                });
                              }}
                              title="Activity order placement rule inside this day"
                              className={`px-2.5 py-1 text-[11px] border rounded-md font-medium bg-white disabled:opacity-40 ${
                                act.positionRule && act.positionRule !== 'none'
                                  ? 'border-amber-400 text-amber-900 bg-amber-50'
                                  : 'border-slate-200 text-slate-700'
                              }`}
                            >
                              {ACTIVITY_POSITION_RULE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.value === 'none' ? 'Position: None (Flexible)' : opt.label}
                                </option>
                              ))}
                            </select>

                            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(act.isLunch)}
                                onChange={(e) =>
                                  updateActivityField(act.id, {
                                    isLunch: e.target.checked,
                                    positionRule: e.target.checked ? undefined : act.positionRule,
                                    category: e.target.checked ? 'Dining' : act.category,
                                  })
                                }
                                className="rounded border-slate-300 text-amber-600"
                              />
                              <Utensils className="w-3 h-3 text-emerald-700" />
                              <span>Lunch Slot</span>
                            </label>

                            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(act.isFixedTime)}
                                disabled={!act.preferredStartTime}
                                onChange={(e) =>
                                  updateActivityField(act.id, { isFixedTime: e.target.checked })
                                }
                                className="rounded border-slate-300 text-amber-600 disabled:opacity-40"
                              />
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Lock Start Time</span>
                            </label>
                          </div>

                          <span className="text-slate-400 font-mono tabular-nums">
                            #{idx + 1}{act.category ? ` · ${act.category}` : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add New Activity Bar */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>Add Activity to Template Day</span>
                  </span>
                  <select
                    value={catalogPickId}
                    onChange={(e) => handleSelectCatalog(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-800 max-w-xs"
                  >
                    <option value="">-- Prefill from Activity Library --</option>
                    {activityCatalog.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.durationHours}h)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Activity title..."
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="sm:col-span-2 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    placeholder="Location"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      Duration (hrs)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="12"
                      value={newDurationHours}
                      onChange={(e) => setNewDurationHours(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      Pref Start (Opt)
                    </label>
                    <input
                      type="time"
                      value={newPreferredStart}
                      onChange={(e) => setNewPreferredStart(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      Supplier / Lone Provider
                    </label>
                    <select
                      value={newSupplierId}
                      onChange={(e) => setNewSupplierId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      Activity Position Rule inside Day
                    </label>
                    <select
                      value={newPositionRule}
                      disabled={newIsLunch}
                      onChange={(e) => setNewPositionRule(e.target.value as TemplateActivityPositionRule)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium disabled:opacity-40"
                    >
                      {ACTIVITY_POSITION_RULE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-4">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newIsLunch}
                        onChange={(e) => {
                          setNewIsLunch(e.target.checked);
                          if (e.target.checked) setNewPositionRule('none');
                        }}
                        className="rounded border-slate-300 text-amber-600"
                      />
                      <span>Lunch / Midday Dining Slot</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newIsFixedTime}
                        disabled={!newPreferredStart.trim()}
                        onChange={(e) => setNewIsFixedTime(e.target.checked)}
                        className="rounded border-slate-300 text-amber-600 disabled:opacity-40"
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
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Add Activity</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
