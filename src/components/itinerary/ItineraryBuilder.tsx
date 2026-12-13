import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Plus,
  Trash2,
  Edit2,
  Building,
  Building2,
  Sparkles,
  Save,
  ArrowLeft,
  ExternalLink,
  AlertTriangle,
  Star,
  Users,
  DollarSign,
  ChevronDown,
  ChevronUp,
  X,
  Check,
  CheckCircle2,
  Command,
  Table,
  LayoutGrid,
  Tag,
  BookOpen,
  Edit3,
  Share2,
  FileText,
  Compass,
  ArrowDown,
  Briefcase,
  Camera,
  Lock,
  Wand2,
  BookmarkPlus,
  Layers,
  ShieldCheck,
  ClipboardCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HotelDetailModal } from './HotelDetailModal';
import { HotelCostModal } from './HotelCostModal';
import { GenerateClientLinkModal } from './GenerateClientLinkModal';
import { VisualTimelinePlanner } from './VisualTimelinePlanner';

import { InternalBookingMarker, getBookingStatusDetails } from './InternalBookingMarker';
import { CtrlActivityAutoInserterModal } from './CtrlActivityAutoInserterModal';
import { ShiftKeywordListener } from './ShiftKeywordListener';
import { ItineraryLogoModal } from './ItineraryLogoModal';
import { ItineraryHeroPhotoModal } from './ItineraryHeroPhotoModal';
import { DayBannerPhotoModal } from './DayBannerPhotoModal';
import { GeneralProjectedCostsSection } from './GeneralProjectedCostsSection';
import { PriceEditModal } from './PriceEditModal';
import { SimulationToolModal } from './SimulationToolModal';
import { FieldEditorModal } from './FieldEditorModal';
import { AiItineraryDesignerModal } from './AiItineraryDesignerModal';
import { DayTemplateEditorModal } from './DayTemplateEditorModal';
import { TemplateDaysBackendManager } from './TemplateDaysBackendManager';
import { GuideAccessModal } from './GuideAccessModal';
import { Image as ImageIcon } from 'lucide-react';
import { TourStatusSelector } from '../common/TourStatusSelector';
import { sortActivitiesChronologically } from '../../utils/itinerarySortUtils';
import { TourGeneralNotesSection } from './TourGeneralNotesSection';
import { stripPlaceholderActivityDescription } from '../../utils/activityDescriptionUtils';
import {
  ActivityCatalogItem,
  HotelInfo,
  Itinerary,
  ItineraryActivity,
  ItineraryDay,
} from '../../types';
import { resolveSavedActivityCost } from '../../utils/costUtils';
import {
  checkSupplierBlockedForDates,
  formatShortBlockLabel,
  getGuideSortedSuppliers,
  resolveTripGuideSupplierId,
} from '../../utils/guideAvailability';
import {
  formatBannerDayDate,
  formatBannerDayTag,
  mapItineraryMealPlanToDayMeals,
} from '../../utils/mealPlanUtils';
import { DayMealsEditor } from './DayMealsEditor';
import { MealPlanSelector } from './MealPlanSelector';
import { HeroHeaderDisplayToggle } from './HeroHeaderDisplayToggle';
import { DayOperatorNotesEditor } from './DayOperatorNotesEditor';
import { ItineraryReviewerModal } from './ItineraryReviewerModal';
import { subscribeReviewCommentsForStaff } from '../../firebase/reviewerService';
import { FeedbackSurveyModal } from './FeedbackSurveyModal';
import { subscribeFeedbackSurveyResponses } from '../../firebase/feedbackSurveyService';
import {
  OptionalActivityFields,
  sanitizeOptionalParticipants,
} from './OptionalActivityFields';
import { DayOptionalParticipantsNote } from './DayOptionalParticipantsNote';

// Force rebuild 2026-10-29


const DAY_MS = 24 * 60 * 60 * 1000;

function parseCalendarDate(value: string): number {
  console.log('Parsing date:', value);
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Enter valid start and end dates.');
  }

  const time = Date.parse(`${value}T00:00:00Z`);

  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== value
  ) {
    throw new Error('Enter valid start and end dates.');
  }

  return time;
}

