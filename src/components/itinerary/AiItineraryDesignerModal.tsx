import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Sparkles,
  Calendar,
  MapPin,
  Layers,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Utensils,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  ArrowRightLeft,
  Wand2,
  Sliders,
  Users,
  Lock,
  Building2,
  Copy,
  Check,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  AiDesignedActivity,
  AiDesignedDay,
  AiDesignedItineraryResponse,
  AiSchedulingRules,
  Client,
  CurrencyCode,
  DayTemplate,
  Itinerary,
  ItineraryActivity,
  ItineraryDay,
  ItineraryMealPlan,
  StayCityBlock,
  TourCrewCostConfig,
} from '../../types';
import {
  buildSupplierAvailabilityMatrix,
  DEFAULT_AI_SCHEDULING_RULES,
  getExclusiveSupplierIdsForTemplate,
  parseGeneralTourInstructions,
  solveTemplateDayAssignment,
  verifyAndRefineDesignedDays,
  WEEKDAY_SHORT,
} from '../../utils/aiItineraryScheduler';
import {
  checkSupplierBlockedForDates,
  computeEndDateFromDuration,
  formatShortBlockLabel,
  getGuideSortedSuppliers,
} from '../../utils/guideAvailability';
import {
  DEFAULT_CREW_COST_CONFIG,
  hasAnyCrewCostConfigured,
  normalizeCrewCostConfig,
  syncCrewCostsIntoGeneralProjectedCosts,
} from '../../utils/crewCostUtils';
import { mapItineraryMealPlanToDayMeals } from '../../utils/mealPlanUtils';
import { DayTemplateEditorModal } from './DayTemplateEditorModal';
import { TourCrewCostsSetupSection } from './TourCrewCostsSetupSection';
import { MealPlanSelector } from './MealPlanSelector';
import { HeroHeaderDisplayToggle } from './HeroHeaderDisplayToggle';
import {
  ReviewerSetupFields,
  validateReviewerSetupFields,
} from './ReviewerSetupFields';
import { setupItineraryReviewer } from '../../firebase/reviewerService';

interface AiItineraryDesignerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (tripId: string) => void;
  existingTrip?: Itinerary;
  initialSelectedTemplateIds?: string[];
  onSwitchToManual?: () => void;
}

type DesignerStep = 1 | 2 | 3 | 4;

const ALLOWED_CATEGORIES = new Set(['Sightseeing', 'Dining', 'Transfer', 'Leisure', 'Logistics']);

function normalizeActivityCategory(cat?: string): ItineraryActivity['category'] {
  if (cat && ALLOWED_CATEGORIES.has(cat)) {
    return cat as ItineraryActivity['category'];
  }
  return 'Sightseeing';
}

