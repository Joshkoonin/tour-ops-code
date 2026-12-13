import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  X,
  Calendar,
  MapPin,
  DollarSign,
  Users,
  Upload,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Check,
  AlertTriangle,
  ShieldCheck,
  Lock,
  Wand2,
  Edit3,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CurrencyCode, Itinerary, Client, TourCrewCostConfig, ItineraryMealPlan } from '../../types';
import { compressAndReadImageFile, TRAVEL_HERO_PRESETS } from '../../utils/imageUtils';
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
import { AiItineraryDesignerModal } from './AiItineraryDesignerModal';
import { TourCrewCostsSetupSection } from './TourCrewCostsSetupSection';
import { MealPlanSelector } from './MealPlanSelector';
import { HeroHeaderDisplayToggle } from './HeroHeaderDisplayToggle';
import {
  ReviewerSetupFields,
  validateReviewerSetupFields,
} from './ReviewerSetupFields';
import { setupItineraryReviewer } from '../../firebase/reviewerService';

interface NewItineraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (tripId: string) => void;
}

export const NewItineraryModal: React.FC<NewItineraryModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const {
    addClient,
    clients,
    hotels,
    addItinerary,
    staff,
    suppliers,
    itineraries,
    supplierBookings,
    currentUser,
  } = useApp();

  const [creationMode, setCreationMode] = useState<'choice' | 'manual' | 'ai'>('choice');

  useEffect(() => {
    if (isOpen) {
      setCreationMode('choice');
      setCrewCostConfig({ ...DEFAULT_CREW_COST_CONFIG });
      setMealPlan('breakfast_daily');
      setHideMealsOnLiveLink(false);
      setShowHeroTitleAndDates(true);
    }
  }, [isOpen]);

  const [tourName, setTourName] = useState('');
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [isCreatingNewClient, setIsCreatingNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientCompany, setNewClientCompany] = useState('');
  const [startDate, setStartDate] = useState(
    new Date(Date.now() + 86400000 * 14).toISOString().split('T')[0]
  );
  const [partySize, setPartySize] = useState(2);
  const [totalPrice, setTotalPrice] = useState(18500);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [leadStaffId, setLeadStaffId] = useState(staff[0]?.id || '');
  const [daysCount, setDaysCount] = useState(5);
  const [pricingMode, setPricingMode] = useState<'package' | 'perPerson'>('package');
  const [guideSupplierId, setGuideSupplierId] = useState<string>('');
  const [guideSubmitError, setGuideSubmitError] = useState<string | null>(null);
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
  const [overview, setOverview] = useState('');
  const [itineraryDescription, setItineraryDescription] = useState('');
  const [highlights, setHighlights] = useState<string[]>([]);
  const [newHighlightInput, setNewHighlightInput] = useState('');
  const [heroImage, setHeroImage] = useState(
    'https://images.unsplash.com/photo-1544971587-b842c27f8e14?w=1200&auto=format&fit=crop&q=80'
  );
  const [isUploadingHeroPhoto, setIsUploadingHeroPhoto] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState<string | null>(null);
  const heroFileInputRef = useRef<HTMLInputElement>(null);
  const [logoUrl, setLogoUrl] = useState('');

  const computedEndDate = computeEndDateFromDuration(startDate, daysCount);
  const sortedSuppliers = getGuideSortedSuppliers(suppliers);
  const registeredGuides = sortedSuppliers.filter((s) => s.category === 'Guide');
  const otherSuppliers = sortedSuppliers.filter((s) => s.category !== 'Guide');

  const guideCheckMap = React.useMemo(() => {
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
        })
      );
    }
    return map;
  }, [suppliers, startDate, computedEndDate, itineraries, supplierBookings]);

  const selectedGuide = guideSupplierId
    ? suppliers.find((s) => s.id === guideSupplierId)
    : undefined;
  const selectedGuideCheck = guideSupplierId ? guideCheckMap.get(guideSupplierId) : undefined;

  const handleHeroFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingHeroPhoto(true);
    setHeroUploadError(null);
    try {
      const compressed = await compressAndReadImageFile(file, 1600, 1000, 0.85);
      setHeroImage(compressed);
    } catch (err: any) {
      setHeroUploadError(err.message || 'Failed to process photo.');
    } finally {
      setIsUploadingHeroPhoto(false);
      if (heroFileInputRef.current) heroFileInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  if (creationMode === 'ai') {
    return (
      <AiItineraryDesignerModal
        isOpen={isOpen}
        onClose={onClose}
        onCreated={onCreated}
        onSwitchToManual={() => setCreationMode('manual')}
      />
    );
  }

  if (creationMode === 'choice') {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                Itinerary Creation Mode
              </span>
              <h3 className="text-xl font-extrabold text-slate-900 mt-1.5">
                Would you like to use the AI Itinerary Builder?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Choose how you want to start designing this itinerary.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => setCreationMode('ai')}
              className="p-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-left border-2 border-amber-500 shadow-lg transition-all cursor-pointer space-y-2.5 group"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center">
                  <Wand2 className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                  Smart Scheduler
                </span>
              </div>
              <div>
                <div className="text-sm font-extrabold text-amber-300 group-hover:text-amber-200">
                  Yes — Use AI Builder
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                  Optionally select a series of <strong>Template Days</strong>, set weekday exclusions (e.g. no Fri/Sat), lock lunch &amp; gap timing rules, and auto-rearrange days to avoid <strong>Lone Provider</strong> clashes.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCreationMode('manual')}
              className="p-4 rounded-2xl bg-slate-50 hover:bg-white text-slate-900 text-left border-2 border-slate-200 hover:border-slate-400 transition-all cursor-pointer space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                  Classic Form
                </span>
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  No — Use Manual Builder
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Enter tour metadata manually and build each day activity-by-activity directly inside the studio workspace.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleAddHighlight = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newHighlightInput.trim();
    if (!trimmed) return;
    if (!highlights.includes(trimmed)) {
      setHighlights([...highlights, trimmed]);
    }
    setNewHighlightInput('');
  };

  const handleRemoveHighlight = (index: number) => {
    setHighlights(highlights.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveTourName = tourName.trim() || title.trim();
    const effectiveTitle = title.trim() || effectiveTourName;
    if (!effectiveTourName || !destination) return;

    // Hard check: prevent double-booking an appointed guide
    if (guideSupplierId) {
      const check = checkSupplierBlockedForDates({
        supplierId: guideSupplierId,
        startDate,
        endDate: computedEndDate,
        mode: 'guide',
        suppliers,
        itineraries,
        supplierBookings,
      });
      if (check.isBlocked) {
        setGuideSubmitError(check.reason || 'Selected guide is already booked on those dates.');
        return;
      }
    }
    setGuideSubmitError(null);

    const reviewerValidationError = validateReviewerSetupFields(reviewerEmail, reviewerPassword);
    if (reviewerValidationError) {
      setReviewerError(reviewerValidationError);
      return;
    }
    setReviewerError(null);

    let finalClientId = clientId;
    if (isCreatingNewClient && newClientName.trim()) {
      const createdClient: Client = {
        id: `client-${Date.now()}`,
        name: newClientName.trim(),
        email: newClientEmail.trim() || 'client@example.com',
        phone: newClientPhone.trim() || '+1 555-0100',
        companyOrFamily: newClientCompany.trim() || undefined,
        nationality: 'International',
        vipTier: 'Gold VIP',
        dietaryRestrictions: [],
        preferences: [],
        emergencyContact: { name: 'Family Office', phone: '', relationship: 'Emergency' },
        notes: 'Created during itinerary design',
        createdAt: new Date().toISOString(),
      };
      await addClient(createdClient);
      finalClientId = createdClient.id;
    }

    if (!finalClientId && clients.length > 0) {
      finalClientId = clients[0].id;
    }

    // Generate initial days safely in UTC
    const days = [];
    const safeDaysCount = Math.max(1, Number(daysCount) || 1);
    const startMs = Date.parse(`${startDate}T00:00:00Z`);

    const defaultDayMeals = mapItineraryMealPlanToDayMeals(mealPlan);

    for (let i = 1; i <= safeDaysCount; i++) {
      const dateStr = Number.isFinite(startMs)
        ? new Date(startMs + (i - 1) * 86400000).toISOString().split('T')[0]
        : startDate;

      days.push({
        id: `day-${Date.now()}-${i}`,
        dayNumber: i,
        date: dateStr,
        title: '',
        summary: '',
        hotelId: undefined,
        hotelName: undefined,
        mealsIncluded: defaultDayMeals,
        activities: [],
      });
    }

    const normalizedCrewConfig = normalizeCrewCostConfig(crewCostConfig);
    const initialGeneralProjectedCosts = syncCrewCostsIntoGeneralProjectedCosts(
      [],
      normalizedCrewConfig,
      {
        totalTourDays: safeDaysCount,
        currency,
        guideSupplierId: selectedGuide?.id || undefined,
        guideName: selectedGuide?.name || undefined,
        driverName: driverName.trim() || undefined,
      }
    );

    const newTripId = `trip-${Date.now()}`;
    let reviewerMeta: { hasReviewer?: boolean; reviewerSalt?: string } = {};

    if (reviewerEmail.trim() && reviewerPassword) {
      try {
        const res = await setupItineraryReviewer({
          tripId: newTripId,
          email: reviewerEmail,
          password: reviewerPassword,
          updatedBy: currentUser?.name || currentUser?.email || 'Staff Member',
        });
        reviewerMeta = {
          hasReviewer: res.hasReviewer,
          reviewerSalt: res.reviewerSalt,
        };
      } catch (err: any) {
        setReviewerError(err?.message || 'Failed to configure reviewer credentials.');
        return;
      }
    }

    const newTrip: Itinerary = {
      id: newTripId,
      code: `TO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      tourName: effectiveTourName,
      title: effectiveTitle,
      destination,
      startDate,
      endDate: computedEndDate,
      clientId: finalClientId,
      leadStaffId: leadStaffId || staff[0]?.id || '',
      partySize: Number(partySize),
      pricingMode,
      currency,
      totalClientPrice: Number(totalPrice),
      depositRequired: Math.round(Number(totalPrice) * 0.4),
      heroImage,
      logoUrl: logoUrl.trim() || undefined,
      guideSupplierId: selectedGuide?.id || undefined,
      guideName: selectedGuide?.name || undefined,
      driverName: driverName.trim() || undefined,
      status: 'Proposed',
      overview: overview.trim(),
      itineraryDescription: itineraryDescription.trim() || undefined,
      highlights: highlights,
      inclusions: [],
      exclusions: ['International business class flights', 'Discretionary gratuities'],
      mealPlan,
      hideMealsOnLiveLink: hideMealsOnLiveLink || undefined,
      showHeroTitleAndDates,
      crewCostConfig: hasAnyCrewCostConfigured(normalizedCrewConfig)
        ? normalizedCrewConfig
        : undefined,
      generalProjectedCosts: initialGeneralProjectedCosts,
      days,
      ...reviewerMeta,
      lastUpdated: new Date().toISOString(),
    };

    await addItinerary(newTrip);
    setReviewerEmail('');
    setReviewerPassword('');
    setReviewerError(null);
    onCreated(newTrip.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">Design New Private Itinerary</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreationMode('ai')}
              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Use AI Builder</span>
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 uppercase flex items-center justify-between">
                <span>Tour Name *</span>
                <span className="text-[10px] text-amber-600 font-semibold lowercase">project name</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Smith Family Mediterranean Odyssey 2026"
                value={tourName}
                onChange={(e) => {
                  setTourName(e.target.value);
                  if (!title) setTitle(e.target.value);
                }}
                className="w-full mt-1 px-3 py-2 text-xs border border-amber-300 bg-amber-50/30 rounded-lg font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase flex items-center justify-between">
                <span>Itinerary Title / Subtitle</span>
                <span className="text-[10px] text-slate-400 lowercase">dossier label</span>
              </label>
              <input
                type="text"
                placeholder="e.g. 7-Day Swiss Alps Grand Retreat & Helitour"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-800 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Destination *</label>
              <input
                type="text"
                required
                placeholder="e.g. Jerusalem, Galilee & Tel Aviv (Israel)"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-600 uppercase">Assigned Client *</label>
                <button
                  type="button"
                  onClick={() => setIsCreatingNewClient(!isCreatingNewClient)}
                  className="text-[11px] font-bold text-amber-600 hover:text-amber-700 underline cursor-pointer"
                >
                  {isCreatingNewClient ? '← Select Existing' : '+ Quick Add Client'}
                </button>
              </div>

              {!isCreatingNewClient ? (
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white outline-none font-medium"
                >
                  {clients.length === 0 ? (
                    <option value="">-- No clients registered --</option>
                  ) : (
                    clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.companyOrFamily ? `(${c.companyOrFamily})` : ''}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <div className="mt-1 p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900">
                    New Client Registration
                  </div>
                  <input
                    type="text"
                    required={isCreatingNewClient}
                    placeholder="Client Full Name *"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg font-bold text-slate-900 outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="email"
                      placeholder="Email address"
                      value={newClientEmail}
                      onChange={(e) => setNewClientEmail(e.target.value)}
                      className="w-full px-2 py-1 text-[11px] bg-white border border-amber-200 rounded-lg outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Phone / WhatsApp"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value)}
                      className="w-full px-2 py-1 text-[11px] bg-white border border-amber-200 rounded-lg outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Company or Family Office (optional)"
                    value={newClientCompany}
                    onChange={(e) => setNewClientCompany(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] bg-white border border-amber-200 rounded-lg outline-none"
                  />
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-600 uppercase">
              Dedicated Tour Concierge
            </label>
            <select
              value={leadStaffId}
              onChange={(e) => setLeadStaffId(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium"
            >
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} &bull; {s.role} ({s.department})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 uppercase">
                Journey Overview (Bespoke Client Narrative)
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Leave blank or write custom text</span>
            </div>
            <textarea
              rows={2}
              placeholder="Write your bespoke journey overview for the client rather than pre-populating generic themes..."
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500 outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-600 uppercase">
                Live Link Intro Description (Above Day 1)
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Optional &bull; Centered above Day 1 on live links</span>
            </div>
            <textarea
              rows={2}
              placeholder="e.g. Eight days from Tel Aviv to Jerusalem and the Galilee... All times are approximate and subject to change on the ground."
              value={itineraryDescription}
              onChange={(e) => setItineraryDescription(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500 outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 uppercase">
                Signature Highlights (Decide what if any to include)
              </label>
              <span className="text-[11px] text-slate-400 font-medium">Optional &bull; Zero themes by default</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Type signature highlight and click Add..."
                value={newHighlightInput}
                onChange={(e) => setNewHighlightInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddHighlight();
                  }
                }}
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500 outline-none"
              />
              <button
                type="button"
                onClick={handleAddHighlight}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
              >
                + Add
              </button>
            </div>
            {highlights.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {highlights.map((h, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-950 text-xs rounded-lg"
                  >
                    <span>{h}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveHighlight(i)}
                      className="text-amber-700 hover:text-red-600 font-bold ml-1 cursor-pointer"
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 italic mt-1">
                No signature highlights added. The client view will show a clean layout without forced themes.
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Days Duration</label>
              <input
                type="number"
                min={1}
                max={30}
                value={daysCount}
                onChange={(e) => setDaysCount(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Party Size</label>
              <input
                type="number"
                min={1}
                value={partySize}
                onChange={(e) => setPartySize(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Guide & Driver Assignment Section */}
          <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-amber-950 uppercase tracking-wider">
                Tour Operations Crew: Guide &amp; Chauffeur
              </span>
              <span className="text-[10px] font-bold text-amber-800">
                Blocks {startDate} &rarr; {computedEndDate}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center justify-between">
                  <span>Dedicated Tour Guide (Supplier)</span>
                </label>
                <select
                  value={guideSupplierId}
                  onChange={(e) => {
                    setGuideSupplierId(e.target.value);
                    setGuideSubmitError(null);
                  }}
                  className={`w-full mt-1 px-3 py-2 text-xs bg-white border rounded-xl font-bold outline-none ${
                    selectedGuideCheck?.isBlocked
                      ? 'border-rose-400 text-rose-900 focus:ring-2 focus:ring-rose-500/20'
                      : 'border-amber-300 text-slate-900 focus:ring-2 focus:ring-amber-500/20'
                  }`}
                >
                  <option value="">-- Assign Later / No Dedicated Guide --</option>
                  {registeredGuides.length > 0 && (
                    <optgroup label="Registered Guide Suppliers">
                      {registeredGuides.map((s) => {
                        const check = guideCheckMap.get(s.id);
                        const blocked = Boolean(check?.isBlocked);
                        return (
                          <option key={s.id} value={s.id} disabled={blocked}>
                            {s.name} {blocked ? `🔒 (${formatShortBlockLabel(check!)})` : '✓ Available'}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {otherSuppliers.length > 0 && (
                    <optgroup label="Other Registered Suppliers">
                      {otherSuppliers.map((s) => {
                        const check = guideCheckMap.get(s.id);
                        const blocked = Boolean(check?.isBlocked);
                        return (
                          <option key={s.id} value={s.id} disabled={blocked}>
                            {s.name} ({s.category}) {blocked ? `🔒 (${formatShortBlockLabel(check!)})` : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
                {registeredGuides.length === 0 && (
                  <p className="text-[10px] text-amber-800 mt-1 font-medium">
                    Tip: Add guides under <strong>Suppliers &rarr; Add Supplier (Category: Guide)</strong> to appoint and block them here.
                  </p>
                )}
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase">Dedicated Chauffeur / Driver</label>
                <input
                  type="text"
                  placeholder="e.g. Ehud Luxury Fleet"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs bg-white border border-amber-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-amber-500/20 outline-none"
                />
              </div>
            </div>

            {/* Live Guide Availability Status Banner */}
            {(selectedGuideCheck?.isBlocked || guideSubmitError) && (
              <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-xl text-[11px] text-rose-900 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{guideSubmitError || selectedGuideCheck?.reason}</span>
              </div>
            )}

            {selectedGuide && !selectedGuideCheck?.isBlocked && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-[11px] text-emerald-900 font-semibold flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <Lock className="w-3 h-3 inline mr-1 text-emerald-700" />
                  <strong>{selectedGuide.name}</strong> is free for all {daysCount} days ({startDate} &rarr; {computedEndDate}) and will be <strong>blocked out</strong> across the system so they cannot be double-booked.
                </span>
              </div>
            )}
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

          <ReviewerSetupFields
            reviewerEmail={reviewerEmail}
            reviewerPassword={reviewerPassword}
            onEmailChange={(val) => {
              setReviewerEmail(val);
              if (reviewerError) setReviewerError(null);
            }}
            onPasswordChange={(val) => {
              setReviewerPassword(val);
              if (reviewerError) setReviewerError(null);
            }}
            error={reviewerError}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Pricing Mode</label>
              <select
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as 'package' | 'perPerson')}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold text-slate-900"
              >
                <option value="package">One cost for all participants</option>
                <option value="perPerson">Per person cost</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">
                {pricingMode === 'package' ? 'Total Package Price' : 'Per Person Price'}
              </label>
              <input
                type="number"
                value={totalPrice}
                onChange={(e) => setTotalPrice(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600 uppercase">Billing Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="ILS">ILS (₪)</option>
                <option value="CHF">CHF (Fr)</option>
              </select>
            </div>
          </div>

          {/* Hero Photo Section with Device Upload Button */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-amber-500" />
                <span>Hero Photo (Tour Cover Banner)</span>
              </label>
              <span className="text-[10px] text-slate-400 font-medium">
                Displayed on itinerary cover &amp; live client portal
              </span>
            </div>

            {/* Live Preview & Upload Control */}
            <div className="relative h-28 sm:h-36 w-full rounded-xl overflow-hidden border border-slate-200 shadow-inner bg-slate-900 group">
              <img
                src={heroImage}
                alt="Hero Preview"
                className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300"
                onError={(e) => {
                  (e.target as HTMLImageElement).src =
                    'https://images.unsplash.com/photo-1544971587-b842c27f8e14?w=1200&auto=format&fit=crop&q=80';
                }}
              />
              <div className="absolute inset-0 bg-black/40 group-hover:bg-black/50 transition-colors flex items-center justify-center p-3">
                <input
                  ref={heroFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleHeroFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => heroFileInputRef.current?.click()}
                  disabled={isUploadingHeroPhoto}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-lg transition-transform hover:scale-105 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isUploadingHeroPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Optimizing Photo...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                      <span>Upload Photo from Device</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {heroUploadError && (
              <p className="text-xs text-rose-600 font-semibold">{heroUploadError}</p>
            )}

            {/* Quick Travel Photography Presets */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>Or Pick Destination Photo Preset:</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TRAVEL_HERO_PRESETS.slice(0, 5).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setHeroImage(preset.url)}
                    className={`px-2.5 py-1 text-[11px] rounded-lg font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                      heroImage === preset.url
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{preset.title.split(' ')[0]}</span>
                    {heroImage === preset.url && <Check className="w-3 h-3 stroke-[3]" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Fallback Direct URL */}
            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase">
                Custom Image Web URL
              </label>
              <input
                type="url"
                value={heroImage}
                onChange={(e) => setHeroImage(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                className="w-full mt-0.5 px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <HeroHeaderDisplayToggle
              value={showHeroTitleAndDates}
              onChange={setShowHeroTitleAndDates}
              compact
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-600 uppercase">
              Particular Itinerary Logo URL (Optional)
            </label>
            <input
              type="url"
              placeholder="https://example.com/client-or-partner-logo.png (leave blank if none)"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              className="w-full mt-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(selectedGuideCheck?.isBlocked)}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer"
            >
              Create &amp; Open Designer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