function buildDaysForDateRange(
  existingDays: ItineraryDay[],
  startDate: string,
  endDate: string
): { days: ItineraryDay[], daysToRemove: ItineraryDay[] } {
  const start = parseCalendarDate(startDate);
  const end = parseCalendarDate(endDate);

  if (end < start) {
    throw new Error('The end date cannot be before the start date.');
  }

  // Both start and end dates are itinerary days.
  const count = Math.floor((end - start) / DAY_MS) + 1;

  if (count > 1000) {
    throw new Error('The selected date range is too long.');
  }

  const daysByDate = new Map<string, ItineraryDay>();
  const daysToRemove: ItineraryDay[] = [];

  for (const day of existingDays || []) {
    console.log('Validating day:', day.id, day.date);
    parseCalendarDate(day.date);

    if (daysByDate.has(day.date)) {
      throw new Error(
        `More than one itinerary day is recorded for ${day.date}. ` +
        'No changes were saved. Please resolve the duplicate first.'
      );
    }

    if (day.date < startDate || day.date > endDate) {
      daysToRemove.push(day);
      continue;
    }

    daysByDate.set(day.date, day);
  }

  const days = Array.from({ length: count }, (_, index) => {
    const date = new Date(start + index * DAY_MS)
      .toISOString()
      .slice(0, 10);

    const existing = daysByDate.get(date);

    // Calculate the correct day number based on the relative date to start
    const dayNumber = Math.floor((parseCalendarDate(date) - start) / DAY_MS) + 1;

    if (existing) {
      // Preserve the existing day ID, title, activities, hotels, booking
      // information and all other fields. Update its day number.
      return { ...existing, dayNumber: dayNumber };
    }

    return {
      id: `day-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
      dayNumber: dayNumber,
      date,
      title: '',
      summary: '',
      activities: [],
    };
  });

  return { days, daysToRemove };
}


interface ItineraryBuilderProps {
  tripId: string;
  onBack: () => void;
}

export const ItineraryBuilder: React.FC<ItineraryBuilderProps> = ({ tripId, onBack }) => {
  const {
    itineraries,
    updateItinerary,
    addDayToItinerary,
    updateDayInItinerary,
    deleteDayFromItinerary,
    addActivityToDay,
    updateActivityInDay,
    deleteActivityFromDay,
    updateActivityBookingStatus,
    staff,
    hotels,
    addHotel,
    suppliers,
    clients,
    openClientPortal,
    openGuidePortal,
    openSurveyPortal,
    conflicts,
    activityCatalog,
    addActivityCatalogItem,
    hasFullFinancialView,
    passports,
    setActiveView,
    addExpense,
    updateExpense,
    deleteExpense,
    expenses,
    addInvoiceReminder,
    supplierBookings,
    dayTemplates,
    currentUser,
  } = useApp();

  const trip = itineraries.find((t) => t.id === tripId);
  const tourParticipantNames = useMemo(
    () =>
      passports
        .filter((p) => p.tripId === tripId)
        .map((p) => p.participantName)
        .filter(Boolean),
    [passports, tripId]
  );
  const totalDays = useMemo(() => {
    if (!trip) return 0;
    const start = new Date(trip.startDate + 'T00:00:00Z');
    const end = new Date(trip.endDate + 'T00:00:00Z');
    const diffTime = end.getTime() - start.getTime();
    return Math.max(1, Math.floor(diffTime / DAY_MS) + 1);
  }, [trip]);
  const [selectedHotelForModal, setSelectedHotelForModal] = useState<HotelInfo | null>(null);
  const [plannerMode, setPlannerMode] = useState<
    'visual_timeline' | 'classic_list' | 'large_table' | 'templates_backend'
  >('visual_timeline');
  const [selectedLargeTableDayId, setSelectedLargeTableDayId] = useState<string>(trip?.days[0]?.id || '');
  const [isReviewerModalOpen, setIsReviewerModalOpen] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isFeedbackSurveyModalOpen, setIsFeedbackSurveyModalOpen] = useState(false);
  const [surveyResponsesCount, setSurveyResponsesCount] = useState(0);
  const [bannerDayToEdit, setBannerDayToEdit] = useState<ItineraryDay | null>(null);
  const [isEditingLiveIntro, setIsEditingLiveIntro] = useState(false);
  const [liveIntroDraft, setLiveIntroDraft] = useState('');
  const [isSavingLiveIntro, setIsSavingLiveIntro] = useState(false);

  React.useEffect(() => {
    setIsEditingLiveIntro(false);
    setBannerDayToEdit(null);
  }, [trip?.id]);
  const [reviewerCommentsCount, setReviewerCommentsCount] = useState(0);
  const [openReviewerCommentsCount, setOpenReviewerCommentsCount] = useState(0);

  React.useEffect(() => {
    if (!trip?.id || !currentUser) {
      setReviewerCommentsCount(0);
      setOpenReviewerCommentsCount(0);
      return;
    }
    const unsub = subscribeReviewCommentsForStaff(trip.id, (items) => {
      setReviewerCommentsCount(items.length);
      setOpenReviewerCommentsCount(items.filter((c) => !c.resolved).length);
    });
    return () => unsub();
  }, [trip?.id, currentUser]);

  React.useEffect(() => {
    if (!trip?.id || !currentUser) {
      setSurveyResponsesCount(0);
      return;
    }
    const unsub = subscribeFeedbackSurveyResponses(trip.id, (items) => {
      setSurveyResponsesCount(items.length);
    });
    return () => unsub();
  }, [trip?.id, currentUser]);

  // New activity state & catalog linking
  const [activeDayIdForNewActivity, setActiveDayIdForNewActivity] = useState<string | null>(null);
  const [newActivitySourceMode, setNewActivitySourceMode] = useState<'library' | 'custom'>('library');
  const [newActivitySelectedLibraryId, setNewActivitySelectedLibraryId] = useState<string>('');
  const [saveCustomToLibrary, setSaveCustomToLibrary] = useState<boolean>(true);
  const [customLibraryKeyword, setCustomLibraryKeyword] = useState<string>('');
  const [newActivityData, setNewActivityData] = useState<Partial<ItineraryActivity>>({
    title: '',
    startTime: '09:00',
    endTime: '11:00',
    location: '',
    description: '',
    category: '',
    included: true,
    costToClient: undefined,
    ourCost: undefined,
    isOptional: false,
    optionalParticipants: [],
    currency: 'USD',
    bookingStatus: 'to be booked',
    assignedBookingStaffId: '',
    bookingDeadline: '',
    internalNotes: '',
    address: '',
    contactPhone: '',
    otherNotes: '',
    includeInFeedbackSurvey: false,
  });

  const handleSelectLibraryItemInBuilder = (catalogItemId: string) => {
    setNewActivitySelectedLibraryId(catalogItemId);
    if (!catalogItemId) {
      setNewActivityData((prev) => ({
        ...prev,
        title: '',
        description: '',
        supplierId: '',
        category: '',
        costEstimate: 0,
      }));
      return;
    }
    const item = activityCatalog.find((a) => a.id === catalogItemId);
    if (item) {
      const startH = parseInt((newActivityData.startTime || '09:00').split(':')[0], 10);
      const durationHours = Math.max(1, Math.round(item.durationHours));
      const endH = Math.min(23, startH + durationHours);
      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      const endStr = `${pad(endH)}:00`;

      setNewActivityData((prev) => ({
        ...prev,
        title: item.name,
        description: stripPlaceholderActivityDescription(item.description),
        category: item.category || '',
        location: '',
        supplierId: item.supplierId || '',
        costEstimate: item.costEstimate ?? 0,
        endTime: endStr,
      }));
    }
  };

  // Edit existing activity state
  const [editingActivity, setEditingActivity] = useState<{ dayId: string; activity: ItineraryActivity } | null>(null);

  React.useEffect(() => {
    if (editingActivity) {
      console.log('Editing activity:', editingActivity.activity);
    }
  }, [editingActivity]);


  // Quick 1-click Cost to Me changer state
  const [quickCostModalActivity, setQuickCostModalActivity] = useState<{
    dayId: string;
    activity: ItineraryActivity;
    cost: number;
  } | null>(null);

  // Edit Day state
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [editingDayTitle, setEditingDayTitle] = useState('');
  const [editingDaySummary, setEditingDaySummary] = useState('');

  // Add Hotel modal state
  const [isAddHotelModalOpen, setIsAddHotelModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [newHotel, setNewHotel] = useState<Partial<HotelInfo>>({
    name: '',
    city: trip?.destination.split(',')[0] || 'Jerusalem',
    country: 'Israel',
    address: '',
    starRating: 5,
    boardBasis: 'Bed & Breakfast',
    currency: trip?.currency || 'USD',
    amenities: ['Free Wi-Fi', 'Luxury Spa', 'Concierge Butler', 'Swimming Pool', 'Fine Dining'],
    description: '',
    checkInTime: '15:00',
    checkOutTime: '11:00',
    imageUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
    galleryUrls: ['https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80'],
    contactPhone: '+972 3 555 1234',
    costBasis: 'global',
    ourCost: 0,
  });

  // Edit trip basic info state
  const [editingField, setEditingField] = useState<{ field: string; title: string; type: 'text' | 'number' | 'date'; value: string | number } | null>(null);
  const [fieldEditorError, setFieldEditorError] = useState<string | null>(null);
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [newActivitySupplierError, setNewActivitySupplierError] = useState<string | null>(null);
  const [headerTitle, setHeaderTitle] = useState(trip?.title || '');
  const [headerDestination, setHeaderDestination] = useState(trip?.destination || '');
  const [headerPrice, setHeaderPrice] = useState(trip?.totalClientPrice || 0);
  const [headerPartySize, setHeaderPartySize] = useState(trip?.partySize || 1);
  const [headerStartDate, setHeaderStartDate] = useState(trip?.startDate || '');
  const [headerEndDate, setHeaderEndDate] = useState(trip?.endDate || '');
  const [headerStatus, setHeaderStatus] = useState(trip?.status || 'Draft');
  const [headerGuideSupplierId, setHeaderGuideSupplierId] = useState<string>(() =>
    trip ? resolveTripGuideSupplierId(trip, suppliers) || '' : ''
  );
  const [headerGuide, setHeaderGuide] = useState(trip?.guideName || '');
  const [headerDriver, setHeaderDriver] = useState(trip?.driverName || '');
  const [headerPricingMode, setHeaderPricingMode] = useState<'package' | 'perPerson'>(trip?.pricingMode || 'package');
  const [headerHotelId, setHeaderHotelId] = useState<string>(() => {
    return trip?.days.find((d) => d.hotelId)?.hotelId || '';
  });

  // Keep header states in sync when trip loads from Cloud Firestore
  React.useEffect(() => {
    if (trip && !isEditingHeader) {
      setHeaderTitle(trip.title);
      setHeaderDestination(trip.destination);
      setHeaderPrice(trip.totalClientPrice);
      setHeaderPartySize(trip.partySize || 1);
      setHeaderStartDate(trip.startDate);
      setHeaderEndDate(trip.endDate);
      setHeaderStatus(trip.status);
      setHeaderGuideSupplierId(resolveTripGuideSupplierId(trip, suppliers) || '');
      setHeaderGuide(trip.guideName || '');
      setHeaderDriver(trip.driverName || '');
      setHeaderPricingMode(trip.pricingMode || 'package');
      setHeaderHotelId(trip.days.find((d) => d.hotelId)?.hotelId || '');
    }
  }, [trip, isEditingHeader, suppliers]);

  const [isItineraryLogoModalOpen, setIsItineraryLogoModalOpen] = useState(false);
  const [isHeroPhotoModalOpen, setIsHeroPhotoModalOpen] = useState(false);
  const [isAiDesignerOpen, setIsAiDesignerOpen] = useState(false);
  const [aiPreselectedTemplateIds, setAiPreselectedTemplateIds] = useState<string[] | undefined>(undefined);
  const [templateDayToSave, setTemplateDayToSave] = useState<ItineraryDay | null>(null);

  // Change Hotel at which client is staying modal state
  const [isChangeHotelModalOpen, setIsChangeHotelModalOpen] = useState(false);
  const [originalTargetHotelId, setOriginalTargetHotelId] = useState<string>(''); 
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
  const [isSimulationModalOpen, setIsSimulationModalOpen] = useState(false);
  const [targetHotelId, setTargetHotelId] = useState<string>('');
  const [targetHotelCustomName, setTargetHotelCustomName] = useState<string>('');
  const [targetHotelOurCost, setTargetHotelOurCost] = useState<number>(0);
  const [targetHotelCostBasis, setTargetHotelCostBasis] = useState<'global' | 'perPerson'>('global');
  const [selectedDayIdsForHotel, setSelectedDayIdsForHotel] = useState<string[]>([]);
  const [applyToAllNights, setApplyToAllNights] = useState<boolean>(true);
  const [hotelChangeSuccessMsg, setHotelChangeSuccessMsg] = useState<string | null>(null);
  const [pendingHotelAssignment, setPendingHotelAssignment] = useState<{
    hotelId: string;
    hotelName: string;
    targetDays: ItineraryDay[];
  } | null>(null);

  // Daily hotel entry prompt and inputs
  const [dayHotelInputs, setDayHotelInputs] = useState<Record<string, string>>({});
  const [dayHotelCostBasis, setDayHotelCostBasis] = useState<Record<string, 'global' | 'perPerson'>>({});
  const [dayHotelCostAmount, setDayHotelCostAmount] = useState<Record<string, number>>({});
  const [editingHotelDays, setEditingHotelDays] = useState<Record<string, boolean>>({});
  const [hotelFeedback, setHotelFeedback] = useState<Record<string, string>>({});

  const daysMissingHotel = useMemo(() => {
    if (!trip?.days) return [];
    return trip.days.filter((d) => {
      const hasName = Boolean(d.hotelName && d.hotelName.trim());
      const hasObj = Boolean(d.hotelId && hotels.some((h) => h.id === d.hotelId));
      return !hasName && !hasObj;
    });
  }, [trip, hotels]);

  const hotelNames = useMemo(() => {
    if (!trip?.days) return [];
    const list = Array.from(new Set(trip.days.map((d) => d.hotelName).filter(Boolean))) as string[];
    return list;
  }, [trip]);
  const handleOpenChangeHotelModal = () => {
    // Only look at days up to the second to last day
    const eligibleDays = trip?.days.slice(0, -1) || [];
    
    // Find a hotel already assigned to one of these days to pre-fill
    const firstAssigned = eligibleDays.find((d) => d.hotelId || d.hotelName);
    
    const hotelId = firstAssigned?.hotelId || '';
    setTargetHotelId(hotelId);
    setOriginalTargetHotelId(hotelId); // NEW
    setTargetHotelCustomName(firstAssigned?.hotelName || '');
    setTargetHotelOurCost(firstAssigned?.ourCost || 0);
    setTargetHotelCostBasis(firstAssigned?.costBasis || 'global');
    
    // Select days that already have this hotel assigned
    const initiallySelected = eligibleDays
      .filter(d => (firstAssigned?.hotelId && d.hotelId === firstAssigned.hotelId) || 
                   (firstAssigned?.hotelName && d.hotelName === firstAssigned.hotelName))
      .map(d => d.id);
      
    setSelectedDayIdsForHotel(initiallySelected);
    setApplyToAllNights(initiallySelected.length === eligibleDays.length);
    setIsChangeHotelModalOpen(true);
  };

  const handleApplyHotelChange = async () => {
    if (!trip) return;
    const customName = targetHotelCustomName.trim();
    const selectedHotelObj = hotels.find((h) => h.id === targetHotelId);

    let assignedId = targetHotelId;
    let assignedName = selectedHotelObj ? selectedHotelObj.name : customName;

    // ... (Hotel creation logic remains same)
    if (customName && !selectedHotelObj) {
      const match = hotels.find((h) => h.name.toLowerCase() === customName.toLowerCase());
      if (match) {
        assignedId = match.id;
        assignedName = match.name;
      } else {
        const newHotelId = `hotel-${Date.now()}`;
        const newHotel: HotelInfo = {
          id: newHotelId,
          name: customName,
          city: trip.destination.split(',')[0]?.trim() || 'Local Area',
          country: trip.destination.split(',')[1]?.trim() || 'Israel',
          address: `${customName}, ${trip.destination}`,
          starRating: 5,
          imageUrl:
            'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
          galleryUrls: [
            'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
          ],
          description: `Accommodations at ${customName}.`,
          roomType: 'Deluxe Room',
          boardBasis: 'Bed & Breakfast',
          amenities: ['Free WiFi', 'Breakfast Included', 'Concierge Service'],
          checkInTime: '15:00',
          checkOutTime: '11:00',
          contactPhone: '+972 2-555-0100',
          pricePerNight: 450,
          currency: trip.currency || 'USD',
        };
        addHotel(newHotel);
        assignedId = newHotelId;
        assignedName = customName;
      }
    }

    const newDays: ItineraryDay[] = trip.days.map((day): ItineraryDay => {
        const isTargetDay = (applyToAllNights ? day.dayNumber !== trip.days.length : selectedDayIdsForHotel.includes(day.id)) && day.dayNumber !== trip.days.length;
        const isDeselected = originalTargetHotelId && day.hotelId === originalTargetHotelId && !selectedDayIdsForHotel.includes(day.id) && assignedId === originalTargetHotelId;
        
        if (isTargetDay) {
            return { 
                ...day, 
                hotelId: assignedId || undefined, 
                hotelName: assignedName || undefined, 
                costBasis: targetHotelCostBasis as 'global' | 'perPerson', 
                ourCost: targetHotelOurCost, 
                hotelStays: undefined 
            };
        }
        if (isDeselected) {
            return { 
                ...day, 
                hotelId: undefined, 
                hotelName: undefined, 
                hotelStays: undefined, 
                costBasis: 'global', 
                ourCost: 0 
            };
        }
        return day;
    });

    const updatedTrip = { ...trip, days: newDays };
    await updateItinerary(updatedTrip);
    
    setHotelChangeSuccessMsg(`Successfully updated hotel and costs to "${assignedName}"!`);
    setTimeout(() => setHotelChangeSuccessMsg(null), 3500);
    setIsChangeHotelModalOpen(false);
  };

  // Ctrl + Activity Name Auto-Inserter Modal State
  const [isCtrlInserterOpen, setIsCtrlInserterOpen] = useState(false);
  const [ctrlInserterQuery, setCtrlInserterQuery] = useState('');
  const [ctrlInserterDayId, setCtrlInserterDayId] = useState<string | undefined>(undefined);

  // Global Keyboard Listener for holding Ctrl and typing activity name
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is in an existing input or textarea unless Ctrl is held with space/k
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        // Reserved standard browser combos we should avoid overriding: Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+Z, Ctrl+A, Ctrl+R
        const keyLower = e.key.toLowerCase();
        const reservedKeys = ['c', 'v', 'x', 'z', 'a', 'r', 'w', 't', 'p', 's', 'f', 'o', 'n'];

        if (e.key === ' ' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          setCtrlInserterQuery('');
          setIsCtrlInserterOpen(true);
        } else if (e.key.length === 1 && !reservedKeys.includes(keyLower) && !isInput) {
          e.preventDefault();
          setCtrlInserterQuery(e.key);
          setIsCtrlInserterOpen(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!trip) {
    return (
      <div className="p-8 text-center">
        <p className="text-slate-500">Trip not found.</p>
        <button onClick={onBack} className="mt-3 px-4 py-2 bg-slate-900 text-white rounded-lg text-xs">
          Back
        </button>
      </div>
    );
  }

  // Check if this trip is involved in any detected conflicts
  const tripConflicts = conflicts.filter(
    (c) => c.tripId1 === trip.id || c.tripId2 === trip.id
  );

  const sortedSuppliers = getGuideSortedSuppliers(suppliers);
  const registeredGuides = sortedSuppliers.filter((s) => s.category === 'Guide');
  const otherSuppliers = sortedSuppliers.filter((s) => s.category !== 'Guide');

  const headerGuideCheck = headerGuideSupplierId && headerStatus !== 'Cancelled'
    ? checkSupplierBlockedForDates({
        supplierId: headerGuideSupplierId,
        startDate: headerStartDate,
        endDate: headerEndDate,
        mode: 'guide',
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId: trip.id,
      })
    : null;

  const handleSaveHeader = () => {
    setHeaderError(null);
    try {
      // Generate days based on start/end dates using UTC to avoid timezone shifts
      let result: { days: ItineraryDay[], daysToRemove: ItineraryDay[] };

      // Calculate shift to preserve activities
      const oldStart = parseCalendarDate(trip.startDate);
      const newStart = parseCalendarDate(headerStartDate);
      const shiftDays = Math.round((newStart - oldStart) / DAY_MS);

      const shiftedDays = (trip.days || []).map((day) => {
        const d = new Date(day.date + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + shiftDays);
        return { ...day, date: d.toISOString().slice(0, 10) };
      });

      try {
        result = buildDaysForDateRange(
          shiftedDays,
          headerStartDate,
          headerEndDate
        );
      } catch (error) {
        setHeaderError(error instanceof Error ? error.message : String(error));
        return;
      }

      // Hard block if chosen guide is unavailable across [headerStartDate .. headerEndDate]
      if (headerGuideSupplierId && headerStatus !== 'Cancelled') {
        const guideCheck = checkSupplierBlockedForDates({
          supplierId: headerGuideSupplierId,
          startDate: headerStartDate,
          endDate: headerEndDate,
          mode: 'guide',
          suppliers,
          itineraries,
          supplierBookings,
          excludeTripId: trip.id,
        });
        if (guideCheck.isBlocked) {
          setHeaderError(guideCheck.reason || 'Selected guide is blocked on overlapping dates.');
          return;
        }
      }

      // Also guard shifted day activity exclusive suppliers
      if (headerStatus !== 'Cancelled') {
        for (const day of result.days) {
          for (const act of day.activities || []) {
            if (!act.supplierId || (act.bookingStatus || '').toLowerCase() === 'cancelled') continue;
            const actCheck = checkSupplierBlockedForDates({
              supplierId: act.supplierId,
              startDate: day.date,
              endDate: day.date,
              mode: 'booking',
              suppliers,
              itineraries,
              supplierBookings,
              excludeTripId: trip.id,
            });
            if (actCheck.isBlocked) {
              setHeaderError(`Day ${day.dayNumber} (${day.date}) "${act.title}": ${actCheck.reason}`);
              return;
            }
          }
        }
      }

      if (result.daysToRemove.length > 0) {
        const hasActivitiesToRemove = result.daysToRemove.some(
          (d) => (d.activities || []).length > 0
        );
        if (hasActivitiesToRemove && !headerError) {
          // Proceed cleanly after preserving non-removed days
        }
      }

      const selectedGuideSup = headerGuideSupplierId
        ? suppliers.find((s) => s.id === headerGuideSupplierId)
        : undefined;

      updateItinerary({
        ...trip,
        title: headerTitle,
        tourName: headerTitle,
        destination: headerDestination,
        totalClientPrice: Number(headerPrice),
        status: headerStatus,
        guideSupplierId: selectedGuideSup?.id || (headerGuideSupplierId || undefined),
        guideName: selectedGuideSup?.name || (headerGuideSupplierId ? headerGuide.trim() || undefined : undefined),
        driverName: headerDriver.trim() || undefined,
        partySize: headerPartySize,
        pricingMode: headerPricingMode,
        startDate: headerStartDate,
        endDate: headerEndDate,
        days: result.days,
      });
      setIsEditingHeader(false);
    } catch (err) {
      setHeaderError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddDay = () => {
    const nextDayNum = totalDays + 1;
    const lastDay = trip.days[trip.days.length - 1];
    let nextDate = trip.startDate;
    if (lastDay) {
      const d = new Date(lastDay.date);
      d.setDate(d.getDate() + 1);
      nextDate = d.toISOString().split('T')[0];
    }

    // Update trip endDate to reflect the additional day
    const dEnd = new Date(trip.endDate);
    dEnd.setDate(dEnd.getDate() + 1);
    const newEndDate = dEnd.toISOString().split('T')[0];
    updateItinerary({ ...trip, endDate: newEndDate });

    const newDay: ItineraryDay = {
      id: `day-${Date.now()}`,
      dayNumber: nextDayNum,
      date: nextDate,
      title: '',
      summary: '',
      hotelId: undefined,
      hotelName: undefined,
      mealsIncluded: mapItineraryMealPlanToDayMeals(trip.mealPlan),
      activities: [],
    };
    addDayToItinerary(trip.id, newDay);
  };

  const handleSaveDayEdit = (dayId: string) => {
    const day = trip.days.find((d) => d.id === dayId);
    if (!day) return;
    updateDayInItinerary(trip.id, {
      ...day,
      title: editingDayTitle.trim(),
      summary: editingDaySummary,
    });
    setEditingDayId(null);
  };

  const handleSaveHotelForDay = (dayId: string) => {
    if (!trip) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (!targetDay || targetDay.dayNumber === trip.days.length) return;

    const rawInput = dayHotelInputs[dayId];
    const currentName = targetDay.hotelName || hotels.find((h) => h.id === targetDay.hotelId)?.name || '';
    const hotelName = (rawInput !== undefined ? rawInput : currentName).trim();

    if (!hotelName) {
      updateDayInItinerary(trip.id, {
        ...targetDay,
        hotelId: undefined,
        hotelName: undefined,
        hotelStays: undefined,
        costBasis: 'global',
        ourCost: 0,
      });
      setDayHotelInputs((prev) => ({ ...prev, [dayId]: '' }));
      setDayHotelCostBasis((prev) => ({ ...prev, [dayId]: 'global' }));
      setDayHotelCostAmount((prev) => ({ ...prev, [dayId]: 0 }));
      setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
      return;
    }

    const existingMatch = hotels.find(
      (h) => h.name.toLowerCase() === hotelName.toLowerCase()
    );

    let assignedHotelId = existingMatch?.id;

    updateDayInItinerary(trip.id, {
      ...targetDay,
      hotelId: assignedHotelId || '',
      hotelName: hotelName,
      costBasis: dayHotelCostBasis[dayId] || targetDay.costBasis || 'global',
      ourCost: Number(dayHotelCostAmount[dayId] || targetDay.ourCost || 0),
    });

    setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
    setDayHotelInputs((prev) => ({ ...prev, [dayId]: hotelName }));
    setHotelFeedback((prev) => ({ ...prev, [dayId]: `Saved: ${hotelName}` }));
    setTimeout(() => {
      setHotelFeedback((prev) => {
        const next = { ...prev };
        delete next[dayId];
        return next;
      });
    }, 2500);
  };

  const handleSelectHotelForDay = (dayId: string, selectedHotelId: string) => {
    if (!trip) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (!targetDay || targetDay.dayNumber === trip.days.length) return;

    if (!selectedHotelId) {
      updateDayInItinerary(trip.id, {
        ...targetDay,
        hotelId: undefined,
        hotelName: undefined,
        hotelStays: undefined,
        costBasis: 'global',
        ourCost: 0,
      });
      setDayHotelInputs((prev) => ({ ...prev, [dayId]: '' }));
      setDayHotelCostBasis((prev) => ({ ...prev, [dayId]: 'global' }));
      setDayHotelCostAmount((prev) => ({ ...prev, [dayId]: 0 }));
      setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
      return;
    }

    const hotel = hotels.find((h) => h.id === selectedHotelId);
    updateDayInItinerary(trip.id, {
      ...targetDay,
      hotelId: selectedHotelId,
      hotelName: hotel ? hotel.name : undefined,
    });
    setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
    if (hotel) {
      setDayHotelInputs((prev) => ({ ...prev, [dayId]: hotel.name }));
    }
  };

  const handleHotelChange = (day: ItineraryDay, newHotelId: string) => {
    const selHotel = hotels.find((h) => h.id === newHotelId);
    updateDayInItinerary(trip.id, {
      ...day,
      hotelId: newHotelId || undefined,
      hotelName: selHotel ? selHotel.name : undefined,
    });
  };

  const handleCreateActivity = (dayId: string) => {
    if (!newActivityData.title) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (newActivityData.supplierId && targetDay && trip.status !== 'Cancelled') {
      const check = checkSupplierBlockedForDates({
        supplierId: newActivityData.supplierId,
        startDate: targetDay.date,
        endDate: targetDay.date,
        mode: 'booking',
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId: trip.id,
      });
      if (check.isBlocked) {
        setNewActivitySupplierError(check.reason || 'Supplier is blocked on this date.');
        return;
      }
    }
    setNewActivitySupplierError(null);
    const act: ItineraryActivity = {
      id: `act-${Date.now()}`,
      title: newActivityData.title.trim(),
      startTime: newActivityData.startTime || '09:00',
      endTime: newActivityData.endTime || '11:00',
      timeSlot: `${newActivityData.startTime || '09:00'} - ${newActivityData.endTime || '11:00'}`,
      description: (newActivityData.description || '').trim(),
      location: (newActivityData.location || '').trim(),
      supplierId: newActivityData.supplierId || undefined,
      category: newActivityData.category?.trim() || undefined,
      included: newActivityData.isOptional ? false : newActivityData.included ?? true,
      costToClient: newActivityData.costToClient,
      ourCost: newActivityData.ourCost,
      isOptional: newActivityData.isOptional ? true : undefined,
      optionalParticipants: newActivityData.isOptional
        ? sanitizeOptionalParticipants(newActivityData.optionalParticipants)
        : undefined,
      currency: trip.currency,
      bookingStatus: newActivityData.bookingStatus || 'to be booked',
      assignedBookingStaffId: newActivityData.assignedBookingStaffId || undefined,
      bookingDeadline: newActivityData.bookingDeadline || undefined,
      bookingTimeframe: newActivityData.bookingTimeframe || undefined,
      followUpDate: newActivityData.followUpDate || undefined,
      expenseId: newActivityData.ourCost && newActivityData.ourCost > 0 ? `exp-${Date.now()}` : undefined,
      internalNotes: newActivityData.internalNotes || '',
      address: newActivityData.address?.trim() || undefined,
      contactPhone: newActivityData.contactPhone?.trim() || undefined,
      otherNotes: newActivityData.otherNotes?.trim() || undefined,
      includeInFeedbackSurvey: newActivityData.includeInFeedbackSurvey ? true : undefined,
    };
    
    if (act.expenseId) {
      addExpense({
        id: act.expenseId,
        title: `Tour Expense: ${act.title}`,
        tripId: trip.id,
        category: 'Other',
        date: trip.startDate,
        amount: newActivityData.ourCost!,
        currency: trip.currency,
        convertedAmountUSD: newActivityData.ourCost!,
        paymentStatus: 'Pending',
        paymentMethod: 'Company Card',
        isGeneralOverhead: false,
      });
    }

    addActivityToDay(trip.id, dayId, act);

    // If custom activity and user opted to automatically have that added to the activities library:
    if (newActivitySourceMode === 'custom' && saveCustomToLibrary) {
      const cleanKeyword = customLibraryKeyword.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const startH = parseInt(act.startTime.split(':')[0] || '9', 10);
      const endH = parseInt(act.endTime.split(':')[0] || '11', 10);
      const durationHours = Math.max(1, endH - startH);

      const newCatalogItem: ActivityCatalogItem = {
        id: `act-${Date.now()}`,
        name: act.title,
        description: act.description,
        durationHours: durationHours,
        category: act.category,
        location: act.location,
        costEstimate: act.costEstimate,
        currency: act.currency,
        supplierId: act.supplierId,
        included: true,
        keyword: cleanKeyword || undefined,
      };
      addActivityCatalogItem(newCatalogItem);
    }

    setActiveDayIdForNewActivity(null);
    setNewActivitySelectedLibraryId('');
    setNewActivitySourceMode('library');
    setCustomLibraryKeyword('');
    setNewActivityData({
      title: '',
      startTime: '09:00',
      endTime: '11:00',
      location: '',
      description: '',
      category: '',
      included: true,
      costEstimate: 0,
      currency: trip.currency,
      bookingStatus: 'to be booked',
      assignedBookingStaffId: '',
      bookingDeadline: '',
      bookingTimeframe: 'Within 48 hours',
      followUpDate: '',
      isOptional: false,
      optionalParticipants: [],
      includeInFeedbackSurvey: false,
    });
  };

  const handleUpdateActivitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActivity) return;
    console.log('Saving activity:', editingActivity.activity);

    const { activity } = editingActivity;
    let updatedActivity = { ...activity };
    
    // Handle Expense
    if (hasFullFinancialView) {
      const actualCost = activity.ourCost ?? activity.costEstimate ?? 0;
      if (actualCost > 0) {
        if (activity.expenseId) {
          const existingExpense = expenses.find((e) => e.id === activity.expenseId);
          if (existingExpense) {
            updateExpense({
              ...existingExpense,
              title: `Tour Expense: ${activity.title}`,
              amount: actualCost,
              convertedAmountUSD: actualCost,
            });
          }
        } else {
          const newExpenseId = `exp-${Date.now()}`;
          updatedActivity.expenseId = newExpenseId;
          addExpense({
            id: newExpenseId,
            title: `Tour Expense: ${activity.title}`,
            tripId: trip.id,
            category: 'Other',
            date: trip.startDate,
            amount: actualCost,
            convertedAmountUSD: actualCost,
            currency: trip.currency,
            paymentStatus: 'Pending',
            paymentMethod: 'Company Card',
            isGeneralOverhead: false,
          });
        }
      } else if (activity.expenseId) {
        deleteExpense(activity.expenseId);
        updatedActivity.expenseId = undefined;
      }
    }

    const sanitizedParticipants = updatedActivity.isOptional
      ? sanitizeOptionalParticipants(updatedActivity.optionalParticipants)
      : undefined;

    updateActivityInDay(trip.id, editingActivity.dayId, {
      ...updatedActivity,
      isOptional: updatedActivity.isOptional ? true : undefined,
      optionalParticipants: sanitizedParticipants,
      included: updatedActivity.isOptional ? false : updatedActivity.included ?? true,
      timeSlot: `${updatedActivity.startTime} - ${updatedActivity.endTime}`,
      internalNotes: activity.internalNotes,
    });
    setEditingActivity(null);
  };

  const handleSaveNewHotel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHotel.name) return;

    const createdHotel: HotelInfo = {
      id: `hotel-${Date.now()}`,
      name: newHotel.name,
      city: newHotel.city || '',
      country: newHotel.country || '',
      address: newHotel.address || '',
      starRating: Number(newHotel.starRating) || 5,
      imageUrl: newHotel.imageUrl || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
      galleryUrls: [newHotel.imageUrl || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80'],
      description: newHotel.description || '',
      roomType: newHotel.roomType || 'Executive Suite',
      boardBasis: (newHotel.boardBasis as any) || 'Bed & Breakfast',
      amenities: newHotel.amenities || ['Free Wi-Fi', 'Pool', 'Spa', 'Fine Dining'],
      checkInTime: newHotel.checkInTime || '15:00',
      checkOutTime: newHotel.checkOutTime || '11:00',
      contactPhone: newHotel.contactPhone || '+972 3 555 1234',
      pricePerNight: Number(newHotel.pricePerNight) || 500,
      currency: (newHotel.currency as any) || trip.currency,
      costBasis: newHotel.costBasis,
      ourCost: Number(newHotel.ourCost) || 0,
    };

    addHotel(createdHotel);
    setIsAddHotelModalOpen(false);
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Navigation Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                {trip.code}
              </span>
              <span className="text-xs text-slate-500 font-medium">Itinerary Design Studio</span>
            </div>
            <h1 
              onClick={() => setEditingField({ field: 'Trip Title', title: 'Edit Trip Title', type: 'text', value: trip.title })}
              className="text-2xl font-extrabold text-slate-900 mt-0.5 cursor-pointer hover:text-amber-700"
            >
              {trip.title}
            </h1>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          {/* Hero Banner Photo Trigger */}
          <button
            onClick={() => setIsHeroPhotoModalOpen(true)}
            className="px-3.5 py-2 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer bg-white hover:bg-slate-50 text-slate-700 border border-slate-200"
            title="Upload photo or change the top hero image for this itinerary"
          >
            <Camera className="w-3.5 h-3.5 text-amber-600" />
            <span>Hero Banner Photo</span>
          </button>

          {/* Particular Itinerary Logo Trigger */}
          <button
            onClick={() => setIsItineraryLogoModalOpen(true)}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer ${
              trip.logoUrl
                ? 'bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300'
                : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
            }`}
            title="Place or change particular logo for this itinerary"
          >
            {trip.logoUrl ? (
              <img src={trip.logoUrl} alt="Logo" className="w-4 h-4 object-contain rounded" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>{trip.logoUrl ? 'Change Itinerary Logo' : '+ Itinerary Logo'}</span>
          </button>

          <button
            onClick={() => setIsAiDesignerOpen(true)}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 border border-amber-500/40 cursor-pointer"
            title="Use AI Itinerary Designer with Template Days, weekday guardrails, lunch/gap rules & lone provider clash avoidance"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-400" />
            <span>AI Itinerary Designer</span>
          </button>

          <button
            onClick={() => setIsSimulationModalOpen(true)}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Simulate Profit</span>
          </button>
          <button
            onClick={() => setIsShareModalOpen(true)}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5"
            title="Generate live client link, QR code, and real-time synchronized share dossier"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Generate Client Link</span>
          </button>

          <button
            onClick={() => setIsReviewerModalOpen(true)}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 border cursor-pointer ${
              openReviewerCommentsCount > 0
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200'
            }`}
            title="Manage itinerary reviewer login and view private reviewer comments"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {trip.hasReviewer ? 'Reviewer & Comments' : 'Set Reviewer'}
              {reviewerCommentsCount > 0 ? ` (${reviewerCommentsCount})` : ''}
            </span>
          </button>

          {isReviewerModalOpen && (
            <ItineraryReviewerModal
              isOpen={isReviewerModalOpen}
              onClose={() => setIsReviewerModalOpen(false)}
              trip={trip}
              staffEmail={currentUser?.email || 'staff@tourops360.com'}
              staffName={currentUser?.name || 'Staff Member'}
              onTripReviewerUpdated={async (updates) => {
                await updateItinerary({
                  ...trip,
                  hasReviewer: updates.hasReviewer,
                  reviewerSalt: updates.reviewerSalt,
                  lastUpdated: new Date().toISOString(),
                });
              }}
            />
          )}

          <button
            onClick={() => setIsGuideModalOpen(true)}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 border cursor-pointer ${
              trip.hasGuideAccess
                ? 'bg-teal-600 hover:bg-teal-700 text-white border-teal-600'
                : 'bg-teal-50 hover:bg-teal-100 text-teal-900 border-teal-200'
            }`}
            title="Issue tour guide credentials and share dedicated Guide Portal live link"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{trip.hasGuideAccess ? 'Guide Access & Link' : 'Set Guide Login'}</span>
          </button>

          {isGuideModalOpen && (
            <GuideAccessModal
              isOpen={isGuideModalOpen}
              onClose={() => setIsGuideModalOpen(false)}
              trip={trip}
              staffEmail={currentUser?.email || 'staff@tourops360.com'}
              staffName={currentUser?.name || 'Staff Member'}
              onTripGuideUpdated={async (updates) => {
                await updateItinerary({
                  ...trip,
                  hasGuideAccess: updates.hasGuideAccess,
                  guideSalt: updates.guideSalt,
                  lastUpdated: new Date().toISOString(),
                });
              }}
              onPreviewGuidePortal={(tId) => openGuidePortal(tId)}
            />
          )}

          <button
            onClick={() => setIsFeedbackSurveyModalOpen(true)}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 border cursor-pointer ${
              surveyResponsesCount > 0
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
            }`}
            title="Generate an anonymous tour feedback survey live link and view operator results"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>
              Feedback Survey{surveyResponsesCount > 0 ? ` (${surveyResponsesCount})` : ''}
            </span>
          </button>

          {isFeedbackSurveyModalOpen && (
            <FeedbackSurveyModal
              isOpen={isFeedbackSurveyModalOpen}
              onClose={() => setIsFeedbackSurveyModalOpen(false)}
              trip={trip}
              hotels={hotels}
              onToggleActivityInSurvey={(dayId, activity, include) =>
                updateActivityInDay(trip.id, dayId, {
                  ...activity,
                  includeInFeedbackSurvey: include ? true : undefined,
                })
              }
              onPreviewLiveSurvey={(tId) => openSurveyPortal(tId)}
            />
          )}

          {isSimulationModalOpen && <SimulationToolModal itinerary={trip} onClose={() => setIsSimulationModalOpen(false)} />}

          <button
            onClick={() => setIsAddHotelModalOpen(true)}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl transition-colors flex items-center gap-1.5"
          >
            <Building className="w-3.5 h-3.5 text-slate-500" />
            <span>+ Add Partner Hotel</span>
          </button>
          <button
            onClick={() => setActiveView('passports')}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl transition-colors flex items-center gap-1.5"
            title="Manage participant information, dietary, medical, religious observance, and passports for this tour"
          >
            <Users className="w-3.5 h-3.5 text-amber-600" />
            <span>Participant Info ({passports.filter((p) => p.tripId === trip.id).length}/{trip.partySize})</span>
          </button>
          <button
            onClick={() => {
              setActiveView('tour-management');
            }}
            className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5 border border-indigo-200 cursor-pointer"
            title="Open dedicated Tour Management Area (Supplier invoices, income received, and running P&L report)"
          >
            <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
            <span>Tour Management Area</span>
          </button>
          <button
            onClick={() => openClientPortal(trip.id)}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Live Client View</span>
          </button>
          <button
            onClick={() => {
              addInvoiceReminder({
                id: `rem-${Date.now()}`,
                tripId: trip.id,
                clientId: trip.clientId,
                reminderText: `Send invoice on account of ${trip.tourName || trip.title} to ${clients.find(c => c.id === trip.clientId)?.name || 'Client'}`,
              });
              alert("Reminder added to Client Invoices tab!");
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition-all shadow-xs flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Add Reminder to Invoice Client</span>
          </button>
        </div>
      </div>

      {/* Hotel Change Success Toast */}
      {hotelChangeSuccessMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-bold flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{hotelChangeSuccessMsg}</span>
          </div>
          <button onClick={() => setHotelChangeSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900 text-sm">
            &times;
          </button>
        </div>
      )}

      {/* Conflict Alert Banner for This Trip */}
      {tripConflicts.length > 0 && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start space-x-3 text-red-800 text-xs sm:text-sm">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold uppercase tracking-wider">
              {tripConflicts.length} Conflict(s) Detected on this Itinerary:
            </span>
            {tripConflicts.map((c) => (
              <p key={c.id}>
                &bull; <strong>{c.title}</strong>: {c.description}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Top of Itinerary Hero Image Banner */}
      <div className="relative h-44 sm:h-56 w-full rounded-3xl overflow-hidden bg-slate-900 border border-slate-200 shadow-xs group">
        <img
          src={trip.heroImage?.trim() || 'https://images.unsplash.com/photo-1544971587-b842c27f8e14?w=1600&auto=format&fit=crop&q=80'}
          alt={trip.title}
          className="w-full h-full object-cover object-center filter brightness-90 group-hover:scale-102 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent flex flex-col justify-end p-5 text-white">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 bg-black/50 backdrop-blur-xs px-2.5 py-0.5 rounded-full border border-amber-400/30">
                  {trip.code}
                </span>
                <span className="text-xs text-slate-300 font-semibold flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  {trip.destination}
                </span>
                <span className="text-xs text-slate-400 font-medium hidden sm:inline">
                  &bull; {trip.startDate} to {trip.endDate} ({totalDays} Days)
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white mt-1.5 drop-shadow-md">
                {trip.tourName || trip.title}
              </h2>
            </div>
            <button
              onClick={() => setIsHeroPhotoModalOpen(true)}
              className="px-3.5 py-2 bg-white/90 hover:bg-white text-slate-950 font-bold text-xs rounded-xl shadow-md backdrop-blur-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Upload photo or change the top hero image"
            >
              <Camera className="w-3.5 h-3.5 text-amber-600" />
              <span>Change / Upload Hero Photo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Trip Meta Header Card */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        {isEditingHeader ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveHeader();
            }}
            className="space-y-4"
          >
            {/* Action Bar at the top of the form */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 bg-white rounded-2xl border border-amber-300 shadow-lg">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHeaderError(null);
                    setIsEditingHeader(false);
                  }}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(headerGuideCheck?.isBlocked)}
                  className="px-6 py-2 bg-slate-900 text-white font-bold text-xs rounded-lg flex items-center gap-2 hover:bg-black disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Changes</span>
                </button>
              </div>
              {headerGuideSupplierId && !headerGuideCheck?.isBlocked && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                  <Lock className="w-3 h-3 inline mr-1" />
                  Guide reserved &amp; blocked across {headerStartDate} &rarr; {headerEndDate}
                </span>
              )}
            </div>

            {(headerError || headerGuideCheck?.isBlocked) && (
              <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{headerError || headerGuideCheck?.reason}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Trip details form */}
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Trip Title</label>
                <input
                  type="text"
                  value={headerTitle}
                  onChange={(e) => setHeaderTitle(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Destination</label>
                <input
                  type="text"
                  value={headerDestination}
                  onChange={(e) => setHeaderDestination(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              {hasFullFinancialView && (
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Total Client Price ({trip.currency})</label>
                  <input
                    type="number"
                    value={headerPrice}
                    onChange={(e) => setHeaderPrice(Number(e.target.value))}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Party Size</label>
                <input
                  type="number"
                  min={1}
                  value={headerPartySize}
                  onChange={(e) => setHeaderPartySize(Number(e.target.value))}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Start Date</label>
                <input
                  type="date"
                  value={headerStartDate}
                  onChange={(e) => setHeaderStartDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">End Date</label>
                <input
                  type="date"
                  value={headerEndDate}
                  onChange={(e) => setHeaderEndDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Status</label>
                <select
                  value={headerStatus}
                  onChange={(e) => setHeaderStatus(e.target.value as any)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  <option value="Draft">Draft</option>
                  <option value="Proposed">Proposed</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Dedicated Tour Guide (Supplier)</label>
                <select
                  value={headerGuideSupplierId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const sup = suppliers.find((s) => s.id === nextId);
                    setHeaderGuideSupplierId(nextId);
                    setHeaderGuide(sup?.name || '');
                    setHeaderError(null);
                  }}
                  className={`w-full mt-1 px-3 py-2 text-xs border rounded-lg font-bold outline-none ${
                    headerGuideCheck?.isBlocked
                      ? 'border-rose-400 bg-rose-50 text-rose-900'
                      : 'border-slate-300 bg-white text-slate-900'
                  }`}
                >
                  <option value="">-- Unassigned --</option>
                  {registeredGuides.length > 0 && (
                    <optgroup label="Registered Guide Suppliers">
                      {registeredGuides.map((s) => {
                        const c = checkSupplierBlockedForDates({
                          supplierId: s.id,
                          startDate: headerStartDate,
                          endDate: headerEndDate,
                          mode: 'guide',
                          suppliers,
                          itineraries,
                          supplierBookings,
                          excludeTripId: trip.id,
                        });
                        const blocked = c.isBlocked && s.id !== headerGuideSupplierId;
                        return (
                          <option key={s.id} value={s.id} disabled={blocked}>
                            {s.name} {c.isBlocked ? `🔒 (${formatShortBlockLabel(c)})` : '✓ Available'}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {otherSuppliers.length > 0 && (
                    <optgroup label="Other Suppliers">
                      {otherSuppliers.map((s) => {
                        const c = checkSupplierBlockedForDates({
                          supplierId: s.id,
                          startDate: headerStartDate,
                          endDate: headerEndDate,
                          mode: 'guide',
                          suppliers,
                          itineraries,
                          supplierBookings,
                          excludeTripId: trip.id,
                        });
                        const blocked = c.isBlocked && s.id !== headerGuideSupplierId;
                        return (
                          <option key={s.id} value={s.id} disabled={blocked}>
                            {s.name} ({s.category}) {c.isBlocked ? `🔒 (${formatShortBlockLabel(c)})` : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Dedicated Driver / Chauffeur</label>
                <input
                  type="text"
                  placeholder="e.g. Ehud VIP Fleet"
                  value={headerDriver}
                  onChange={(e) => setHeaderDriver(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Pricing Mode</label>
                <select
                  value={headerPricingMode}
                  onChange={(e) => setHeaderPricingMode(e.target.value as 'package' | 'perPerson')}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold text-slate-900"
                >
                  <option value="package">One cost for all participants</option>
                  <option value="perPerson">Per person cost</option>
                </select>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
              <div 
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => setEditingField({ field: 'Destination', title: 'Edit Destination', type: 'text', value: trip.destination })}
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Destination</span>
                <span className="font-semibold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-600" />
                  {trip.destination}
                </span>
              </div>
              <div 
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => setEditingField({ field: 'Start Date', title: 'Edit Start Date', type: 'date', value: trip.startDate })}
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Start Date</span>
                <span className="font-semibold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-600" />
                  {trip.startDate}
                </span>
              </div>
              <div 
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => setEditingField({ field: 'End Date', title: 'Edit End Date', type: 'date', value: trip.endDate })}
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">End Date</span>
                <span className="font-semibold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-600" />
                  {trip.endDate} ({totalDays} Days)
                </span>
              </div>
              <div 
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => setEditingField({ field: 'Party Size', title: 'Edit Party Size', type: 'number', value: trip.partySize || 1 })}
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Party Size</span>
                <span className="font-semibold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <Users className="w-3.5 h-3.5 text-amber-600" />
                  {trip.partySize} Guests
                </span>
              </div>
              <div 
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => setEditingField({ field: 'Pricing Mode', title: 'Edit Pricing Mode', type: 'text', value: trip.pricingMode || 'package' })}
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Pricing Mode</span>
                <span className="font-semibold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                  {trip.pricingMode === 'perPerson' ? 'Per Person' : 'Package'}
                </span>
              </div>
              <div
                className="cursor-pointer hover:bg-slate-50 p-1 rounded transition-colors"
                onClick={() => {
                  setHeaderError(null);
                  setIsEditingHeader(true);
                }}
                title="Click to assign or change Dedicated Tour Guide (from Suppliers)"
              >
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Dedicated Guide</span>
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <Compass className="w-3.5 h-3.5 text-amber-600" />
                  <span>{trip.guideName || 'Unassigned'}</span>
                  {resolveTripGuideSupplierId(trip, suppliers) && trip.status !== 'Cancelled' && (
                    <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase bg-emerald-100 text-emerald-800 rounded border border-emerald-200 flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Blocked</span>
                    </span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Chauffeur / Driver</span>
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1 mt-0.5">
                  <Building className="w-3.5 h-3.5 text-amber-600" />
                  {trip.driverName || 'Unassigned'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block uppercase text-[10px] font-bold">Client Hotel</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="font-bold text-slate-900 text-sm flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-amber-600" />
                    <span>{hotelNames.length > 0 ? hotelNames.join(', ') : 'No Hotel Assigned'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenChangeHotelModal}
                    className="text-[11px] text-amber-700 hover:text-amber-900 font-extrabold underline cursor-pointer"
                    title="Change hotel stay for client"
                  >
                    Change
                  </button>
                </div>
              </div>
              {hasFullFinancialView && (
                <div>
                  <span className="text-slate-400 block uppercase text-[10px] font-bold">Package Price</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-bold text-slate-900 text-sm text-emerald-700">
                      ${trip.totalClientPrice.toLocaleString()} {trip.currency}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsPriceModalOpen(true)}
                      className="text-[11px] text-amber-700 hover:text-amber-900 font-extrabold underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              )}
              <div>
                <span className="text-slate-400 block uppercase text-[10px] font-bold mb-0.5">Tour Status</span>
                <TourStatusSelector tour={trip} size="sm" showQuickActions={true} />
              </div>
              {trip.logoUrl && (
                <div>
                  <span className="text-slate-400 block uppercase text-[10px] font-bold">Itinerary Logo</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="h-7 max-w-[100px] px-2 py-0.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-center">
                      <img src={trip.logoUrl} alt="Logo" className="max-h-5 max-w-[85px] object-contain" />
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsItineraryLogoModalOpen(true)}
                      className="text-[10px] text-amber-700 hover:underline font-bold"
                    >
                      Change
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenChangeHotelModal}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                title="Change hotel property at which client is staying"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Change Hotel Stay</span>
              </button>
              <button
                onClick={() => {
                  setHeaderTitle(trip.title);
                  setHeaderDestination(trip.destination);
                  setHeaderPrice(trip.totalClientPrice);
                  setHeaderStatus(trip.status);
                  setHeaderGuide(trip.guideName || '');
                  setHeaderDriver(trip.driverName || '');
                  setHeaderHotelId(trip.days.find((d) => d.hotelId)?.hotelId || '');
                  setHeaderStartDate(trip.startDate);
                  setHeaderEndDate(trip.endDate);
                  setIsEditingHeader(true);
                }}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors"
              >
                <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Edit Trip Details</span>
              </button>
            </div>
          </div>
        )}
      </div>

        <PriceEditModal
          isOpen={isPriceModalOpen}
          onClose={() => setIsPriceModalOpen(false)}
          currentPrice={trip.totalClientPrice}
          currency={trip.currency}
          pricingMode={trip.pricingMode}
          partySize={trip.partySize}
          onSave={(newPrice, pricingMode, partySize) => {
            updateItinerary({ ...trip, totalClientPrice: newPrice, pricingMode, partySize });
          }}
        />

      {/* Live Link Intro Description (Displayed Above Day 1 on Client & Guide Live Links) */}
      <div className="bg-[#FAF8F3] rounded-3xl p-5 border border-amber-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#B58932]">
              Live Link Editorial Intro &bull; Shown Above Day 1
            </div>
            <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">
              &ldquo;The Itinerary&rdquo; Description
            </h3>
          </div>
          {!isEditingLiveIntro && (
            <button
              type="button"
              onClick={() => {
                setLiveIntroDraft(trip.itineraryDescription ?? trip.overview ?? '');
                setIsEditingLiveIntro(true);
              }}
              className="px-3.5 py-1.5 bg-white hover:bg-amber-50 border border-amber-300 text-slate-900 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            >
              <Edit2 className="w-3.5 h-3.5 text-amber-600" />
              <span>{trip.itineraryDescription?.trim() ? 'Edit Intro Description' : 'Add Intro Description'}</span>
            </button>
          )}
        </div>

        {isEditingLiveIntro ? (
          <div className="space-y-3">
            <textarea
              rows={3}
              value={liveIntroDraft}
              onChange={(e) => setLiveIntroDraft(e.target.value)}
              placeholder="e.g. Eight days from Tel Aviv to the Gaza border, the Golan Heights, Jerusalem and Bethlehem, meeting the people shaping Israel's politics, security and society today. All times are approximate and subject to change on the ground."
              className="w-full px-3.5 py-2.5 text-xs bg-white border border-amber-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl outline-none text-slate-800 leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Appears centered under &ldquo;DAY BY DAY / The Itinerary&rdquo; right above Day 1 on live links.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingLiveIntro(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingLiveIntro}
                  onClick={async () => {
                    setIsSavingLiveIntro(true);
                    try {
                      await updateItinerary({
                        ...trip,
                        itineraryDescription: liveIntroDraft.trim() || undefined,
                      });
                      setIsEditingLiveIntro(false);
                    } finally {
                      setIsSavingLiveIntro(false);
                    }
                  }}
                  className="px-4 py-1.5 bg-slate-900 hover:bg-black disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingLiveIntro ? 'Saving...' : 'Save Description'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
            {trip.itineraryDescription?.trim() ? (
              trip.itineraryDescription
            ) : trip.overview?.trim() ? (
              <span className="text-slate-600">
                {trip.overview}{' '}
                <span className="text-[11px] text-amber-700 font-semibold">
                  (Using Journey Overview — click &ldquo;Add Intro Description&rdquo; to customize)
                </span>
              </span>
            ) : (
              <span className="text-slate-400 italic">
                No intro description added yet. Click &ldquo;Add Intro Description&rdquo; to display a welcome paragraph above Day 1 on live links.
              </span>
            )}
          </p>
        )}
      </div>

      {/* General Tour Notes (Internal Operator Notes, Editable Anytime) */}
      <TourGeneralNotesSection
        tripId={trip.id}
        notes={trip.generalNotes}
        onSave={async (nextNotes) => {
          await updateItinerary({
            ...trip,
            generalNotes: nextNotes,
          });
        }}
      />

      {/* Itinerary Meal Plan & Live Link Meals Visibility */}
      <MealPlanSelector
        value={trip.mealPlan || 'breakfast_daily'}
        onChange={(nextMealPlan) => {
          const mappedDayMeals = mapItineraryMealPlanToDayMeals(nextMealPlan);
          updateItinerary({
            ...trip,
            mealPlan: nextMealPlan,
            days: trip.days.map((d) => ({
              ...d,
              mealsIncluded: mappedDayMeals,
            })),
          });
        }}
        hideMealsOnLiveLink={Boolean(trip.hideMealsOnLiveLink)}
        onHideMealsChange={(hide) => {
          updateItinerary({
            ...trip,
            hideMealsOnLiveLink: hide,
          });
        }}
      />

      {/* Live Link Top Banner Title & Dates Display Option */}
      <HeroHeaderDisplayToggle
        value={trip.showHeroTitleAndDates !== false}
        onChange={(show) => {
          updateItinerary({
            ...trip,
            showHeroTitleAndDates: show,
          });
        }}
      />

      {/* Proposed Itinerary Financial Projections & General Costs (Full Financial View Members Only) */}
      <GeneralProjectedCostsSection
        trip={trip}
        onUpdateTrip={updateItinerary}
      />

      {/* View Mode Switcher: Large Table (Default) vs Visual Time Grid vs Classic List */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          {/* Interactive Visual Timeline Overview */}
          <button
            onClick={() => setPlannerMode('visual_timeline')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              plannerMode === 'visual_timeline'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Visual Time Grid (All Days)</span>
          </button>
          
          <span className="px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase bg-slate-950/15 text-slate-950">
            Primary
          </span>

          {/* Classic List View */}
          <button
            onClick={() => setPlannerMode('classic_list')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              plannerMode === 'classic_list'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Detailed List View</span>
          </button>

          {/* AI Builder Rules & Backend */}
          <button
            onClick={() => setPlannerMode('templates_backend')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              plannerMode === 'templates_backend'
                ? 'bg-slate-900 text-amber-400 shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Create reusable Template Days and configure stay, weekday, timing, lunch & lone-provider rules for the AI Builder"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>AI Builder Rules &amp; Backend ({dayTemplates.length})</span>
          </button>
        </div>

        <div className="flex items-center space-x-2">
          {/* Shift + Keyword Fast Insertion Info Badge */}
          <div
            className="hidden lg:flex items-center gap-1.5 px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 text-xs font-bold shadow-2xs"
            title="Hold Shift and type any linked keyword (e.g. masada, deadsea, wine) to auto-insert the activity"
          >
            <Tag className="w-3.5 h-3.5 text-amber-700" />
            <span>
              Hold <strong className="font-mono bg-white px-1 py-0.5 rounded border border-amber-200">Shift</strong> + type keyword to auto-insert
            </span>
          </div>

          {/* Quick Ctrl Auto Insert Activity Button */}
          <button
            onClick={() => {
              setCtrlInserterQuery('');
              setIsCtrlInserterOpen(true);
            }}
            className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-all group"
            title="Press Ctrl and type any activity name, or click here to auto-insert with full description and length"
          >
            <span className="px-1.5 py-0.5 rounded-md bg-slate-950/20 text-slate-950 font-mono text-[10px] font-black border border-slate-950/20">
              Ctrl + Type
            </span>
            <span>Auto-Insert</span>
            <Sparkles className="w-3.5 h-3.5 text-slate-950 group-hover:rotate-12 transition-transform" />
          </button>

          <button
            onClick={handleAddDay}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Add Day</span>
          </button>
        </div>
      </div>

      <FieldEditorModal
        isOpen={!!editingField}
        onClose={() => {
          setEditingField(null);
          setFieldEditorError(null);
        }}
        title={editingField?.title || ''}
        field={editingField?.field || ''}
        value={editingField?.value || ''}
        type={editingField?.type || 'text'}
        errorMessage={fieldEditorError}
        onSave={(newValue) => {
          if (!editingField) return true;
          const updatedTrip = { ...trip };
          if (editingField.field === 'Trip Title') updatedTrip.title = newValue as string;
          if (editingField.field === 'Destination') updatedTrip.destination = newValue as string;
          if (editingField.field === 'Total Client Price') updatedTrip.totalClientPrice = Number(newValue);
          if (editingField.field === 'Party Size') updatedTrip.partySize = Number(newValue);

          let startDate = updatedTrip.startDate;
          let endDate = updatedTrip.endDate;

          if (editingField.field === 'Start Date') {
            updatedTrip.startDate = newValue as string;
            startDate = newValue as string;
          }
          if (editingField.field === 'End Date') {
            updatedTrip.endDate = newValue as string;
            endDate = newValue as string;
          }

          // Rebuild days if date changed and verify appointed guide availability
          if (editingField.field === 'Start Date' || editingField.field === 'End Date') {
            if (endDate < startDate) {
              setFieldEditorError('The end date cannot be before the start date.');
              return false;
            }
            const guideId = resolveTripGuideSupplierId(updatedTrip, suppliers);
            if (guideId && updatedTrip.status !== 'Cancelled') {
              const check = checkSupplierBlockedForDates({
                supplierId: guideId,
                startDate,
                endDate,
                mode: 'guide',
                suppliers,
                itineraries,
                supplierBookings,
                excludeTripId: trip.id,
              });
              if (check.isBlocked) {
                setFieldEditorError(check.reason || 'Appointed guide is unavailable on the updated dates.');
                return false;
              }
            }
            const { days } = buildDaysForDateRange(trip.days || [], startDate, endDate);
            updatedTrip.days = days;
          }

          setFieldEditorError(null);
          updateItinerary(updatedTrip);
          return true;
        }}
      />
      {plannerMode === 'templates_backend' ? (
        <TemplateDaysBackendManager
          defaultDestination={trip.destination}
          onLaunchAiBuilder={(ids) => {
            setAiPreselectedTemplateIds(ids);
            setIsAiDesignerOpen(true);
          }}
        />
      ) : plannerMode === 'visual_timeline' ? (

        <VisualTimelinePlanner
          tripId={trip.id}
          onOpenHotelModal={(h) => setSelectedHotelForModal(h)}
          onSaveDayAsTemplate={(day) => setTemplateDayToSave(day)}
          onEditDayBanner={(day) => setBannerDayToEdit(day)}
        />
      ) : (
        /* Classic List View */
        <div className="space-y-6">
          {daysMissingHotel.length > 0 && (
            <div className="bg-gradient-to-r from-amber-500/15 via-amber-400/10 to-amber-500/5 border-2 border-amber-400/90 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shrink-0 shadow-xs">
                  <Building className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h4 className="text-sm font-black text-amber-950">Hotel Required on Every Day of Itinerary</h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-300 text-amber-950 border border-amber-400 animate-pulse">
                      {daysMissingHotel.length} of {totalDays} Days Need Hotel
                    </span>
                  </div>
                  <p className="text-xs text-amber-900/80 font-medium mt-0.5">
                    Please prompt and enter the overnight accommodation for each day. Type the hotel for each day below or bulk-assign across the tour.
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const firstMissing = daysMissingHotel[0];
                    if (firstMissing) {
                      const el = document.getElementById(`day-hotel-input-${firstMissing.id}`);
                      if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        el.focus();
                      }
                    }
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  <span>Jump to Night {daysMissingHotel[0]?.dayNumber}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenChangeHotelModal}
                  className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Building className="w-3.5 h-3.5 text-amber-400" />
                  <span>Bulk Assign Hotel</span>
                </button>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Day-by-Day Schedule &amp; Accommodations ({totalDays} Days)
            </h2>
          </div>

        {trip.days.map((day, idx) => {
          const dayHotel = hotels.find((h) => h.id === day.hotelId);
          const isEditingDay = editingDayId === day.id;
          const showOverlay = day.showBannerOverlay !== false;
          const bannerTag = formatBannerDayTag(day.dayNumber, day.bannerLabel);
          const bannerDate = formatBannerDayDate(day.date);

          return (
            <div key={day.id} className="space-y-3">
              {/* Between-Days Small Live-Link Banner Slot / Preview */}
              {day.bannerImage ? (
                <div
                  onClick={() => setBannerDayToEdit(day)}
                  className="relative w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-xs cursor-pointer group"
                  title="Click to edit, toggle day/date overlay, or remove this live-link banner"
                >
                  {showOverlay ? (
                    <div className="relative h-32 sm:h-40 w-full">
                      <img
                        src={day.bannerImage}
                        alt={day.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center group-hover:scale-102 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent flex items-end justify-between p-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#B58932] text-white text-[9px] font-bold uppercase tracking-[0.14em]">
                              {bannerTag}
                            </span>
                            {bannerDate && (
                              <span className="text-white/95 font-serif-display italic text-[11px] tracking-[0.1em] uppercase">
                                {bannerDate}
                              </span>
                            )}
                          </div>
                          {day.title?.trim() && !/^day\s*0*\d+$/i.test(day.title.trim()) && (
                            <div className="text-base sm:text-lg font-bold font-serif-display text-white mt-1">
                              {day.title.trim()}
                            </div>
                          )}
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold shadow-xs flex items-center gap-1 shrink-0">
                          <Camera className="w-3 h-3 text-amber-600" />
                          <span>Edit Banner</span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full">
                      <img
                        src={day.bannerImage}
                        alt={day.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-auto max-h-44 object-cover block"
                      />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-950/75 text-white text-[10px] font-bold backdrop-blur-xs">
                          No Overlay
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold shadow-xs flex items-center gap-1">
                          <Camera className="w-3 h-3 text-amber-600" />
                          <span>Edit Banner</span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3 py-0.5">
                  <div className="flex-1 h-px border-t border-dashed border-slate-300/90" />
                  <button
                    type="button"
                    onClick={() => setBannerDayToEdit(day)}
                    className="px-3 py-1 rounded-full bg-white hover:bg-amber-50 border border-dashed border-slate-300 hover:border-amber-400 text-slate-500 hover:text-amber-900 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    title={`Insert an optional small photo banner on live links ${idx === 0 ? `above Day ${day.dayNumber}` : `between Day ${day.dayNumber - 1} and Day ${day.dayNumber}`}`}
                  >
                    <Camera className="w-3 h-3 text-amber-600" />
                    <span>
                      {idx === 0
                        ? `+ Add Small Banner Above Day ${day.dayNumber}`
                        : `+ Add Small Banner Between Day ${day.dayNumber - 1} & Day ${day.dayNumber}`}
                    </span>
                  </button>
                  <div className="flex-1 h-px border-t border-dashed border-slate-300/90" />
                </div>
              )}

            <div
              className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-5"
            >
              {/* Day Header Row */}
              <div className="pb-3 border-b border-slate-100">
                {isEditingDay ? (
                  <div className="space-y-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-500">Day Title</label>
                      <input
                        type="text"
                        value={editingDayTitle}
                        onChange={(e) => setEditingDayTitle(e.target.value)}
                        className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-500">Day Summary / Theme</label>
                      <textarea
                        rows={2}
                        value={editingDaySummary}
                        onChange={(e) => setEditingDaySummary(e.target.value)}
                        className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="flex justify-end space-x-2">
                      <button
                        onClick={() => setEditingDayId(null)}
                        className="px-3 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleSaveDayEdit(day.id)}
                        className="px-4 py-1 bg-slate-900 text-white font-bold text-xs rounded-lg"
                      >
                        Save Day Info
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3">
                      <span className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center text-sm shadow-xs">
                        {day.dayNumber}
                      </span>
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-slate-400">{day.date} {new Date(day.date).toLocaleDateString('en-US', { weekday: 'long' })}</span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">
                          {day.title?.trim() && !/^day\s*0*\d+$/i.test(day.title.trim())
                            ? day.title.trim()
                            : `Day ${day.dayNumber}`}
                        </h3>
                        <p className="text-xs text-slate-500 italic mt-0.5 line-clamp-1">{day.summary}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBannerDayToEdit(day)}
                        className={`px-2.5 py-1 border font-bold text-[11px] rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                          day.bannerImage
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
                            : 'bg-slate-50 hover:bg-amber-50 text-slate-700 border-slate-200 hover:border-amber-300'
                        }`}
                        title="Add or change the photo banner shown above this day on live links"
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-600" />
                        <span>{day.bannerImage ? 'Edit Day Banner' : 'Add Day Banner'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTemplateDayToSave(day)}
                        className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold text-[11px] rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                        title="Save this day as a reusable Template Day for AI Itinerary Designer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5 text-purple-600" />
                        <span>Save Template</span>
                      </button>
                      <button
                        onClick={() => {
                          setEditingDayId(day.id);
                          setEditingDayTitle(day.title);
                          setEditingDaySummary(day.summary);
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                        title="Edit Day Title & Summary"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteDayFromItinerary(trip.id, day.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                        title="Delete Day"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Hotel / Accommodation Selector for This Night */}
              {(() => {
                // Skip the last day
                if (day.dayNumber === trip.days.length) return null;
                
                const currentHotelName = day.hotelName || dayHotel?.name || '';
                const isEditingHotel = Boolean(editingHotelDays[day.id]);

                if (!currentHotelName || isEditingHotel) {
                  return (
                    <div className="bg-gradient-to-r from-amber-50/90 via-amber-50/60 to-white border-2 border-amber-300 rounded-2xl p-4 shadow-2xs space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-xs shrink-0">
                            <Building className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-black uppercase tracking-wider text-amber-950">
                                Night {day.dayNumber} Overnight Hotel &bull; {day.date}
                              </span>
                              {!currentHotelName ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-200 text-amber-900 border border-amber-300 animate-pulse">
                                  ⚠️ Hotel Required &bull; Please enter hotel
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                                  ✏️ Updating Hotel
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 font-medium mt-0.5">
                              {!currentHotelName
                                ? `Please enter the hotel for Night ${day.dayNumber}. This will be shown on client itineraries and manifests.`
                                : `Update the hotel name for Night ${day.dayNumber}:`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2">
                          {hotelFeedback[day.id] && (
                            <span className="text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              {hotelFeedback[day.id]}
                            </span>
                          )}
                          {currentHotelName && isEditingHotel && (
                            <button
                              type="button"
                              onClick={() => setEditingHotelDays((prev) => ({ ...prev, [day.id]: false }))}
                              className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
                        <div className="relative flex-1">
                          <Building className="w-4 h-4 text-amber-600 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id={`day-hotel-input-${day.id}`}
                            type="text"
                            value={dayHotelInputs[day.id] !== undefined ? dayHotelInputs[day.id] : currentHotelName}
                            onChange={(e) =>
                              setDayHotelInputs((prev) => ({
                                ...prev,
                                [day.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveHotelForDay(day.id);
                              }
                            }}
                            placeholder={`Enter hotel for Night ${day.dayNumber} (e.g. King David Hotel, The Norman, Waldorf Astoria)...`}
                            className="w-full pl-9 pr-3 py-2 text-xs font-bold text-slate-900 bg-white border-2 border-amber-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl placeholder:text-slate-400"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSaveHotelForDay(day.id)}
                          disabled={!(dayHotelInputs[day.id] !== undefined ? dayHotelInputs[day.id] : currentHotelName).trim()}
                          className="px-4 py-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                          <span>{currentHotelName ? 'Update Hotel' : 'Save Hotel'}</span>
                        </button>

                        <div className="flex gap-2">
                          <select
                            value={dayHotelCostBasis[day.id] || day.costBasis || 'global'}
                            onChange={(e) => setDayHotelCostBasis(prev => ({ ...prev, [day.id]: e.target.value as 'global' | 'perPerson' }))}
                            className="px-2 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl"
                          >
                            <option value="global">Global Cost</option>
                            <option value="perPerson">Per Person Cost</option>
                          </select>
                          <input
                            type="number"
                            value={dayHotelCostAmount[day.id] ?? day.ourCost ?? ''}
                            onChange={(e) => setDayHotelCostAmount(prev => ({ ...prev, [day.id]: Number(e.target.value) }))}
                            placeholder="Amount"
                            className="w-24 px-2 py-2 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-xl"
                          />
                        </div>

                        {hotels.length > 0 && (
                          <div className="relative shrink-0 md:w-56">
                            <select
                              value={day.hotelId || ''}
                              onChange={(e) => handleSelectHotelForDay(day.id, e.target.value)}
                              className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-amber-400 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/20 cursor-pointer shadow-2xs"
                            >
                              <option value="">-- Or choose from catalog ({hotels.length}) --</option>
                              {hotels.map((h) => (
                                <option key={h.id} value={h.id}>
                                  {h.name}{h.city ? ` (${h.city})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="bg-slate-50/90 hover:bg-amber-50/40 p-4 rounded-2xl border border-slate-200/90 hover:border-amber-300/80 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center space-x-3">
                      <div className="p-2.5 bg-amber-100/80 rounded-xl border border-amber-300 text-amber-800 shrink-0">
                        <Building className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Night {day.dayNumber} Overnight Hotel &bull; {day.date}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                            Hotel Allocated
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <h4 className="text-sm font-black text-slate-900">
                            {currentHotelName}
                          </h4>
                          {dayHotel && (
                            <span className="text-xs text-amber-800 font-semibold bg-amber-100/70 px-2 py-0.5 rounded-md">
                              {dayHotel.roomType} &bull; {dayHotel.boardBasis}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0 self-start md:self-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHotelDays((prev) => ({ ...prev, [day.id]: true }));
                          setDayHotelInputs((prev) => ({ ...prev, [day.id]: currentHotelName }));
                        }}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3 text-slate-500" />
                        <span>Change Hotel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateDayInItinerary(trip.id, {
                            ...day,
                            hotelId: undefined,
                            hotelName: undefined,
                            hotelStays: undefined,
                            costBasis: 'global',
                            ourCost: 0,
                          });
                          setDayHotelInputs((prev) => ({ ...prev, [day.id]: '' }));
                          setDayHotelCostBasis((prev) => ({ ...prev, [day.id]: 'global' }));
                          setDayHotelCostAmount((prev) => ({ ...prev, [day.id]: 0 }));
                        }}
                        className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors cursor-pointer"
                        title="Remove Hotel Allocation"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* INTERNAL OPTIONAL ACTIVITY PARTICIPANT NOTE (Hidden on Client Live Link) */}
              <DayOptionalParticipantsNote
                day={day}
                onEditActivity={(act) =>
                  setEditingActivity({
                    dayId: day.id,
                    activity: {
                      ...act,
                      costToClient: act.costToClient ?? undefined,
                      ourCost: act.ourCost ?? undefined,
                    },
                  })
                }
              />

              {/* Activities for This Day */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Day Activities ({day.activities.length})
                  </span>
                  <button
                    onClick={() => setActiveDayIdForNewActivity(day.id)}
                    className="text-xs font-semibold text-amber-700 hover:text-amber-800 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Activity to Day {day.dayNumber}</span>
                  </button>
                </div>

                {day.activities.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-200 rounded-2xl text-center text-xs text-slate-400">
                    No activities planned for this day yet. Click &ldquo;Add Activity&rdquo; above.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sortActivitiesChronologically(day.activities).map((act) => {
                      const supplier = suppliers.find((s) => s.id === act.supplierId);
                      const assignedStaff = staff.find((s) => s.id === act.assignedBookingStaffId);
                      const normStatus = (act.bookingStatus || 'to be booked').toLowerCase();
                      const isConfirmed = normStatus === 'confirmed' || normStatus === 'booked';
                      const isRequested = normStatus === 'booking requested' || normStatus === 'requested';
                      const isToBeBooked = !isConfirmed && !isRequested;

                      // Color coding: yellow for to be booked, blue for booking requested, green for confirmed
                      const cardColorClass = isConfirmed
                        ? 'bg-emerald-50/80 border-emerald-300 ring-1 ring-emerald-300'
                        : isRequested
                        ? 'bg-blue-50/80 border-blue-300 ring-1 ring-blue-300'
                        : 'bg-yellow-50/80 border-yellow-300 ring-1 ring-yellow-300';

                      return (
                        <div
                          key={act.id}
                          onClick={() => setEditingActivity({ dayId: day.id, activity: { ...act, costToClient: act.costToClient ?? undefined, ourCost: act.ourCost ?? undefined } })}
                          className={`p-4 rounded-2xl border transition-all cursor-pointer shadow-xs hover:shadow-md space-y-2.5 ${cardColorClass} ${
                            act.isOptional ? 'border-l-4 border-l-violet-500' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3 text-xs">
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-800 flex items-center gap-1 font-mono">
                                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                                  {act.startTime} &mdash; {act.endTime}
                                </span>
                                <span className="font-extrabold text-slate-900 text-sm">
                                  {act.title}
                                </span>
                                {act.isOptional && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-violet-600 text-white shadow-2xs inline-flex items-center gap-1">
                                    <span>Optional</span>
                                    {act.optionalParticipants && act.optionalParticipants.length > 0 && (
                                      <span className="bg-white/20 px-1.5 rounded-full">
                                        {act.optionalParticipants.length} pax
                                      </span>
                                    )}
                                  </span>
                                )}
                                {act.category && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 border border-slate-200 text-slate-700">
                                    {act.category}
                                  </span>
                                )}

                                {/* Status Color Indicator Badge */}
                                {isConfirmed && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500 text-white shadow-2xs">
                                    🟢 Confirmed
                                  </span>
                                )}
                                {isRequested && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-500 text-white shadow-2xs">
                                    🔵 Booking Requested
                                  </span>
                                )}
                                {isToBeBooked && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-yellow-400 text-slate-950 font-black shadow-2xs">
                                    🟡 To Be Booked
                                  </span>
                                )}

                                {supplier?.isLoneProvider && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-300">
                                    ★ Lone Provider: {supplier.name}
                                  </span>
                                )}
                              </div>

                              <p className="text-slate-700 text-xs leading-relaxed">
                                {act.description}
                              </p>

                              {act.isOptional &&
                                act.optionalParticipants &&
                                act.optionalParticipants.length > 0 && (
                                  <div className="px-2.5 py-1.5 rounded-xl bg-violet-100/80 border border-violet-200 text-[11px] text-violet-950 flex flex-wrap items-center gap-1.5">
                                    <Users className="w-3.5 h-3.5 text-violet-700 shrink-0" />
                                    <span className="font-bold">Selected participants (internal):</span>
                                    <span>{act.optionalParticipants.join(', ')}</span>
                                  </div>
                                )}

                              <div className="flex flex-wrap items-center gap-3 text-slate-500 pt-0.5 text-[11px]">
                                {act.location && (
                                  <span>Loc: <strong className="text-slate-800">{act.location}</strong></span>
                                )}
                                {supplier && (
                                  <span>Supplier: <strong className="text-slate-800">{supplier.name}</strong></span>
                                )}
                                {hasFullFinancialView && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setQuickCostModalActivity({
                                        dayId: day.id,
                                        activity: act,
                                        cost: act.costEstimate ?? 0,
                                      });
                                    }}
                                    className={`px-2.5 py-0.5 rounded-md font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer border ${
                                      (act.costEstimate ?? 0) === 0
                                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs'
                                        : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 shadow-2xs'
                                    }`}
                                    title="Click to change or edit cost to agency for this activity"
                                  >
                                    <DollarSign className="w-3 h-3 text-amber-600" />
                                    <span>
                                      Cost to Me: {((act.ourCost ?? act.costEstimate ?? 0) === 0) ? '$0 (No Cost / Free)' : `$${act.ourCost ?? act.costEstimate}`}
                                    </span>
                                    <Edit2 className="w-2.5 h-2.5 text-slate-400 ml-0.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center space-x-1 shrink-0">
                              {act.isOptional && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setNewActivitySourceMode('custom');
                                    setNewActivityData((prev) => ({
                                      ...prev,
                                      title: '',
                                      description: '',
                                      location: '',
                                      startTime: act.startTime,
                                      endTime: act.endTime,
                                      isOptional: true,
                                      optionalParticipants: [],
                                    }));
                                    setActiveDayIdForNewActivity(day.id);
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold text-violet-900 bg-violet-100 hover:bg-violet-200 rounded-lg border border-violet-300 transition-colors shadow-2xs flex items-center gap-1 cursor-pointer"
                                  title={`Add another simultaneous optional activity at ${act.startTime} - ${act.endTime}`}
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Add Parallel</span>
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const linkedExpense = act.expenseId ? expenses.find(exp => exp.id === act.expenseId) : null;
                                  setEditingActivity({
                                    dayId: day.id,
                                    activity: {
                                      ...act,
                                      costToClient: act.costToClient ?? undefined,
                                      ourCost: linkedExpense ? linkedExpense.convertedAmountUSD : (typeof act.ourCost !== 'undefined' ? act.ourCost : act.costEstimate),
                                    },
                                  });
                                }}
                                className="p-1.5 text-slate-500 hover:text-slate-900 bg-white/70 hover:bg-white rounded-lg border border-slate-200 transition-colors shadow-2xs"
                                title="Edit Activity & Booking Status"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteActivityFromDay(trip.id, day.id, act.id);
                                }}
                                className="p-1.5 text-slate-500 hover:text-red-600 bg-white/70 hover:bg-white rounded-lg border border-slate-200 transition-colors shadow-2xs"
                                title="Delete Activity"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Internal Working Marker Strip with Quick Status Change */}
                          <div onClick={(e) => e.stopPropagation()}>
                            <InternalBookingMarker
                              status={act.bookingStatus || 'to be booked'}
                              assignedStaff={assignedStaff}
                              deadline={act.bookingDeadline}
                              supplier={supplier}
                              onStatusChange={(newStatus) =>
                                updateActivityBookingStatus(trip.id, day.id, act.id, newStatus)
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Form to Add Activity - Compact Modal with Sticky Footer */}
                {activeDayIdForNewActivity === day.id && (
                  <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
                    <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 flex flex-col max-h-[85vh] overflow-hidden animate-scale-in">
                      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-white shrink-0">
                        <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                          <div className="p-1 bg-amber-100 text-amber-700 rounded-lg">
                            <Plus className="w-4 h-4" />
                          </div>
                          <span>Add Activity to Day {day.dayNumber}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveDayIdForNewActivity(null)}
                          className="p-1 text-slate-400 hover:text-slate-600 rounded-lg text-lg leading-none"
                        >
                          &times;
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                        {/* SOURCE MODE SWITCHER: LIBRARY DROPDOWN VS CUSTOM ACTIVITY */}
                    <div className="flex items-center p-1 bg-white rounded-2xl gap-1 border border-amber-200 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => {
                          setNewActivitySourceMode('library');
                        }}
                        className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          newActivitySourceMode === 'library'
                            ? 'bg-amber-500 text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Choose from Activity Library ({activityCatalog.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewActivitySourceMode('custom');
                          setNewActivitySelectedLibraryId('');
                          setNewActivityData((prev) => ({
                            ...prev,
                            title: '',
                            location: '',
                            description: '',
                            category: '',
                          }));
                        }}
                        className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          newActivitySourceMode === 'custom'
                            ? 'bg-amber-500 text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Create New Custom Activity</span>
                      </button>
                    </div>

                    {/* MODE 1: CHOOSE FROM ACTIVITY LIBRARY DROPDOWN */}
                    {newActivitySourceMode === 'library' && (
                      <div className="p-3 bg-white rounded-2xl border-2 border-amber-300 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-extrabold text-amber-950 uppercase flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                            <span>Select Activity from Library Dropdown *</span>
                          </label>
                          <span className="text-[10px] text-amber-800 font-semibold">Autofills details &amp; duration</span>
                        </div>
                        <select
                          value={newActivitySelectedLibraryId}
                          onChange={(e) => handleSelectLibraryItemInBuilder(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border-2 border-amber-400 rounded-xl text-slate-900 outline-none shadow-2xs"
                        >
                          <option value="">-- Choose an activity from library --</option>
                          {activityCatalog.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} ({item.durationHours}h{item.category ? ` • ${item.category}` : ''}{item.keyword ? ` • Shift+"${item.keyword}"` : ''})
                            </option>
                          ))}
                        </select>

                        {newActivitySelectedLibraryId && (
                          <div className="text-[11px] text-amber-950 bg-amber-50 p-2.5 rounded-xl border border-amber-200 space-y-1">
                            <div className="font-bold flex items-center justify-between">
                              <span>Selected: {newActivityData.title}</span>
                              <span className="font-mono text-[10px] bg-amber-200 px-1.5 py-0.2 rounded font-black text-amber-950">
                                {newActivityData.startTime} - {newActivityData.endTime}
                              </span>
                            </div>
                            {newActivityData.description && (
                              <p className="line-clamp-2 text-slate-600">{newActivityData.description}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* MODE 2: CREATE NEW CUSTOM ACTIVITY */}
                    {newActivitySourceMode === 'custom' && (
                      <div className="space-y-3">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 uppercase">Custom Activity Title *</label>
                          <input
                            type="text"
                            required
                            autoFocus
                            placeholder="e.g. Private Helicopter Flight over Dead Sea..."
                            value={newActivityData.title || ''}
                            onChange={(e) => setNewActivityData({ ...newActivityData, title: e.target.value })}
                            className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-bold focus:ring-2 focus:ring-amber-500/20 outline-none"
                          />
                        </div>

                        {/* AUTOMATICALLY ADD TO ACTIVITY LIBRARY CHECKBOX */}
                        <div className="p-3 bg-white rounded-2xl border-2 border-amber-300 space-y-2">
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveCustomToLibrary}
                              onChange={(e) => setSaveCustomToLibrary(e.target.checked)}
                              className="mt-0.5 w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-400"
                            />
                            <div>
                              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                                <span>Automatically add this to the Activity Library</span>
                                <span className="px-1.5 py-0.2 bg-amber-200 text-amber-950 font-bold text-[9px] rounded uppercase">
                                  Recommended
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                                Saves this custom activity into your Master Activity Library so it can be reused in future itineraries and triggered with Shift-typing!
                              </div>
                            </div>
                          </label>

                          {saveCustomToLibrary && (
                            <div className="pt-2 border-t border-amber-200 flex items-center gap-2">
                              <Tag className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              <span className="text-[11px] font-bold text-slate-800 whitespace-nowrap">Link Keyword (optional):</span>
                              <div className="relative flex-1">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700">
                                  Shift +
                                </span>
                                <input
                                  type="text"
                                  placeholder="e.g. chopper"
                                  value={customLibraryKeyword}
                                  onChange={(e) => setCustomLibraryKeyword(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                                  className="w-full pl-14 pr-2.5 py-1 text-xs font-mono font-bold bg-white border border-amber-300 rounded-lg outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Activity Name / Display Title</label>
                        <input
                          type="text"
                          placeholder="e.g. Western Wall Tunnels Private Walk"
                          value={newActivityData.title}
                          onChange={(e) => setNewActivityData({ ...newActivityData, title: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Start & End Time</label>
                        <div className="flex items-center space-x-1 mt-1">
                          <input
                            type="time"
                            value={newActivityData.startTime}
                            onChange={(e) => setNewActivityData({ ...newActivityData, startTime: e.target.value })}
                            className="w-1/2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                          <span className="text-xs text-slate-400">-</span>
                          <input
                            type="time"
                            value={newActivityData.endTime}
                            onChange={(e) => setNewActivityData({ ...newActivityData, endTime: e.target.value })}
                            className="w-1/2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Category / Type (Optional)</label>
                        <select
                          value={newActivityData.category || ''}
                          onChange={(e) => setNewActivityData({ ...newActivityData, category: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none"
                        >
                          <option value="">-- None / Unclassified --</option>
                          <option value="Sightseeing">Sightseeing</option>
                          <option value="Dining">Dining</option>
                          <option value="Transport">Transport</option>
                          <option value="Culture">Culture</option>
                          <option value="Leisure">Leisure</option>
                          <option value="Adventure">Adventure</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Location</label>
                        <input
                          type="text"
                          placeholder="Location name or address"
                          value={newActivityData.location}
                          onChange={(e) => setNewActivityData({ ...newActivityData, location: e.target.value })}
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">
                          Assign Supplier (Blocks Guides &amp; Lone Providers)
                        </label>
                        <select
                          value={newActivityData.supplierId || ''}
                          onChange={(e) => {
                            setNewActivityData({ ...newActivityData, supplierId: e.target.value });
                            setNewActivitySupplierError(null);
                          }}
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="">-- No Direct Supplier --</option>
                          {sortedSuppliers.map((s) => {
                            const check = checkSupplierBlockedForDates({
                              supplierId: s.id,
                              startDate: day.date,
                              endDate: day.date,
                              mode: 'booking',
                              suppliers,
                              itineraries,
                              supplierBookings,
                              excludeTripId: trip.id,
                            });
                            const isBlocked = check.isBlocked && s.id !== newActivityData.supplierId;
                            return (
                              <option key={s.id} value={s.id} disabled={isBlocked}>
                                {s.name} {s.category === 'Guide' ? '[Guide]' : ''} {s.isLoneProvider ? '★ (LONE PROVIDER)' : ''} {check.isBlocked ? `🔒 (${formatShortBlockLabel(check)})` : ''}
                              </option>
                            );
                          })}
                        </select>
                        {(() => {
                          if (!newActivityData.supplierId) return null;
                          const c = checkSupplierBlockedForDates({
                            supplierId: newActivityData.supplierId,
                            startDate: day.date,
                            endDate: day.date,
                            mode: 'booking',
                            suppliers,
                            itineraries,
                            supplierBookings,
                            excludeTripId: trip.id,
                          });
                          if (!c.isBlocked && !newActivitySupplierError) return null;
                          return (
                            <p className="mt-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                              {newActivitySupplierError || c.reason}
                            </p>
                          );
                        })()}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-600 uppercase">Description / Notes</label>
                      <textarea
                        rows={2}
                        placeholder="Details for client view and operational staff..."
                        value={newActivityData.description}
                        onChange={(e) => setNewActivityData({ ...newActivityData, description: e.target.value })}
                        className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    {/* Optional Activity & Internal Participants Selector */}
                    <OptionalActivityFields
                      compact={true}
                      isOptional={Boolean(newActivityData.isOptional)}
                      optionalParticipants={newActivityData.optionalParticipants || []}
                      suggestedParticipants={tourParticipantNames}
                      onChangeOptional={(checked) =>
                        setNewActivityData({
                          ...newActivityData,
                          isOptional: checked,
                          included: checked ? false : true,
                          optionalParticipants: checked
                            ? newActivityData.optionalParticipants || []
                            : [],
                        })
                      }
                      onChangeParticipants={(participants) =>
                        setNewActivityData({
                          ...newActivityData,
                          optionalParticipants: participants,
                        })
                      }
                    />

                    {/* Include in Tour Feedback Survey Checkbox */}
                    <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer hover:bg-amber-50 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(newActivityData.includeInFeedbackSurvey)}
                        onChange={(e) =>
                          setNewActivityData({
                            ...newActivityData,
                            includeInFeedbackSurvey: e.target.checked,
                          })
                        }
                        className="mt-0.5 w-4 h-4 accent-amber-600 rounded border-amber-300 cursor-pointer"
                      />
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">
                          Include in tour feedback survey
                        </span>
                        <span className="text-[10px] text-slate-600">
                          Tick this box to ask participants to rate this activity (1–5) on the anonymous tour feedback survey.
                        </span>
                      </div>
                    </label>

                    {/* Optional Venue Address, Contact Phone & Other Notes (Visible to Tour Guide) */}
                    <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-900">
                          Venue Contact &amp; Guide Details (Optional)
                        </span>
                        <span className="text-[10px] font-semibold text-indigo-700">
                          Visible in Guide Portal
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-700 uppercase">
                            Activity Address (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            placeholder="e.g. 23 King David St, Jerusalem"
                            value={newActivityData.address || ''}
                            onChange={(e) =>
                              setNewActivityData({ ...newActivityData, address: e.target.value })
                            }
                            className="w-full mt-1 px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-700 uppercase">
                            Contact Phone Number (Optional)
                          </label>
                          <input
                            type="tel"
                            maxLength={80}
                            placeholder="e.g. +972-2-620-8888"
                            value={newActivityData.contactPhone || ''}
                            onChange={(e) =>
                              setNewActivityData({ ...newActivityData, contactPhone: e.target.value })
                            }
                            className="w-full mt-1 px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-700 uppercase">
                          Other Notes (Optional)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1500}
                          placeholder="Meeting point instructions, entrance gate, dress code, confirmation code, contact person..."
                          value={newActivityData.otherNotes || ''}
                          onChange={(e) =>
                            setNewActivityData({ ...newActivityData, otherNotes: e.target.value })
                          }
                          className="w-full mt-1 px-2.5 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500 leading-relaxed"
                        />
                      </div>
                    </div>

                    {/* Cost Inputs: Full Financial View Members Only */}
                    {hasFullFinancialView ? (
                      <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/90 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] font-bold text-amber-950 uppercase flex items-center gap-1">
                            <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                            <span>Financials (Full Financial View Only)</span>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-slate-600 uppercase">Cost Basis</label>
                            <div className="flex bg-slate-100 rounded-lg p-0.5">
                              {(['global', 'perPerson', 'noCost'] as const).map(basis => (
                                <button
                                  key={basis}
                                  type="button"
                                  onClick={() => setNewActivityData({ ...newActivityData, costBasis: basis, ourCost: basis === 'noCost' ? 0 : newActivityData.ourCost })}
                                  className={`flex-1 text-[10px] font-bold py-1.5 rounded-md transition-all ${
                                    (newActivityData.costBasis || 'global') === basis
                                      ? 'bg-white shadow text-slate-900'
                                      : 'text-slate-500 hover:text-slate-700'
                                  }`}
                                >
                                  {basis === 'global' ? 'Our cost global' : basis === 'perPerson' ? 'Our cost per person' : 'No cost'}
                                </button>
                              ))}
                            </div>
                          </div>
                          {newActivityData.costBasis !== 'noCost' && (
                            <div>
                              <label className="text-[10px] font-bold text-slate-600 uppercase">Amount ({trip.currency})</label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="0"
                                value={newActivityData.ourCost ?? ''}
                                onChange={(e) => setNewActivityData({ ...newActivityData, ourCost: e.target.value ? Number(e.target.value) : undefined })}
                                className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[10px] text-slate-400 flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Cost estimation restricted to Full Financial View members.</span>
                      </div>
                    )}

                    {/* AUTOMATIC BOOKING STATUS & STAFF ASSIGNMENT MARKER SECTION */}
                    <div className="p-3 bg-white rounded-xl border border-amber-300/80 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                          <span>Internal Working Booking Marker &amp; Staff Assignment</span>
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">Color-coded across itinerary</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[10px] font-bold text-slate-700 uppercase block mb-1">
                            Booking Status *
                          </label>
                          <select
                            value={newActivityData.bookingStatus || 'to be booked'}
                            onChange={(e) =>
                              setNewActivityData({
                                ...newActivityData,
                                bookingStatus: e.target.value as any,
                              })
                            }
                            className={`w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border outline-none ${
                              newActivityData.bookingStatus === 'confirmed'
                                ? 'bg-emerald-50 text-emerald-950 border-emerald-400'
                                : newActivityData.bookingStatus === 'booking requested'
                                ? 'bg-blue-50 text-blue-950 border-blue-400'
                                : 'bg-yellow-50 text-yellow-950 border-yellow-400'
                            }`}
                          >
                            <option value="to be booked">🟡 To Be Booked (Yellow)</option>
                            <option value="booking requested">🔵 Booking Requested (Blue)</option>
                            <option value="confirmed">🟢 Confirmed / Booked (Green)</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-700 uppercase block mb-1">
                            Assign Booking To Staff Member
                          </label>
                          <select
                            value={newActivityData.assignedBookingStaffId || ''}
                            onChange={(e) =>
                              setNewActivityData({
                                ...newActivityData,
                                assignedBookingStaffId: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg outline-none"
                          >
                            <option value="">-- Select Staff Member --</option>
                            {staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.department.split(' ')[0]})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          {newActivityData.bookingStatus === 'to be booked' && (
                            <div>
                              <label className="text-[10px] font-bold text-yellow-900 uppercase block mb-1">
                                Timeframe / Deadline to Book
                              </label>
                              <div className="flex items-center gap-1">
                                <input
                                  type="date"
                                  value={newActivityData.bookingDeadline || ''}
                                  onChange={(e) =>
                                    setNewActivityData({
                                      ...newActivityData,
                                      bookingDeadline: e.target.value,
                                    })
                                  }
                                  className="w-1/2 px-2 py-1.5 text-xs font-semibold bg-white border border-yellow-300 rounded-lg outline-none"
                                />
                                <select
                                  value={newActivityData.bookingTimeframe || 'Within 48 hours'}
                                  onChange={(e) =>
                                    setNewActivityData({
                                      ...newActivityData,
                                      bookingTimeframe: e.target.value,
                                    })
                                  }
                                  className="w-1/2 px-1.5 py-1.5 text-[11px] font-bold bg-white border border-yellow-300 rounded-lg outline-none text-yellow-950"
                                >
                                  <option value="Within 24 hours">24 Hours</option>
                                  <option value="Within 48 hours">48 Hours</option>
                                  <option value="Within 7 days">7 Days</option>
                                  <option value="Urgent">Urgent</option>
                                </select>
                              </div>
                            </div>
                          )}

                          {newActivityData.bookingStatus === 'booking requested' && (
                            <div>
                              <label className="text-[10px] font-bold text-blue-900 uppercase block mb-1">
                                Follow-up Date *
                              </label>
                              <input
                                type="date"
                                value={newActivityData.followUpDate || ''}
                                onChange={(e) =>
                                  setNewActivityData({
                                    ...newActivityData,
                                    followUpDate: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-bold text-blue-950 bg-white border border-blue-400 rounded-lg outline-none"
                              />
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100">
                             <label className="text-[10px] font-bold uppercase text-slate-500">Internal Notes (Not for Client)</label>
                             <textarea
                               rows={2}
                               value={newActivityData.internalNotes || ''}
                               onChange={(e) => setNewActivityData({ ...newActivityData, internalNotes: e.target.value })}
                               className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                             />
                           </div>

                          {newActivityData.bookingStatus === 'confirmed' && (
 
                            <div className="text-[11px] text-emerald-800 bg-emerald-50 p-2 rounded-lg border border-emerald-200 font-medium">
                              ✓ Confirmed. No booking tasks required.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                      </div>

                      {/* Sticky Footer: Always visible on screen, never off-screen */}
                      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2 shrink-0 z-10 sticky bottom-0">
                        <button
                          type="button"
                          onClick={() => setActiveDayIdForNewActivity(null)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCreateActivity(day.id)}
                          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save Activity</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* BOTTOM OF DAY: MEALS INCLUDED EDITOR */}
              <DayMealsEditor
                day={day}
                tripMealPlan={trip.mealPlan}
                hideMealsOnLiveLink={Boolean(trip.hideMealsOnLiveLink)}
                onToggleHideMealsOnLiveLink={(hide) =>
                  updateItinerary({
                    ...trip,
                    hideMealsOnLiveLink: hide,
                  })
                }
                onSave={(meals) =>
                  updateDayInItinerary(trip.id, {
                    ...day,
                    mealsIncluded: meals,
                  })
                }
              />

              {/* BOTTOM OF DAY: INTERNAL OPERATOR NOTES (HIDDEN FROM CLIENT LIVE LINK) */}
              <DayOperatorNotesEditor
                day={day}
                onSave={(operatorNotes) =>
                  updateDayInItinerary(trip.id, {
                    ...day,
                    operatorNotes,
                  })
                }
              />
            </div>
            </div>
          );
        })}
        </div>
      )}

      {/* Edit Activity Modal */}
      {editingActivity && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl w-[96vw] max-w-5xl shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden animate-scale-in">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white shrink-0">
              <h3 className="text-base font-extrabold text-slate-900">Edit Activity Details</h3>
              <button
                type="button"
                onClick={() => setEditingActivity(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleUpdateActivitySubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="space-y-3.5">
                    <div>
                      <label className="text-xs font-bold text-slate-600 uppercase">Activity Title *</label>
                      <input
                        type="text"
                        required
                        value={editingActivity.activity.title}
                        onChange={(e) =>
                          setEditingActivity({
                            ...editingActivity,
                            activity: { ...editingActivity.activity, title: e.target.value },
                          })
                        }
                        className="w-full mt-1 px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-slate-600 uppercase">Start Time</label>
                        <input
                          type="time"
                          required
                          value={editingActivity.activity.startTime}
                          onChange={(e) =>
                            setEditingActivity({
                              ...editingActivity,
                              activity: { ...editingActivity.activity, startTime: e.target.value },
                            })
                          }
                          className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600 uppercase">End Time</label>
                        <input
                          type="time"
                          required
                          value={editingActivity.activity.endTime}
                          onChange={(e) =>
                            setEditingActivity({
                              ...editingActivity,
                              activity: { ...editingActivity.activity, endTime: e.target.value },
                            })
                          }
                          className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-600 uppercase">Location</label>
                      <input
                        type="text"
                        value={editingActivity.activity.location}
                        onChange={(e) =>
                          setEditingActivity({
                            ...editingActivity,
                            activity: { ...editingActivity.activity, location: e.target.value },
                          })
                        }
                        className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-600 uppercase">Description</label>
                      <textarea
                        rows={3}
                        value={editingActivity.activity.description}
                        onChange={(e) =>
                          setEditingActivity({
                            ...editingActivity,
                            activity: { ...editingActivity.activity, description: e.target.value },
                          })
                        }
                        className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg leading-relaxed"
                      />
                    </div>

                    <OptionalActivityFields
                      isOptional={Boolean(editingActivity.activity.isOptional)}
                      optionalParticipants={editingActivity.activity.optionalParticipants || []}
                      suggestedParticipants={tourParticipantNames}
                      onChangeOptional={(checked) =>
                        setEditingActivity({
                          ...editingActivity,
                          activity: {
                            ...editingActivity.activity,
                            isOptional: checked ? true : undefined,
                            included: checked ? false : true,
                            optionalParticipants: checked
                              ? editingActivity.activity.optionalParticipants || []
                              : undefined,
                          },
                        })
                      }
                      onChangeParticipants={(participants) =>
                        setEditingActivity({
                          ...editingActivity,
                          activity: {
                            ...editingActivity.activity,
                            optionalParticipants: participants,
                          },
                        })
                      }
                    />

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer hover:bg-amber-50 transition-colors">
                      <input
                        type="checkbox"
                        checked={Boolean(editingActivity.activity.includeInFeedbackSurvey)}
                        onChange={(e) =>
                          setEditingActivity({
                            ...editingActivity,
                            activity: {
                              ...editingActivity.activity,
                              includeInFeedbackSurvey: e.target.checked ? true : undefined,
                            },
                          })
                        }
                        className="mt-0.5 w-4 h-4 accent-amber-600 rounded border-amber-300 cursor-pointer"
                      />
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">
                          Include in tour feedback survey
                        </span>
                        <span className="text-[10px] text-slate-600">
                          Tick this box to include this activity in the anonymous tour feedback survey (1–5 rating).
                        </span>
                      </div>
                    </label>
                  </div>

                  <div className="space-y-3.5">
                    <div className="p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900">
                          Venue Contact &amp; Guide Details (Optional)
                        </span>
                        <span className="text-[10px] font-semibold text-indigo-700">
                          Visible in Guide Portal
                        </span>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-700 uppercase">
                          Activity Address (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          placeholder="e.g. 23 King David St, Jerusalem"
                          value={editingActivity.activity.address || ''}
                          onChange={(e) =>
                            setEditingActivity({
                              ...editingActivity,
                              activity: {
                                ...editingActivity.activity,
                                address: e.target.value || undefined,
                              },
                            })
                          }
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-700 uppercase">
                          Contact Phone Number (Optional)
                        </label>
                        <input
                          type="tel"
                          maxLength={80}
                          placeholder="e.g. +972-2-620-8888"
                          value={editingActivity.activity.contactPhone || ''}
                          onChange={(e) =>
                            setEditingActivity({
                              ...editingActivity,
                              activity: {
                                ...editingActivity.activity,
                                contactPhone: e.target.value || undefined,
                              },
                            })
                          }
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-700 uppercase">
                          Other Notes (Optional)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1500}
                          placeholder="Meeting point instructions, entrance gate, dress code, confirmation code, contact person..."
                          value={editingActivity.activity.otherNotes || ''}
                          onChange={(e) =>
                            setEditingActivity({
                              ...editingActivity,
                              activity: {
                                ...editingActivity.activity,
                                otherNotes: e.target.value || undefined,
                              },
                            })
                          }
                          className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500 leading-relaxed"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-600 uppercase">
                        Internal Staff Notes (Hidden from Client)
                      </label>
                      <textarea
                        rows={2}
                        value={editingActivity.activity.internalNotes || ''}
                        onChange={(e) =>
                          setEditingActivity({
                            ...editingActivity,
                            activity: {
                              ...editingActivity.activity,
                              internalNotes: e.target.value,
                            },
                          })
                        }
                        className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end space-x-2.5 shrink-0 z-10">
                <button type="button" onClick={() => setEditingActivity(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Partner Hotel Modal */}
      {isAddHotelModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Add Partner Luxury Hotel</h3>

            <form onSubmit={handleSaveNewHotel} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Hotel Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. The American Colony Hotel"
                  value={newHotel.name}
                  onChange={(e) => setNewHotel({ ...newHotel, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">City</label>
                  <input
                    type="text"
                    required
                    value={newHotel.city}
                    onChange={(e) => setNewHotel({ ...newHotel, city: e.target.value })}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Board Basis</label>
                  <select
                    value={newHotel.boardBasis}
                    onChange={(e) => setNewHotel({ ...newHotel, boardBasis: e.target.value as any })}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Bed & Breakfast">Bed & Breakfast</option>
                    <option value="Half Board">Half Board</option>
                    <option value="Full Board">Full Board</option>
                    <option value="Room Only">Room Only</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Hotel Description</label>
                <textarea
                  rows={2}
                  placeholder="Atmosphere, heritage, grounds, concierge notes..."
                  value={newHotel.description}
                  onChange={(e) => setNewHotel({ ...newHotel, description: e.target.value })}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Cost Basis</label>
                  <select
                    value={newHotel.costBasis || 'global'}
                    onChange={(e) => setNewHotel({ ...newHotel, costBasis: e.target.value as any })}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="global">Global (Total Cost)</option>
                    <option value="perPerson">Per Person</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Our Cost</label>
                  <input
                    type="number"
                    value={newHotel.ourCost}
                    onChange={(e) => setNewHotel({ ...newHotel, ourCost: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddHotelModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-slate-900 text-white font-bold text-xs rounded-lg shadow-xs"
                >
                  Add Hotel to Roster
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hotel Detail Modal */}
      <HotelDetailModal
        hotel={selectedHotelForModal}
        onClose={() => setSelectedHotelForModal(null)}
      />

      {/* Ctrl + Type Activity Name Auto-Inserter Modal */}
      <CtrlActivityAutoInserterModal
        trip={trip}
        isOpen={isCtrlInserterOpen}
        onClose={() => setIsCtrlInserterOpen(false)}
        initialQuery={ctrlInserterQuery}
        defaultDayId={ctrlInserterDayId}
      />

      {/* Shift + Type Keyword Auto-Inserter Listener & HUD (Active in Visual Timeline & Classic List views) */}
      {plannerMode !== 'large_table' && (
        <ShiftKeywordListener
          trip={trip}
          activeDayId={selectedLargeTableDayId || trip.days[0]?.id}
        />
      )}

      {/* Generate Live Client Link Modal */}
      <GenerateClientLinkModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        tripId={trip.id}
      />

      {/* Place Particular Logo on Itinerary Modal */}
      {isItineraryLogoModalOpen && (
        <ItineraryLogoModal
          isOpen={isItineraryLogoModalOpen}
          onClose={() => setIsItineraryLogoModalOpen(false)}
          itinerary={trip}
        />
      )}

      {/* Change / Upload Hero Photo on Itinerary Modal */}
      {isHeroPhotoModalOpen && (
        <ItineraryHeroPhotoModal
          isOpen={isHeroPhotoModalOpen}
          onClose={() => setIsHeroPhotoModalOpen(false)}
          itinerary={trip}
        />
      )}

      {/* Add / Edit Live-Link Photo Banner for a Specific Day */}
      <DayBannerPhotoModal
        isOpen={Boolean(bannerDayToEdit)}
        onClose={() => setBannerDayToEdit(null)}
        day={bannerDayToEdit}
        onSave={async (updatedDay) => {
          await updateDayInItinerary(trip.id, updatedDay);
        }}
      />

      {/* Change Hotel at which Client is Staying Modal */}
      {isChangeHotelModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Change Client Hotel Stay
                  </h3>
                  <p className="text-xs text-slate-500">
                    Update hotel property accommodations for {trip.title} ({totalDays} Nights)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsChangeHotelModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold p-1 rounded-lg hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase block mb-1">
                  Enter Hotel Name *
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 text-amber-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetHotelCustomName}
                    onChange={(e) => {
                      setTargetHotelCustomName(e.target.value);
                      const match = hotels.find(
                        (h) => h.name.toLowerCase() === e.target.value.trim().toLowerCase()
                      );
                      setTargetHotelId(match ? match.id : '');
                    }}
                    placeholder="Type hotel name (e.g. King David Hotel, The Norman, Waldorf Astoria)..."
                    className="w-full pl-10 pr-3 py-2.5 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-xl focus:border-amber-500 outline-none"
                  />
                </div>
              </div>

              {hotels.length > 0 && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                    Or select from previous hotel entries ({hotels.length}):
                  </label>
                  <select
                    value={targetHotelId}
                    onChange={(e) => {
                      setTargetHotelId(e.target.value);
                      const sel = hotels.find((h) => h.id === e.target.value);
                      if (sel) setTargetHotelCustomName(sel.name);
                    }}
                    className="w-full px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
                  >
                    <option value="">-- Choose from existing hotels --</option>
                    {hotels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} &bull; {h.city}, {h.country} ({h.starRating}★){hasFullFinancialView ? ` - $${h.pricePerNight} ${h.currency}/night` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Selected Hotel Preview Card */}
              {(() => {
                const sel = hotels.find((h) => h.id === targetHotelId);
                if (!sel) return null;
                return (
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-extrabold text-slate-900 text-sm">{sel.name}</div>
                      <div className="flex items-center text-amber-500 text-xs font-bold">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        <span className="ml-1">{sel.starRating} Stars &bull; {sel.city}</span>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>{sel.address || `${sel.city}, ${sel.country}`}</span>
                    </div>
                    {sel.description && (
                      <p className="text-xs text-slate-500 line-clamp-2">{sel.description}</p>
                    )}
                    {sel.amenities && sel.amenities.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {sel.amenities.slice(0, 5).map((a, i) => (
                          <span key={i} className="px-2 py-0.5 bg-white border border-slate-200 rounded-md text-[10px] text-slate-600">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Cost Configuration */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Nightly Cost Basis *
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    value={targetHotelOurCost}
                    onChange={(e) => setTargetHotelOurCost(Number(e.target.value))}
                    placeholder="Amount"
                    className="w-full px-3 py-2 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-xl"
                  />
                  <select
                    value={targetHotelCostBasis}
                    onChange={(e) => setTargetHotelCostBasis(e.target.value as 'global' | 'perPerson')}
                    className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl"
                  >
                    <option value="global">Global Cost</option>
                    <option value="perPerson">Per Person Cost</option>
                  </select>
                </div>
              </div>

              {/* Assignment Scope */}
              <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-950">
                  Stay Duration &amp; Night Allocation
                </div>

                <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={applyToAllNights}
                    onChange={(e) => setApplyToAllNights(e.target.checked)}
                    className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500 cursor-pointer"
                  />
                  <span>Apply to all {totalDays} nights of this tour</span>
                </label>

                {!applyToAllNights && (
                  <div className="pt-2 border-t border-amber-200/60 space-y-2">
                    <div className="text-[11px] font-bold text-slate-600">Select specific nights:</div>
                    <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                      {trip.days.map((d) => (
                        <label
                          key={d.id}
                          className="flex items-center space-x-2 text-xs bg-white p-2 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={selectedDayIdsForHotel.includes(d.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedDayIdsForHotel([...selectedDayIdsForHotel, d.id]);
                              } else {
                                setSelectedDayIdsForHotel(selectedDayIdsForHotel.filter((id) => id !== d.id));
                              }
                            }}
                            className="w-3.5 h-3.5 text-amber-600 rounded"
                          />
                          <span className="truncate">
                            Day {d.dayNumber}: {d.title || d.date}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsChangeHotelModalOpen(false)}
                className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl border border-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyHotelChange}
                className="px-6 py-2 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-2 cursor-pointer pointer-events-auto"
              >
                <Check className="w-4 h-4 text-amber-400" />
                <span>Save Hotel Accommodation</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingHotelAssignment && (
        <HotelCostModal
          hotelName={pendingHotelAssignment.hotelName}
          nights={pendingHotelAssignment.targetDays}
          onConfirm={(config) => {
            const assignment = pendingHotelAssignment;
            setPendingHotelAssignment(null);
            assignment.targetDays.forEach((day) => {
              updateDayInItinerary(trip.id, {
                ...day,
                hotelId: assignment.hotelId || undefined,
                hotelName: assignment.hotelName || undefined,
                costBasis: config.costBasis,
                ourCost: config.ourCost,
              });
            });
            setHotelChangeSuccessMsg(`Successfully updated hotel to "${assignment.hotelName}" for ${assignment.targetDays.length} tour nights!`);
            setTimeout(() => setHotelChangeSuccessMsg(null), 3500);
          }}
          onCancel={() => setPendingHotelAssignment(null)}
        />
      )}

      <AiItineraryDesignerModal
        isOpen={isAiDesignerOpen}
        onClose={() => {
          setIsAiDesignerOpen(false);
          setAiPreselectedTemplateIds(undefined);
        }}
        existingTrip={trip}
        initialSelectedTemplateIds={aiPreselectedTemplateIds}
      />

      <DayTemplateEditorModal
        isOpen={Boolean(templateDayToSave)}
        onClose={() => setTemplateDayToSave(null)}
        seedFromItineraryDay={templateDayToSave}
        defaultDestination={trip.destination}
        onSaved={(tpl) => {
          setHotelChangeSuccessMsg(
            `Saved Day ${templateDayToSave?.dayNumber || ''} as reusable Template Day "${tpl.name}" for AI Itinerary Designer!`
          );
          setTimeout(() => setHotelChangeSuccessMsg(null), 4000);
        }}
      />
    </div>
  );
};