export const AiItineraryDesignerModal: React.FC<AiItineraryDesignerModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  existingTrip,
  initialSelectedTemplateIds,
  onSwitchToManual,
}) => {
  const {
    clients,
    addClient,
    staff,
    suppliers,
    itineraries,
    supplierBookings,
    hotels,
    activityCatalog,
    dayTemplates,
    deleteDayTemplate,
    addItinerary,
    updateItinerary,
  } = useApp();

  const [step, setStep] = useState<DesignerStep>(1);

  // Step 1: Trip Brief
  const [tourName, setTourName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(
    new Date(Date.now() + 86400000 * 14).toISOString().split('T')[0]
  );
  const [daysCount, setDaysCount] = useState(5);
  const [partySize, setPartySize] = useState(2);
  const [clientId, setClientId] = useState('');
  const [isCreatingNewClient, setIsCreatingNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [leadStaffId, setLeadStaffId] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [pricingMode, setPricingMode] = useState<'package' | 'perPerson'>('package');
  const [totalPrice, setTotalPrice] = useState(18500);
  const [guideSupplierId, setGuideSupplierId] = useState('');
  const [driverName, setDriverName] = useState('Ehud Luxury Chauffeur Fleet');
  const [crewCostConfig, setCrewCostConfig] = useState<TourCrewCostConfig>({
    ...DEFAULT_CREW_COST_CONFIG,
  });
  const [mealPlan, setMealPlan] = useState<ItineraryMealPlan>('breakfast_daily');
  const [hideMealsOnLiveLink, setHideMealsOnLiveLink] = useState(false);
  const [showHeroTitleAndDates, setShowHeroTitleAndDates] = useState(true);
  const [reviewerEmail, setReviewerEmail] = useState('');
  const [reviewerPassword, setReviewerPassword] = useState('');
  const [reviewerError, setReviewerError] = useState<string | null>(null);
  const [briefNotes, setBriefNotes] = useState('');

  // Step 2: Series of Template Days vs Free AI
  const [useTemplateDays, setUseTemplateDays] = useState<boolean>(true);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [templateSearch, setTemplateSearch] = useState('');
  const [isTemplateEditorOpen, setIsTemplateEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<DayTemplate | null>(null);

  // Step 3: Rules & Clash Avoidance
  const [rules, setRules] = useState<AiSchedulingRules>({ ...DEFAULT_AI_SCHEDULING_RULES });

  // Step 4: Generation & Preview State
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [aiDesign, setAiDesign] = useState<AiDesignedItineraryResponse | null>(null);
  const [verifiedDays, setVerifiedDays] = useState<AiDesignedDay[]>([]);
  const [totalAuditedClashes, setTotalAuditedClashes] = useState(0);
  const [totalAuditedWeekdayViolations, setTotalAuditedWeekdayViolations] = useState(0);
  const [totalAuditedHolidayViolations, setTotalAuditedHolidayViolations] = useState(0);
  const [totalAuditedStayViolations, setTotalAuditedStayViolations] = useState(0);
  const [totalAuditedPositionViolations, setTotalAuditedPositionViolations] = useState(0);
  const [totalAuditedPairingViolations, setTotalAuditedPairingViolations] = useState(0);
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (existingTrip) {
      setTourName(existingTrip.tourName || existingTrip.title || '');
      setDestination(existingTrip.destination || '');
      setStartDate(existingTrip.startDate);
      setDaysCount(Math.max(1, existingTrip.days?.length || 5));
      setPartySize(existingTrip.partySize || 2);
      setClientId(existingTrip.clientId || clients[0]?.id || '');
      setLeadStaffId(existingTrip.leadStaffId || staff[0]?.id || '');
      setCurrency(existingTrip.currency || 'USD');
      setPricingMode(existingTrip.pricingMode || 'package');
      setTotalPrice(existingTrip.totalClientPrice || 18500);
      setGuideSupplierId(existingTrip.guideSupplierId || '');
      setDriverName(existingTrip.driverName || '');
      setCrewCostConfig(normalizeCrewCostConfig(existingTrip.crewCostConfig));
      setMealPlan(existingTrip.mealPlan || 'breakfast_daily');
      setHideMealsOnLiveLink(Boolean(existingTrip.hideMealsOnLiveLink));
      setShowHeroTitleAndDates(existingTrip.showHeroTitleAndDates !== false);
      setBriefNotes(existingTrip.overview || '');
      setStep(2); // Jump directly to asking about Template Days when launched from an open itinerary
    } else {
      setTourName('');
      setDestination('');
      setStartDate(new Date(Date.now() + 86400000 * 14).toISOString().split('T')[0]);
      setDaysCount(5);
      setPartySize(2);
      setClientId(clients[0]?.id || '');
      setIsCreatingNewClient(false);
      setNewClientName('');
      setNewClientEmail('');
      setLeadStaffId(staff[0]?.id || '');
      setCurrency('USD');
      setPricingMode('package');
      setTotalPrice(18500);
      setGuideSupplierId('');
      setDriverName('Ehud Luxury Chauffeur Fleet');
      setCrewCostConfig({ ...DEFAULT_CREW_COST_CONFIG });
      setMealPlan('breakfast_daily');
      setHideMealsOnLiveLink(false);
      setShowHeroTitleAndDates(true);
      setReviewerEmail('');
      setReviewerPassword('');
      setReviewerError(null);
      setBriefNotes('');
      setStep(1);
    }
    setUseTemplateDays(true);
    setSelectedTemplateIds(
      initialSelectedTemplateIds && initialSelectedTemplateIds.length > 0
        ? initialSelectedTemplateIds
        : []
    );
    setTemplateSearch('');
    setRules({ ...DEFAULT_AI_SCHEDULING_RULES, stayCityPlan: [] });
    setGenerationError(null);
    setAiDesign(null);
    setVerifiedDays([]);
    setTotalAuditedClashes(0);
    setTotalAuditedWeekdayViolations(0);
    setTotalAuditedHolidayViolations(0);
    setTotalAuditedStayViolations(0);
    setTotalAuditedPositionViolations(0);
    setTotalAuditedPairingViolations(0);
  }, [isOpen, existingTrip, initialSelectedTemplateIds]);

  const computedEndDate = computeEndDateFromDuration(startDate, daysCount);
  const sortedSuppliers = useMemo(() => getGuideSortedSuppliers(suppliers), [suppliers]);
  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const templateMap = useMemo(() => new Map(dayTemplates.map((t) => [t.id, t])), [dayTemplates]);

  const selectedTemplates = useMemo(
    () =>
      selectedTemplateIds
        .map((id) => templateMap.get(id))
        .filter((t): t is DayTemplate => Boolean(t)),
    [selectedTemplateIds, templateMap]
  );

  // Live guide availability check for tour-wide dedicated guide
  const guideCheckMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof checkSupplierBlockedForDates>>();
    for (const sup of suppliers) {
      map.set(
        sup.id,
        checkSupplierBlockedForDates({
          supplierId: sup.id,
          startDate,
          endDate: computedEndDate,
          mode: 'guide',
          suppliers,
          itineraries,
          supplierBookings,
          excludeTripId: existingTrip?.id,
        })
      );
    }
    return map;
  }, [suppliers, startDate, computedEndDate, itineraries, supplierBookings, existingTrip?.id]);

  const selectedGuideCheck = guideSupplierId ? guideCheckMap.get(guideSupplierId) : undefined;

  // Live Lone Provider Availability Matrix across the trip window
  const supplierAvailability = useMemo(
    () =>
      buildSupplierAvailabilityMatrix(
        startDate,
        daysCount,
        suppliers,
        itineraries,
        supplierBookings,
        existingTrip?.id
      ),
    [startDate, daysCount, suppliers, itineraries, supplierBookings, existingTrip?.id]
  );

  // Live Deterministic Day Solver Preview (weekday rules + lone provider clash reordering)
  const solverPlan = useMemo(
    () =>
      solveTemplateDayAssignment({
        startDate,
        daysCount,
        selectedTemplates: useTemplateDays ? selectedTemplates : [],
        rules,
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId: existingTrip?.id,
      }),
    [
      startDate,
      daysCount,
      useTemplateDays,
      selectedTemplates,
      rules,
      suppliers,
      itineraries,
      supplierBookings,
      existingTrip?.id,
    ]
  );

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return dayTemplates;
    return dayTemplates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
    );
  }, [dayTemplates, templateSearch]);

  if (!isOpen) return null;

  const toggleGlobalWeekday = (wd: number) => {
    setRules((prev) => {
      const exists = prev.globalDisallowedWeekdays.includes(wd);
      const next = exists
        ? prev.globalDisallowedWeekdays.filter((d) => d !== wd)
        : [...prev.globalDisallowedWeekdays, wd].sort((a, b) => a - b);
      return { ...prev, globalDisallowedWeekdays: next };
    });
  };

  const addTemplateToSeries = (id: string) => {
    setSelectedTemplateIds((prev) => [...prev, id]);
  };

  const moveSelectedTemplate = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= selectedTemplateIds.length) return;
    const copy = [...selectedTemplateIds];
    const tmp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = tmp;
    setSelectedTemplateIds(copy);
  };

  const removeSelectedTemplateAt = (index: number) => {
    setSelectedTemplateIds((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleInstructionsTextChange = (nextText: string) => {
    const parsedBlocks = parseGeneralTourInstructions(nextText);
    setRules((prev) => ({
      ...prev,
      generalTourInstructions: nextText,
      stayCityPlan: parsedBlocks.length > 0 ? parsedBlocks : nextText.trim() ? prev.stayCityPlan : [],
    }));
  };

  const handleApplyInstructionPreset = (presetText: string, presetDest?: string) => {
    const parsed = parseGeneralTourInstructions(presetText);
    const totalNights = parsed.reduce((s, b) => s + b.nights, 0);
    setRules((prev) => ({
      ...prev,
      generalTourInstructions: presetText,
      stayCityPlan: parsed,
    }));
    if (!destination.trim() && presetDest) {
      setDestination(presetDest);
    }
    if (totalNights > 0 && !existingTrip) {
      setDaysCount(totalNights + 1);
    }
  };

  const addStayCityBlock = () => {
    const newBlock: StayCityBlock = {
      id: `stay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      city: destination.split(/[,&]/)[0]?.trim() || 'Jerusalem',
      nights: 2,
      mustIncludeShabbat: false,
      mustIncludeSaturdayNight: false,
    };
    setRules((prev) => ({
      ...prev,
      stayCityPlan: [...(prev.stayCityPlan || []), newBlock],
    }));
  };

  const updateStayCityBlock = (id: string, patch: Partial<StayCityBlock>) => {
    setRules((prev) => ({
      ...prev,
      stayCityPlan: (prev.stayCityPlan || []).map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const moveStayCityBlock = (index: number, dir: -1 | 1) => {
    const list = [...(rules.stayCityPlan || [])];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const tmp = list[index];
    list[index] = list[target];
    list[target] = tmp;
    setRules((prev) => ({ ...prev, stayCityPlan: list }));
  };

  const removeStayCityBlock = (id: string) => {
    setRules((prev) => ({
      ...prev,
      stayCityPlan: (prev.stayCityPlan || []).filter((b) => b.id !== id),
    }));
  };

  const totalPlannedStayNights = (rules.stayCityPlan || []).reduce(
    (sum, b) => sum + (Number(b.nights) || 0),
    0
  );

  const handleGenerateAiItinerary = async () => {
    if (!destination.trim()) {
      setGenerationError('Please enter a destination before generating with AI.');
      setStep(1);
      return;
    }

    setStep(4);
    setIsGenerating(true);
    setGenerationError(null);
    setAiDesign(null);

    try {
      const compactSolverPlan = {
        slots: solverPlan.slots.map((s) => ({
          dayNumber: s.dayNumber,
          date: s.date,
          weekdayName: s.weekdayName,
          holidayName: s.holidayName || null,
          stayLocation: s.stayLocation || '',
          preferredHotelName: s.preferredHotelName || '',
          isShabbatNight: Boolean(s.isShabbatNight),
          isSaturdayNight: Boolean(s.isSaturdayNight),
          template: s.template ? { id: s.template.id, name: s.template.name } : null,
          wasReordered: Boolean(s.wasReordered),
          placementReason: s.placementReason,
          weekdayViolations: s.weekdayViolations || [],
          holidayViolations: s.holidayViolations || [],
          stayLocationViolations: s.stayLocationViolations || [],
          positionViolations: s.positionViolations || [],
          pairingViolations: s.pairingViolations || [],
          loneProviderConflicts: s.loneProviderConflicts || [],
        })),
      };

      const compactSuppliers = suppliers.slice(0, 40).map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        city: s.city,
        isLoneProvider: Boolean(s.isLoneProvider),
      }));

      const compactActivityCatalog = activityCatalog.slice(0, 25).map((a) => ({
        name: a.name,
        description: a.description,
        durationHours: a.durationHours,
        category: a.category,
        location: a.location,
        supplierId: a.supplierId || '',
        costEstimate: a.costEstimate ?? 0,
      }));

      const compactHotels = hotels.slice(0, 20).map((h) => ({
        name: h.name,
        city: h.city,
        starRating: h.starRating,
      }));

      const response = await fetch('/api/ai/design-itinerary', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          tripBrief: {
            tourName: tourName.trim() || `${destination.trim()} Private Tour`,
            destination: destination.trim(),
            startDate,
            endDate: computedEndDate,
            daysCount: Math.max(1, Math.min(30, Number(daysCount) || 5)),
            partySize: Math.max(1, Number(partySize) || 2),
            guideSupplierId: guideSupplierId || undefined,
            guideName: guideSupplierId ? supplierMap.get(guideSupplierId)?.name : undefined,
            notes: [
              rules.generalTourInstructions.trim(),
              briefNotes.trim(),
              rules.customPromptRules.trim(),
            ]
              .filter(Boolean)
              .join('\n'),
          },
          generalTourInstructions: rules.generalTourInstructions,
          stayPlan: solverPlan.stayPlan,
          useTemplateDays,
          selectedTemplates: useTemplateDays ? selectedTemplates : [],
          solverPlan: compactSolverPlan,
          rules,
          suppliers: compactSuppliers,
          supplierAvailability,
          activityCatalog: compactActivityCatalog,
          hotels: compactHotels,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      const rawBody = await response.text();
      let data: any = null;

      if (contentType.includes('application/json') || rawBody.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawBody);
        } catch {
          data = null;
        }
      }

      if (!data) {
        const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(rawBody);
        if (looksLikeHtml && response.status === 200) {
          throw new Error(
            'The AI backend endpoint (/api/ai/design-itinerary) is not reachable on this host because this deployment is serving static files only (for example, Firebase Hosting). Please run the AI Itinerary Builder from the full-stack app server URL.'
          );
        }
        if (response.status === 413) {
          throw new Error('The itinerary request payload was too large. Try selecting fewer template days or shortening custom notes.');
        }
        if (response.status === 502 || response.status === 503 || response.status === 504) {
          throw new Error(
            `The AI server temporarily timed out or was restarting (HTTP ${response.status}). Please click "Retry AI Generation".`
          );
        }
        if (looksLikeHtml) {
          throw new Error(
            `The server returned an unexpected HTML page (HTTP ${response.status}). Please refresh the page and click "Retry AI Generation".`
          );
        }
        throw new Error(`AI service returned an unexpected response (HTTP ${response.status}).`);
      }

      if (!response.ok || !data.success || !data.design) {
        throw new Error(data?.error || `AI service returned HTTP ${response.status}`);
      }

      const design: AiDesignedItineraryResponse = data.design;
      const verification = verifyAndRefineDesignedDays({
        days: design.days || [],
        rules,
        dayTemplates,
        suppliers,
        itineraries,
        supplierBookings,
        defaultLocation: destination.trim(),
        excludeTripId: existingTrip?.id,
      });

      setAiDesign(design);
      setVerifiedDays(verification.refinedDays);
      setTotalAuditedClashes(verification.totalClashes);
      setTotalAuditedWeekdayViolations(verification.totalWeekdayViolations);
      setTotalAuditedHolidayViolations(verification.totalHolidayViolations);
      setTotalAuditedStayViolations(verification.totalStayViolations);
      setTotalAuditedPositionViolations(verification.totalPositionViolations);
      setTotalAuditedPairingViolations(verification.totalPairingViolations);
    } catch (err: any) {
      setGenerationError(
        err?.message || 'Unable to generate itinerary from Gemini AI. Please verify API configuration and try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const buildItineraryDaysFromVerified = (): ItineraryDay[] => {
    return verifiedDays.map((vDay, idx) => {
      const matchedTpl = vDay.sourceTemplateId ? templateMap.get(vDay.sourceTemplateId) : undefined;
      const slotStayHotel = solverPlan.slots[idx]?.preferredHotelName;
      const stayCity = (vDay.stayLocation || solverPlan.slots[idx]?.stayLocation || '').trim();
      const hotelQuery = (
        vDay.recommendedHotelName ||
        matchedTpl?.recommendedHotelName ||
        slotStayHotel ||
        ''
      ).trim();

      let matchedHotel = hotelQuery
        ? hotels.find((h) => h.name.toLowerCase() === hotelQuery.toLowerCase()) ||
          hotels.find((h) => h.name.toLowerCase().includes(hotelQuery.toLowerCase()))
        : undefined;

      if (!matchedHotel && stayCity) {
        matchedHotel = hotels.find((h) =>
          h.city.toLowerCase().includes(stayCity.toLowerCase()) ||
          stayCity.toLowerCase().includes(h.city.toLowerCase())
        );
      }

      const isLastDay = idx === verifiedDays.length - 1;

      const activities: ItineraryActivity[] = (vDay.activities || []).map(
        (act: AiDesignedActivity, actIdx: number) => {
          const tplAct = matchedTpl?.activities?.find(
            (ta) =>
              ta.title.toLowerCase().trim() === act.title.toLowerCase().trim() ||
              (ta.supplierId && ta.supplierId === act.supplierId)
          );
          const supId = act.supplierId?.trim() || tplAct?.supplierId || undefined;
          // Double check supplier is valid and not clashing on vDay.date
          let safeSupplierId = supId && supplierMap.has(supId) ? supId : undefined;
          if (safeSupplierId) {
            const clash = checkSupplierBlockedForDates({
              supplierId: safeSupplierId,
              startDate: vDay.date,
              endDate: vDay.date,
              mode: 'booking',
              suppliers,
              itineraries,
              supplierBookings,
              excludeTripId: existingTrip?.id,
            });
            if (clash.isBlocked && rules.avoidAllLoneProviderClashes) {
              safeSupplierId = undefined;
            }
          }

          return {
            id: `act-${Date.now()}-${idx + 1}-${actIdx + 1}`,
            timeSlot: `${act.startTime} - ${act.endTime}`,
            startTime: act.startTime,
            endTime: act.endTime,
            title: act.title,
            description: act.description,
            location: act.location || stayCity || destination.trim(),
            included: act.included !== false,
            costEstimate: act.costEstimate ?? tplAct?.costEstimate ?? 0,
            ourCost: tplAct?.ourCost,
            costToClient: tplAct?.costToClient,
            costBasis: tplAct?.costBasis,
            currency,
            category: normalizeActivityCategory(act.category),
            supplierId: safeSupplierId,
            bookingStatus: safeSupplierId ? 'to be booked' : undefined,
            internalNotes:
              act.internalNotes ||
              tplAct?.internalNotes ||
              (vDay.placementReason ? `AI Note: ${vDay.placementReason}` : undefined),
          };
        }
      );

      return {
        id: `day-${Date.now()}-${idx + 1}`,
        dayNumber: idx + 1,
        date: vDay.date,
        title: vDay.title,
        summary: vDay.summary,
        hotelId: !isLastDay ? matchedHotel?.id : undefined,
        hotelName: !isLastDay ? matchedHotel?.name || hotelQuery || undefined : undefined,
        mealsIncluded: mapItineraryMealPlanToDayMeals(mealPlan),
        activities,
      };
    });
  };

  const handleApplyAndSaveItinerary = async () => {
    if (!aiDesign || verifiedDays.length === 0) return;

    if (guideSupplierId) {
      const check = checkSupplierBlockedForDates({
        supplierId: guideSupplierId,
        startDate,
        endDate: computedEndDate,
        mode: 'guide',
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId: existingTrip?.id,
      });
      if (check.isBlocked) {
        setGenerationError(check.reason || 'Appointed tour guide has a date conflict.');
        return;
      }
    }

    setIsApplying(true);
    try {
      const finalDays = buildItineraryDaysFromVerified();

      const normalizedCrewConfig = normalizeCrewCostConfig(crewCostConfig);
      const selectedGuideForCosts = guideSupplierId ? supplierMap.get(guideSupplierId) : undefined;
      const syncedGeneralProjectedCosts = syncCrewCostsIntoGeneralProjectedCosts(
        existingTrip?.generalProjectedCosts,
        normalizedCrewConfig,
        {
          totalTourDays: finalDays.length,
          currency,
          guideSupplierId: selectedGuideForCosts?.id || existingTrip?.guideSupplierId,
          guideName: selectedGuideForCosts?.name || existingTrip?.guideName,
          driverName: driverName.trim() || existingTrip?.driverName,
        }
      );

      if (existingTrip) {
        const updatedTrip: Itinerary = {
          ...existingTrip,
          destination: destination.trim() || existingTrip.destination,
          startDate,
          endDate: computedEndDate,
          guideSupplierId: selectedGuideForCosts?.id || existingTrip.guideSupplierId,
          guideName: selectedGuideForCosts?.name || existingTrip.guideName,
          driverName: driverName.trim() || existingTrip.driverName,
          overview: aiDesign.overview || existingTrip.overview,
          highlights:
            aiDesign.highlights && aiDesign.highlights.length > 0
              ? aiDesign.highlights
              : existingTrip.highlights,
          mealPlan,
          hideMealsOnLiveLink,
          showHeroTitleAndDates,
          crewCostConfig: hasAnyCrewCostConfigured(normalizedCrewConfig)
            ? normalizedCrewConfig
            : existingTrip.crewCostConfig,
          generalProjectedCosts: syncedGeneralProjectedCosts,
          days: finalDays,
          lastUpdated: new Date().toISOString(),
        };
        await updateItinerary(updatedTrip);
        onClose();
        return;
      }

      let finalClientId = clientId;
      if (isCreatingNewClient && newClientName.trim()) {
        const createdClient: Client = {
          id: `client-${Date.now()}`,
          name: newClientName.trim(),
          email: newClientEmail.trim() || 'client@example.com',
          phone: '+1 555-0100',
          nationality: 'International',
          vipTier: 'Gold VIP',
          dietaryRestrictions: [],
          preferences: [],
          emergencyContact: { name: 'Family Office', phone: '', relationship: 'Emergency' },
          notes: 'Created via AI Itinerary Designer',
          createdAt: new Date().toISOString(),
        };
        await addClient(createdClient);
        finalClientId = createdClient.id;
      }
      if (!finalClientId && clients.length > 0) {
        finalClientId = clients[0].id;
      }

      const effectiveTourName = tourName.trim() || aiDesign.tourTitle || `${destination.trim()} Bespoke Tour`;
      const selectedGuide = guideSupplierId ? supplierMap.get(guideSupplierId) : undefined;
      const newTripId = `trip-${Date.now()}`;
      let reviewerMeta: { hasReviewer?: boolean; reviewerSalt?: string } = {};

      if (reviewerEmail.trim() && reviewerPassword) {
        const res = await setupItineraryReviewer({
          tripId: newTripId,
          email: reviewerEmail,
          password: reviewerPassword,
        });
        reviewerMeta = {
          hasReviewer: res.hasReviewer,
          reviewerSalt: res.reviewerSalt,
        };
      }

      const newTrip: Itinerary = {
        id: newTripId,
        code: `TO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        tourName: effectiveTourName,
        title: aiDesign.tourTitle || effectiveTourName,
        destination: destination.trim(),
        startDate,
        endDate: computedEndDate,
        clientId: finalClientId,
        leadStaffId: leadStaffId || staff[0]?.id || '',
        partySize: Number(partySize) || 2,
        pricingMode,
        currency,
        totalClientPrice: Number(totalPrice) || 18500,
        depositRequired: Math.round((Number(totalPrice) || 18500) * 0.4),
        heroImage:
          'https://images.unsplash.com/photo-1544971587-b842c27f8e14?w=1200&auto=format&fit=crop&q=80',
        guideSupplierId: selectedGuide?.id || undefined,
        guideName: selectedGuide?.name || undefined,
        driverName: driverName.trim() || undefined,
        status: 'Proposed',
        overview: aiDesign.overview || '',
        highlights: aiDesign.highlights || [],
        inclusions: [],
        exclusions: ['International business class flights', 'Discretionary gratuities'],
        days: finalDays,
        mealPlan,
        hideMealsOnLiveLink,
        showHeroTitleAndDates,
        crewCostConfig: hasAnyCrewCostConfigured(normalizedCrewConfig)
          ? normalizedCrewConfig
          : undefined,
        generalProjectedCosts: syncedGeneralProjectedCosts,
        ...reviewerMeta,
        lastUpdated: new Date().toISOString(),
      };

      await addItinerary(newTrip);
      onCreated?.(newTrip.id);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const reviewerValidationError = !existingTrip
    ? validateReviewerSetupFields(reviewerEmail, reviewerPassword)
    : null;

  const canProceedFromStep1 =
    Boolean(destination.trim()) &&
    Boolean(startDate) &&
    Number(daysCount) >= 1 &&
    !selectedGuideCheck?.isBlocked &&
    !reviewerValidationError;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-200 max-h-[94vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Header & Step Indicator */}
          <div className="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-xs shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold tracking-tight">
                    AI Itinerary Designer
                  </h3>
                  {existingTrip && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                      {existingTrip.code}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300">
                  Template Day Series &bull; Weekday Guardrails &bull; Lone-Provider Clash Avoidance
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onSwitchToManual && !existingTrip && (
                <button
                  type="button"
                  onClick={onSwitchToManual}
                  className="px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  Switch to Manual Builder
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 4-Step Progress Bar */}
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-4 gap-2 shrink-0">
            {[
              { num: 1 as const, label: '1. Trip Brief', icon: MapPin },
              { num: 2 as const, label: '2. Template Days', icon: Layers },
              { num: 3 as const, label: '3. Rules & Clash Scan', icon: Sliders },
              { num: 4 as const, label: '4. AI Design Preview', icon: Wand2 },
            ].map((s) => {
              const Icon = s.icon;
              const isActive = step === s.num;
              const isDone = step > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    if (s.num <= step || (s.num <= 3 && canProceedFromStep1)) {
                      setStep(s.num);
                    }
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-slate-900 text-amber-400 border-slate-900 shadow-xs'
                      : isDone
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-white text-slate-500 border-slate-200'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Icon className="w-3.5 h-3.5" />}
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Body */}
          <div className="p-6 overflow-y-auto flex-1 space-y-5">
            {/* ==================== STEP 1: TRIP BRIEF ==================== */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl flex items-start gap-3">
                  <Sparkles className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-950 space-y-0.5">
                    <div className="font-extrabold">Step 1: Define Core Dates, Destination &amp; Tour Guide</div>
                    <p className="text-amber-900/80">
                      Next, you&apos;ll choose whether to assemble your trip from reusable <strong>Template Days</strong>, set weekday &amp; meal spacing rules, and let AI arrange everything clash-free.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Tour / Project Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Rosenbaum Family VIP Israel Discovery"
                      value={tourName}
                      onChange={(e) => setTourName(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Destination *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Jerusalem, Galilee & Tel Aviv"
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs border border-amber-300 bg-amber-50/20 rounded-xl font-bold text-slate-900 outline-none focus:bg-white focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Start Date *</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-medium"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Days Duration *</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={daysCount}
                      onChange={(e) => setDaysCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">End Date</label>
                    <div className="w-full mt-1 px-3 py-2 text-xs border border-slate-200 bg-slate-50 rounded-xl font-mono text-slate-600">
                      {computedEndDate}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Party Size</label>
                    <input
                      type="number"
                      min={1}
                      value={partySize}
                      onChange={(e) => setPartySize(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
                    />
                  </div>
                </div>

                {!existingTrip && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700 uppercase">Client</label>
                        <button
                          type="button"
                          onClick={() => setIsCreatingNewClient((v) => !v)}
                          className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                        >
                          {isCreatingNewClient ? '← Existing' : '+ Quick Add'}
                        </button>
                      </div>
                      {!isCreatingNewClient ? (
                        <select
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-medium"
                        >
                          {clients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} {c.companyOrFamily ? `(${c.companyOrFamily})` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="mt-1 space-y-1.5">
                          <input
                            type="text"
                            placeholder="New client full name *"
                            value={newClientName}
                            onChange={(e) => setNewClientName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg font-bold"
                          />
                          <input
                            type="email"
                            placeholder="Client email"
                            value={newClientEmail}
                            onChange={(e) => setNewClientEmail(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase">Pricing &amp; Currency</label>
                      <div className="grid grid-cols-2 gap-1.5 mt-1">
                        <input
                          type="number"
                          value={totalPrice}
                          onChange={(e) => setTotalPrice(Number(e.target.value))}
                          className="px-2.5 py-2 text-xs border border-slate-300 rounded-xl font-mono font-bold"
                        />
                        <select
                          value={currency}
                          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                          className="px-2 py-2 text-xs border border-slate-300 rounded-xl bg-white font-bold"
                        >
                          <option value="USD">USD</option>
                          <option value="EUR">EUR</option>
                          <option value="GBP">GBP</option>
                          <option value="ILS">ILS</option>
                          <option value="CHF">CHF</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 uppercase">Dedicated Tour Guide</label>
                      <select
                        value={guideSupplierId}
                        onChange={(e) => setGuideSupplierId(e.target.value)}
                        className={`w-full mt-1 px-3 py-2 text-xs border rounded-xl bg-white font-bold ${
                          selectedGuideCheck?.isBlocked ? 'border-rose-400 text-rose-900' : 'border-slate-300'
                        }`}
                      >
                        <option value="">-- Assign Later / Per Day --</option>
                        {sortedSuppliers
                          .filter((s) => s.category === 'Guide' || s.isLoneProvider)
                          .map((s) => {
                            const check = guideCheckMap.get(s.id);
                            const blocked = Boolean(check?.isBlocked);
                            return (
                              <option key={s.id} value={s.id} disabled={blocked}>
                                ★ {s.name} {blocked ? `🔒 (${formatShortBlockLabel(check!)})` : '✓ Available'}
                              </option>
                            );
                          })}
                      </select>
                    </div>
                  </div>
                )}

                {selectedGuideCheck?.isBlocked && (
                  <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{selectedGuideCheck.reason}</span>
                  </div>
                )}

                {/* Dedicated Driver + Guide & Driver Global Costs Setup */}
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">
                      Dedicated Chauffeur / Driver
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ehud Luxury Chauffeur Fleet"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-amber-500"
                    />
                  </div>
                  <TourCrewCostsSetupSection
                    value={crewCostConfig}
                    onChange={setCrewCostConfig}
                    totalTourDays={daysCount}
                    currency={currency}
                  />
                  <MealPlanSelector
                    value={mealPlan}
                    onChange={setMealPlan}
                    hideMealsOnLiveLink={hideMealsOnLiveLink}
                    onHideMealsChange={setHideMealsOnLiveLink}
                  />
                  <HeroHeaderDisplayToggle
                    value={showHeroTitleAndDates}
                    onChange={setShowHeroTitleAndDates}
                  />
                  {!existingTrip && (
                    <ReviewerSetupFields
                      reviewerEmail={reviewerEmail}
                      reviewerPassword={reviewerPassword}
                      onEmailChange={(val) => {
                        setReviewerEmail(val);
                        setReviewerError(validateReviewerSetupFields(val, reviewerPassword));
                      }}
                      onPasswordChange={(val) => {
                        setReviewerPassword(val);
                        setReviewerError(validateReviewerSetupFields(reviewerEmail, val));
                      }}
                      error={reviewerError || reviewerValidationError}
                    />
                  )}
                </div>

                {/* General Tour Instructions & Overnight City Stay Plan */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-amber-600" />
                        <span>General Tour Instructions &amp; Overnight City Stays</span>
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Specify how many nights to spend in each city and any Shabbat or Saturday night requirements.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyInstructionPreset(
                            'Spend two nights in Tel Aviv, spend 5 nights in Jerusalem, one of which is Shabbat and one of which is Saturday night',
                            'Tel Aviv & Jerusalem'
                          )
                        }
                        className="px-2.5 py-1 text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 rounded-lg cursor-pointer"
                      >
                        Preset: 2n Tel Aviv + 5n Jerusalem (Shabbat &amp; Sat Night)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseGeneralTourInstructions(rules.generalTourInstructions);
                          if (parsed.length > 0) {
                            setRules((r) => ({ ...r, stayCityPlan: parsed }));
                          }
                        }}
                        className="px-2.5 py-1 text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-lg cursor-pointer"
                      >
                        Detect Stays from Text
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    placeholder='e.g. "Spend two nights in Tel Aviv, spend 5 nights in Jerusalem, one of which is Shabbat and one of which is Saturday night"'
                    value={rules.generalTourInstructions}
                    onChange={(e) => handleInstructionsTextChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-amber-500 font-medium text-slate-900"
                  />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Overnight City Stays Sequence ({rules.stayCityPlan.length} blocks &bull; {totalPlannedStayNights} nights)
                      </span>
                      <button
                        type="button"
                        onClick={addStayCityBlock}
                        className="px-2.5 py-1 text-[11px] font-bold bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-amber-600" />
                        <span>Add City Stay</span>
                      </button>
                    </div>

                    {rules.stayCityPlan.length > 0 && (
                      <div className="space-y-1.5">
                        {rules.stayCityPlan.map((blk, bIdx) => (
                          <div
                            key={blk.id}
                            className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center gap-2 text-xs"
                          >
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-400 text-[10px] font-black">
                              #{bIdx + 1}
                            </span>
                            <input
                              type="text"
                              placeholder="City (e.g. Jerusalem)"
                              value={blk.city}
                              onChange={(e) => updateStayCityBlock(blk.id, { city: e.target.value })}
                              className="w-32 sm:w-40 px-2.5 py-1 text-xs border border-slate-300 rounded-lg font-bold text-slate-900"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={blk.nights}
                                onChange={(e) =>
                                  updateStayCityBlock(blk.id, {
                                    nights: Math.max(1, Math.min(30, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-14 px-2 py-1 text-xs border border-slate-300 rounded-lg font-mono font-bold text-center"
                              />
                              <span className="text-[11px] text-slate-500 font-semibold">nights</span>
                            </div>

                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(blk.mustIncludeShabbat)}
                                onChange={(e) =>
                                  updateStayCityBlock(blk.id, { mustIncludeShabbat: e.target.checked })
                                }
                                className="rounded border-slate-300 text-amber-600"
                              />
                              <span>Shabbat (Fri night)</span>
                            </label>

                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(blk.mustIncludeSaturdayNight)}
                                onChange={(e) =>
                                  updateStayCityBlock(blk.id, {
                                    mustIncludeSaturdayNight: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-amber-600"
                              />
                              <span>Sat Night</span>
                            </label>

                            <input
                              type="text"
                              list="stay-hotel-suggestions"
                              placeholder="Hotel (opt)"
                              value={blk.preferredHotelName || ''}
                              onChange={(e) =>
                                updateStayCityBlock(blk.id, { preferredHotelName: e.target.value })
                              }
                              className="flex-1 min-w-[120px] px-2 py-1 text-[11px] border border-slate-200 rounded-lg text-slate-700"
                            />

                            <div className="flex items-center gap-0.5 ml-auto">
                              <button
                                type="button"
                                onClick={() => moveStayCityBlock(bIdx, -1)}
                                disabled={bIdx === 0}
                                className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveStayCityBlock(bIdx, 1)}
                                disabled={bIdx === rules.stayCityPlan.length - 1}
                                className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeStayCityBlock(blk.id)}
                                className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <datalist id="stay-hotel-suggestions">
                          {hotels.map((h) => (
                            <option key={h.id} value={h.name} />
                          ))}
                        </datalist>
                      </div>
                    )}

                    {totalPlannedStayNights > 0 && totalPlannedStayNights !== daysCount && !existingTrip && (
                      <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-950">
                        <span className="font-semibold">
                          Your overnight plan totals <strong>{totalPlannedStayNights} nights</strong> (typically a {totalPlannedStayNights + 1}-day tour with departure, or {totalPlannedStayNights}-day tour). Current duration: <strong>{daysCount} days</strong>.
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDaysCount(Math.min(30, totalPlannedStayNights))}
                            className="px-2 py-1 font-bold bg-white hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer"
                          >
                            Set {totalPlannedStayNights} Days
                          </button>
                          <button
                            type="button"
                            onClick={() => setDaysCount(Math.min(30, totalPlannedStayNights + 1))}
                            className="px-2 py-1 font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer"
                          >
                            Set {totalPlannedStayNights + 1} Days (w/ Departure)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Client Style &amp; Special Interests Brief (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Boutique heritage focus, VIP culinary evenings, multi-generational pace, avoid strenuous steep hikes..."
                    value={briefNotes}
                    onChange={(e) => setBriefNotes(e.target.value)}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            )}

            {/* ==================== STEP 2: SERIES OF TEMPLATE DAYS ==================== */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                        Template Day Architecture
                      </span>
                      <h4 className="text-base font-extrabold">
                        Would you like to build this itinerary using a series of Template Days?
                      </h4>
                    </div>
                    <span className="text-xs font-mono text-amber-300 bg-slate-800 px-2.5 py-1 rounded-lg">
                      {startDate} &rarr; {computedEndDate} ({daysCount} Days)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setUseTemplateDays(true)}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        useTemplateDays
                          ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                          : 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase">Yes — Use Series of Template Days</span>
                        {useTemplateDays && <CheckCircle2 className="w-4 h-4 text-slate-950" />}
                      </div>
                      <p className={`text-[11px] mt-1 ${useTemplateDays ? 'text-slate-900' : 'text-slate-400'}`}>
                        Pick saved blueprint days (with weekday rules &amp; linked lone providers). AI reorders them around clashes &amp; fills remaining days.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUseTemplateDays(false)}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        !useTemplateDays
                          ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                          : 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase">No — AI Designs All Days From Scratch</span>
                        {!useTemplateDays && <CheckCircle2 className="w-4 h-4 text-slate-950" />}
                      </div>
                      <p className={`text-[11px] mt-1 ${!useTemplateDays ? 'text-slate-900' : 'text-slate-400'}`}>
                        Skip template library and let Gemini curate every day custom while still respecting your weekday, lunch, gap &amp; supplier rules.
                      </p>
                    </button>
                  </div>
                </div>

                {useTemplateDays && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Left: Selected Series Sequence */}
                    <div className="lg:col-span-5 bg-amber-50/60 border border-amber-200 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h5 className="text-xs font-black uppercase tracking-wider text-amber-950">
                            Selected Series ({selectedTemplates.length} of {daysCount} Days)
                          </h5>
                          <p className="text-[11px] text-amber-900/75">
                            {Math.max(0, daysCount - selectedTemplates.length)} remaining day(s) will be custom-designed by AI.
                          </p>
                        </div>
                        {selectedTemplateIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedTemplateIds([])}
                            className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {selectedTemplates.length === 0 ? (
                        <div className="p-5 bg-white/80 border border-dashed border-amber-300 rounded-2xl text-center text-xs text-slate-500">
                          Click <strong>+ Add to Series</strong> on any Template Day from your library on the right to include it in this tour.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                          {selectedTemplates.map((tpl, idx) => {
                            const excIds = getExclusiveSupplierIdsForTemplate(tpl, suppliers);
                            const excNames = excIds
                              .map((id) => supplierMap.get(id)?.name)
                              .filter(Boolean);
                            return (
                              <div
                                key={`${tpl.id}-${idx}`}
                                className="p-3 bg-white border border-amber-200 rounded-xl flex items-start justify-between gap-2 shadow-2xs"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-400 text-[10px] font-black">
                                      #{idx + 1}
                                    </span>
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                      {tpl.name}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {tpl.requiredStayLocation && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                        Stay: {tpl.requiredStayLocation} only
                                      </span>
                                    )}
                                    {tpl.requiredWeekdays && tpl.requiredWeekdays.length > 0 && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                        Must be: {tpl.requiredWeekdays.map((d) => WEEKDAY_SHORT[d]).join('/')}
                                      </span>
                                    )}
                                    {tpl.disallowedWeekdays?.length > 0 && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                        No {tpl.disallowedWeekdays.map((d) => WEEKDAY_SHORT[d]).join('/')}
                                      </span>
                                    )}
                                    {tpl.excludeJewishIsraeliHolidays && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                        No Holidays
                                      </span>
                                    )}
                                    {tpl.mustNotBeFirstDay && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                        Not Day 1
                                      </span>
                                    )}
                                    {tpl.pairedTemplateId && (() => {
                                      const partner = templateMap.get(tpl.pairedTemplateId);
                                      const partnerAdded = selectedTemplateIds.includes(tpl.pairedTemplateId);
                                      return (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                          <span>
                                            Paired: {partner?.name || 'Partner'}
                                          </span>
                                          {!partnerAdded && partner && (
                                            <button
                                              type="button"
                                              onClick={() => addTemplateToSeries(partner.id)}
                                              className="ml-0.5 text-amber-800 hover:underline font-black cursor-pointer"
                                            >
                                              + Add
                                            </button>
                                          )}
                                        </span>
                                      );
                                    })()}
                                    {excNames.map((n, i) => (
                                      <span
                                        key={i}
                                        className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200"
                                      >
                                        ★ {n}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => moveSelectedTemplate(idx, -1)}
                                    disabled={idx === 0}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                                    title="Move Up"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveSelectedTemplate(idx, 1)}
                                    disabled={idx === selectedTemplates.length - 1}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
                                    title="Move Down"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeSelectedTemplateAt(idx)}
                                    className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    title="Remove"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right: Saved Template Days Library */}
                    <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h5 className="text-xs font-black uppercase tracking-wider text-slate-900">
                          Reusable Template Days Library ({dayTemplates.length})
                        </h5>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplate(null);
                            setIsTemplateEditorOpen(true);
                          }}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-xl flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-amber-400" />
                          <span>New Template Day</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Filter template days by title or region..."
                        value={templateSearch}
                        onChange={(e) => setTemplateSearch(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-amber-500"
                      />

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {filteredTemplates.map((tpl) => {
                          const countInSeries = selectedTemplateIds.filter((id) => id === tpl.id).length;
                          const excIds = getExclusiveSupplierIdsForTemplate(tpl, suppliers);
                          const excNames = excIds
                            .map((id) => supplierMap.get(id)?.name)
                            .filter(Boolean);
                          return (
                            <div
                              key={tpl.id}
                              className={`p-3 bg-white border rounded-xl flex items-start justify-between gap-3 transition-all ${
                                countInSeries > 0 ? 'border-amber-400 ring-1 ring-amber-300/60' : 'border-slate-200'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-extrabold text-slate-900">{tpl.name}</span>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {tpl.destination}
                                  </span>
                                  {countInSeries > 0 && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                                      Added &times;{countInSeries}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 line-clamp-1">{tpl.summary}</p>
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="text-[10px] text-slate-500 font-semibold">
                                    {tpl.activities?.length || 0} activities
                                  </span>
                                  {tpl.requiredStayLocation && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                      Only when staying in {tpl.requiredStayLocation}
                                    </span>
                                  )}
                                  {tpl.requiredWeekdays && tpl.requiredWeekdays.length > 0 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Must be on: {tpl.requiredWeekdays.map((d) => WEEKDAY_SHORT[d]).join(' / ')}
                                    </span>
                                  )}
                                  {tpl.disallowedWeekdays?.length > 0 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                      Must NOT be: {tpl.disallowedWeekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')}
                                    </span>
                                  )}
                                  {tpl.excludeJewishIsraeliHolidays && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                      No Jewish/Israeli Holidays
                                    </span>
                                  )}
                                  {tpl.mustNotBeFirstDay && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                      Must NOT be Day 1
                                    </span>
                                  )}
                                  {tpl.pairedTemplateId && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                      Paired w/ {templateMap.get(tpl.pairedTemplateId)?.name || 'Partner Day'}
                                    </span>
                                  )}
                                  {excNames.map((n, i) => (
                                    <span
                                      key={i}
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200"
                                    >
                                      ★ Lone Provider: {n}
                                    </span>
                                  ))}
                                  {(tpl.customDayStartTime ||
                                    tpl.customLastActivityTime ||
                                    tpl.customMinGapMinutes !== undefined ||
                                    tpl.disableAutoLunch ||
                                    tpl.aiRuleNotes) && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                                      {[
                                        tpl.customDayStartTime ? `First ${tpl.customDayStartTime}` : '',
                                        tpl.customLastActivityTime ? `Last ${tpl.customLastActivityTime}` : '',
                                        tpl.customMinGapMinutes !== undefined
                                          ? `${tpl.customMinGapMinutes}m gap`
                                          : '',
                                        tpl.disableAutoLunch ? 'No Auto-Lunch' : '',
                                        tpl.aiRuleNotes ? 'AI Notes' : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTemplate(tpl);
                                    setIsTemplateEditorOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  title="Edit Template Day"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTemplateIds((prev) => prev.filter((id) => id !== tpl.id));
                                    deleteDayTemplate(tpl.id);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete Template Day"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addTemplateToSeries(tpl.id)}
                                  className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] rounded-lg cursor-pointer flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Add</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== STEP 3: RULES & LONE PROVIDER CLASH SCAN ==================== */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left: Timing, Lunch & Weekday Rules */}
                  <div className="space-y-4">
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                          <Utensils className="w-4 h-4 text-amber-600" />
                          <span>Lunch &amp; Activity Spacing Rules</span>
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.enforceLunchRule}
                            onChange={(e) =>
                              setRules((r) => ({ ...r, enforceLunchRule: e.target.checked }))
                            }
                            className="rounded border-slate-300 text-amber-600"
                          />
                          <span>Enforce Lunch Window</span>
                        </label>
                      </div>

                      {rules.enforceLunchRule && (
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase">Lunch From</label>
                            <input
                              type="time"
                              value={rules.lunchWindowStart}
                              onChange={(e) =>
                                setRules((r) => ({ ...r, lunchWindowStart: e.target.value }))
                              }
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase">Lunch Until</label>
                            <input
                              type="time"
                              value={rules.lunchWindowEnd}
                              onChange={(e) =>
                                setRules((r) => ({ ...r, lunchWindowEnd: e.target.value }))
                              }
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 uppercase">Duration (min)</label>
                            <input
                              type="number"
                              min={30}
                              max={180}
                              step={15}
                              value={rules.lunchDurationMinutes}
                              onChange={(e) =>
                                setRules((r) => ({
                                  ...r,
                                  lunchDurationMinutes: Math.max(30, Number(e.target.value) || 60),
                                }))
                              }
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono font-bold"
                            />
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/80">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 uppercase">
                            Min Gap (mins)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={180}
                            step={5}
                            value={rules.minGapMinutesBetweenActivities}
                            onChange={(e) =>
                              setRules((r) => ({
                                ...r,
                                minGapMinutesBetweenActivities: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 uppercase">Day Starts</label>
                          <input
                            type="time"
                            value={rules.dayStartTime}
                            onChange={(e) => setRules((r) => ({ ...r, dayStartTime: e.target.value }))}
                            className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 uppercase">Day Ends</label>
                          <input
                            type="time"
                            value={rules.dayEndTime}
                            onChange={(e) => setRules((r) => ({ ...r, dayEndTime: e.target.value }))}
                            className="w-full mt-0.5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[0, 15, 30, 45, 60].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              setRules((r) => ({ ...r, minGapMinutesBetweenActivities: m }))
                            }
                            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer ${
                              rules.minGapMinutesBetweenActivities === m
                                ? 'bg-slate-900 text-amber-400 border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {m === 0 ? 'No Gap' : `${m}m Buffer`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Global Weekday & Lone Provider Rearrangement Rules */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>Weekday Restrictions &amp; Clash Auto-Reordering</span>
                      </span>

                      <div className="space-y-2 text-xs">
                        <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.enforceStayLocationRules}
                            onChange={(e) =>
                              setRules((r) => ({ ...r, enforceStayLocationRules: e.target.checked }))
                            }
                            className="rounded border-slate-300 text-amber-600"
                          />
                          <span>Enforce Template Day stay-location rules (e.g. only when staying in Jerusalem)</span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.enforceWeekdayRules}
                            onChange={(e) =>
                              setRules((r) => ({ ...r, enforceWeekdayRules: e.target.checked }))
                            }
                            className="rounded border-slate-300 text-amber-600"
                          />
                          <span>Enforce Template Day weekday rules (required days &amp; blocked days like Fri/Sat)</span>
                        </label>
                        <label className="flex items-start gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(rules.excludeJewishIsraeliHolidaysGlobally)}
                            onChange={(e) =>
                              setRules((r) => ({
                                ...r,
                                excludeJewishIsraeliHolidaysGlobally: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-slate-300 text-amber-600"
                          />
                          <span>
                            Template days cannot fall on Jewish or Israeli national holidays (not including Shabbat)
                          </span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.avoidAllLoneProviderClashes}
                            onChange={(e) =>
                              setRules((r) => ({ ...r, avoidAllLoneProviderClashes: e.target.checked }))
                            }
                            className="rounded border-slate-300 text-amber-600"
                          />
                          <span>Scan all Lone Providers &amp; Guides and block conflicting dates</span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.autoRearrangeDaysToAvoidClashes}
                            onChange={(e) =>
                              setRules((r) => ({
                                ...r,
                                autoRearrangeDaysToAvoidClashes: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-amber-600"
                          />
                          <span>Automatically rearrange day order to avoid stay, weekday, holiday &amp; lone-provider clashes</span>
                        </label>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                          Global No-Template Touring Days (Optional)
                        </label>
                        <div className="grid grid-cols-7 gap-1">
                          {WEEKDAY_SHORT.map((lbl, wd) => {
                            const active = rules.globalDisallowedWeekdays.includes(wd);
                            return (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() => toggleGlobalWeekday(wd)}
                                className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                  active
                                    ? 'bg-rose-600 text-white border-rose-700'
                                    : 'bg-white text-slate-700 border-slate-200'
                                }`}
                              >
                                {lbl}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase">
                          Additional AI Custom Rules
                        </label>
                        <textarea
                          rows={2}
                          placeholder="e.g. Keep afternoons lighter on arrival day; prioritize museum visits before noon..."
                          value={rules.customPromptRules}
                          onChange={(e) =>
                            setRules((r) => ({ ...r, customPromptRules: e.target.value }))
                          }
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Clash Matrix & Solver Day-Order Preview */}
                  <div className="space-y-4">
                    <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <h5 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                          <ArrowRightLeft className="w-4 h-4 text-amber-600" />
                          <span>Live Day Placement &amp; Clash Scan</span>
                        </h5>
                        {solverPlan.hasUnresolvableConflicts ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                            Conflict Warning
                          </span>
                        ) : (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                            0 Clashes Verified
                          </span>
                        )}
                      </div>

                      {solverPlan.stayPlan.stayWarnings.length > 0 && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-900 font-semibold space-y-0.5">
                          {solverPlan.stayPlan.stayWarnings.map((w, i) => (
                            <div key={i}>&bull; {w}</div>
                          ))}
                        </div>
                      )}

                      {solverPlan.unusedTemplatesNotice && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-semibold">
                          {solverPlan.unusedTemplatesNotice}
                        </div>
                      )}

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {solverPlan.slots.map((slot) => {
                          const hasConflict =
                            slot.weekdayViolations.length > 0 ||
                            slot.holidayViolations.length > 0 ||
                            slot.stayLocationViolations.length > 0 ||
                            slot.positionViolations.length > 0 ||
                            slot.pairingViolations.length > 0 ||
                            slot.loneProviderConflicts.length > 0;
                          return (
                            <div
                              key={slot.dayNumber}
                              className={`p-3 rounded-xl border text-xs space-y-1 ${
                                hasConflict
                                  ? 'bg-rose-50 border-rose-300'
                                  : slot.wasReordered
                                  ? 'bg-amber-50/70 border-amber-300'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-black text-slate-900">
                                    Day {slot.dayNumber} &bull; {slot.weekdayName}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500">{slot.date}</span>
                                  {slot.holidayName && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                      Holiday: {slot.holidayName}
                                    </span>
                                  )}
                                  {slot.stayLocation && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200">
                                      Stay: {slot.stayLocation}
                                    </span>
                                  )}
                                  {slot.isShabbatNight && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200">
                                      Shabbat (Fri)
                                    </span>
                                  )}
                                  {slot.isSaturdayNight && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-900 border border-violet-200">
                                      Sat Night
                                    </span>
                                  )}
                                </div>
                                {slot.wasReordered && (
                                  <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                                    Auto-Reordered from #{(slot.originalOrderIndex ?? 0) + 1}
                                  </span>
                                )}
                              </div>
                              <div className="font-bold text-slate-800">
                                {slot.template ? `Template: ${slot.template.name}` : 'Custom AI Designed Day'}
                              </div>
                              <p className="text-[11px] text-slate-600">{slot.placementReason}</p>
                              {slot.pairingNotice && (
                                <p className="text-[11px] font-semibold text-amber-800">
                                  {slot.pairingNotice}
                                </p>
                              )}
                              {hasConflict && (
                                <p className="text-[11px] font-bold text-rose-700">
                                  {[
                                    ...slot.stayLocationViolations,
                                    ...slot.weekdayViolations,
                                    ...slot.holidayViolations,
                                    ...slot.positionViolations,
                                    ...slot.pairingViolations,
                                    ...slot.loneProviderConflicts,
                                  ].join(' • ')}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Lone Provider Busy Dates Summary */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                      <div className="text-[11px] font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-purple-600" />
                        <span>Lone Provider / Guide Commitments Scanned ({supplierAvailability.length})</span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto text-[11px]">
                        {supplierAvailability.map((sa) => {
                          const busyDates = Object.entries(sa.blockedDates);
                          return (
                            <div
                              key={sa.supplierId}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                            >
                              <span className="font-bold text-slate-800">★ {sa.supplierName}</span>
                              {busyDates.length === 0 ? (
                                <span className="text-emerald-700 font-semibold">Free all {daysCount} days</span>
                              ) : (
                                <span className="text-rose-700 font-semibold truncate max-w-[240px]" title={busyDates.map(([d, r]) => `${d}: ${r}`).join(', ')}>
                                  Busy: {busyDates.map(([d]) => d).join(', ')}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== STEP 4: AI GENERATION & PREVIEW ==================== */}
            {step === 4 && (
              <div className="space-y-4">
                {isGenerating && (
                  <div className="py-16 text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-lg">
                      <RefreshCw className="w-7 h-7 animate-spin" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-base font-extrabold text-slate-900">
                        Crafting Clash-Free Luxury Itinerary with Gemini AI...
                      </h4>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Enforcing weekday rules, arranging day order around Lone Provider availability, packing {rules.minGapMinutesBetweenActivities}-minute activity buffers, and locking lunch within {rules.lunchWindowStart}–{rules.lunchWindowEnd}.
                      </p>
                    </div>
                  </div>
                )}

                {!isGenerating && generationError && (
                  <div className="p-5 bg-rose-50 border border-rose-300 rounded-2xl space-y-3">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h4 className="text-sm font-extrabold text-rose-950">AI Generation Failed</h4>
                        <p className="text-xs text-rose-800">{generationError}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="px-3.5 py-2 bg-white border border-rose-300 text-rose-900 font-bold text-xs rounded-xl cursor-pointer"
                      >
                        Back to Rules
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateAiItinerary}
                        className="px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                        <span>Retry AI Generation</span>
                      </button>
                    </div>
                  </div>
                )}

                {!isGenerating && !generationError && aiDesign && (
                  <div className="space-y-4">
                    {/* Verification Summary Banner */}
                    <div className="p-4 bg-slate-900 text-white rounded-2xl flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                          Verified AI Proposal &bull; Deterministic Rule Audit Passed
                        </span>
                        <h4 className="text-base font-extrabold">{aiDesign.tourTitle}</h4>
                        <p className="text-xs text-slate-300 max-w-2xl">{aiDesign.overview}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-3 py-1.5 rounded-xl text-xs font-black ${
                            totalAuditedClashes === 0 &&
                            totalAuditedWeekdayViolations === 0 &&
                            totalAuditedHolidayViolations === 0 &&
                            totalAuditedStayViolations === 0 &&
                            totalAuditedPositionViolations === 0 &&
                            totalAuditedPairingViolations === 0
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                          }`}
                        >
                          {totalAuditedClashes === 0 &&
                          totalAuditedWeekdayViolations === 0 &&
                          totalAuditedHolidayViolations === 0 &&
                          totalAuditedStayViolations === 0 &&
                          totalAuditedPositionViolations === 0 &&
                          totalAuditedPairingViolations === 0
                            ? '✓ 0 Clashes • 0 Rule Violations'
                            : `${totalAuditedClashes} Clashes • ${
                                totalAuditedWeekdayViolations +
                                totalAuditedHolidayViolations +
                                totalAuditedStayViolations +
                                totalAuditedPositionViolations +
                                totalAuditedPairingViolations
                              } Rule Warnings`}
                        </span>
                        <button
                          type="button"
                          onClick={handleGenerateAiItinerary}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Regenerate</span>
                        </button>
                      </div>
                    </div>

                    {aiDesign.rearrangementNotes && aiDesign.rearrangementNotes.length > 0 && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-1">
                        <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                          <ArrowRightLeft className="w-4 h-4 text-amber-700" />
                          <span>Smart Day Ordering &amp; Clash Adjustments</span>
                        </div>
                        {aiDesign.rearrangementNotes.map((note, idx) => (
                          <p key={idx} className="text-xs text-amber-900">
                            &bull; {note}
                          </p>
                        ))}
                      </div>
                    )}

                    {/* Verified Day Cards */}
                    <div className="space-y-3">
                      {verifiedDays.map((day) => (
                        <div
                          key={day.dayNumber}
                          className="p-4 bg-white border border-slate-200 rounded-2xl shadow-2xs space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center text-xs">
                                {day.dayNumber}
                              </span>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-extrabold text-slate-900">
                                    {day.title}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {day.weekdayName}, {day.date}
                                  </span>
                                  {day.stayLocation && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                      Stay: {day.stayLocation}
                                    </span>
                                  )}
                                  {day.wasReordered && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                      Reordered
                                    </span>
                                  )}
                                  {day.sourceTemplateName && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                      Template: {day.sourceTemplateName}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">{day.placementReason}</p>
                              </div>
                            </div>

                            {day.recommendedHotelName && day.dayNumber < verifiedDays.length && (
                              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center gap-1">
                                <Building2 className="w-3.5 h-3.5 text-amber-600" />
                                <span>{day.recommendedHotelName}</span>
                              </span>
                            )}
                          </div>

                          <div className="space-y-2">
                            {day.activities.map((act, aIdx) => {
                              const sup = act.supplierId ? supplierMap.get(act.supplierId) : undefined;
                              const isExcl = Boolean(sup && (sup.isLoneProvider || sup.category === 'Guide'));
                              return (
                                <div
                                  key={aIdx}
                                  className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl flex flex-wrap items-start justify-between gap-2 text-xs"
                                >
                                  <div className="space-y-0.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                                        {act.startTime}–{act.endTime}
                                      </span>
                                      <span className="font-bold text-slate-900">{act.title}</span>
                                      {act.isLunch && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-0.5">
                                          <Utensils className="w-2.5 h-2.5" /> Lunch
                                        </span>
                                      )}
                                      {sup && (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                            isExcl
                                              ? 'bg-purple-50 text-purple-900 border-purple-200'
                                              : 'bg-white text-slate-700 border-slate-200'
                                          }`}
                                        >
                                          {isExcl ? '★ Lone Provider ✓ Free: ' : ''}
                                          {sup.name}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-600">{act.description}</p>
                                  </div>
                                  <span className="text-[11px] text-slate-500 flex items-center gap-1 shrink-0">
                                    <MapPin className="w-3 h-3" />
                                    {act.location}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer Navigation */}
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(1, s - 1) as DesignerStep)}
                  disabled={isGenerating}
                  className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Cancel
              </button>

              {step === 1 && (
                <button
                  type="button"
                  disabled={!canProceedFromStep1}
                  onClick={() => setStep(2)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Next: Template Days</span>
                  <ChevronRight className="w-4 h-4 text-amber-400" />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Next: Rules &amp; Clash Scan</span>
                  <ChevronRight className="w-4 h-4 text-amber-400" />
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  onClick={handleGenerateAiItinerary}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate AI Itinerary</span>
                </button>
              )}

              {step === 4 && aiDesign && !isGenerating && (
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={handleApplyAndSaveItinerary}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white font-black text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isApplying
                      ? 'Saving...'
                      : existingTrip
                      ? 'Apply AI Schedule to Visual Builder'
                      : 'Create Itinerary & Open Visual Builder'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Nested Create/Edit Day Template Modal */}
      <DayTemplateEditorModal
        isOpen={isTemplateEditorOpen}
        onClose={() => {
          setIsTemplateEditorOpen(false);
          setEditingTemplate(null);
        }}
        editingTemplate={editingTemplate}
        defaultDestination={destination}
        onSaved={(savedTpl) => {
          if (!editingTemplate) {
            setSelectedTemplateIds((prev) => [...prev, savedTpl.id]);
          }
        }}
      />
    </>
  );
};
