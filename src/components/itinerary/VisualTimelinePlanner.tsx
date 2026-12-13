import React, { useState, useRef, useMemo } from 'react';
import {
  Clock,
  Plus,
  Trash2,
  Edit2,
  GripVertical,
  GripHorizontal,
  Sparkles,
  AlertTriangle,
  Building,
  Calendar,
  Search,
  Star,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ChevronDown,
  Info,
  Maximize2,
  Tag,
  BookOpen,
  Edit3,
  ArrowDown,
  DollarSign,
  Check,
  BookmarkPlus,
  Camera,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ActivityCatalogItem,
  HotelInfo,
  ItineraryActivity,
  ItineraryDay,
  SavedDescriptionSnippet,
} from '../../types';
import { resolveSavedActivityCost } from '../../utils/costUtils';
import { LoneProviderAvailabilityChecker } from '../suppliers/LoneProviderAvailabilityChecker';
import { LargeDayTableWorkspace } from './LargeDayTableWorkspace';
import { SavedDescriptionGeneratorModal } from './SavedDescriptionGeneratorModal';
import {
  InternalBookingMarker,
  normalizeBookingStatus,
  getBookingStatusDetails,
  getActivityCardColorClasses,
} from './InternalBookingMarker';
import {
  checkSupplierBlockedForDates,
  formatShortBlockLabel,
  getGuideSortedSuppliers,
} from '../../utils/guideAvailability';
import { DayMealsEditor } from './DayMealsEditor';
import { DayOperatorNotesEditor } from './DayOperatorNotesEditor';
import {
  OptionalActivityFields,
  sanitizeOptionalParticipants,
} from './OptionalActivityFields';
import { DayOptionalParticipantsNote } from './DayOptionalParticipantsNote';
import { formatBannerDayDate, formatBannerDayTag } from '../../utils/mealPlanUtils';
import { stripPlaceholderActivityDescription } from '../../utils/activityDescriptionUtils';

interface VisualTimelinePlannerProps {
  tripId: string;
  onOpenHotelModal: (hotel: HotelInfo) => void;
  onSaveDayAsTemplate?: (day: ItineraryDay) => void;
  onEditDayBanner?: (day: ItineraryDay) => void;
}

// 48 half-hour slots: 00:00, 00:30, 01:00, ..., 23:30
const HALF_HOUR_SLOTS = Array.from({ length: 48 }, (_, i) => i * 0.5);
const VERTICAL_SLOT_HEIGHT_PX = 52; // 52px per 30-min slot (104px per hour)
const HORIZONTAL_SLOT_WIDTH_PX = 58; // 58px per 30-min slot (116px per hour)

const formatHourLabel = (hourFraction: number) => {
  const clamped = Math.max(0, Math.min(24, hourFraction));
  const totalMins = Math.round(clamped * 60);
  const wholeH = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(wholeH)}:${pad(mins)}`;
};

const formatDurationShort = (hours: number) => {
  const rounded = Math.round(hours * 100) / 100;
  if (rounded === 0.5) return '30m';
  return `${rounded}h`;
};

const parseTimeToHourFraction = (timeStr?: string): number => {
  if (!timeStr || !timeStr.includes(':')) return 9;
  const [h, m] = timeStr.split(':').map(Number);
  return h + (m || 0) / 60;
};

export const VisualTimelinePlanner: React.FC<VisualTimelinePlannerProps> = ({
  tripId,
  onOpenHotelModal,
  onSaveDayAsTemplate,
  onEditDayBanner,
}) => {
  const {
    itineraries,
    hotels,
    suppliers,
    supplierBookings,
    activityCatalog,
    addActivityCatalogItem,
    addActivityToDay,
    updateActivityInDay,
    deleteActivityFromDay,
    updateActivityBookingStatus,
    staff,
    moveActivity,
    conflicts,
    updateItinerary,
    updateDayInItinerary,
    addHotel,
    setPendingHotelAssignment,
    hasFullFinancialView,
    expenses,
    convertCurrency,
    passports,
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

  // Drag and Drop between hours / days
  const [draggedActivityInfo, setDraggedActivityInfo] = useState<{
    activity: ItineraryActivity;
    sourceDayId: string;
  } | null>(null);

  const [hoveredDropTarget, setHoveredDropTarget] = useState<{
    dayId: string;
    hour: number;
  } | null>(null);

  // Live preview state while vertically dragging the bottom edge of an activity box
  const [verticalResizePreview, setVerticalResizePreview] = useState<{
    dayId: string;
    actId: string;
    previewEndH: number;
  } | null>(null);

  // Hotel prompt & freely editable hotel state for each day
  const [editingHotelDays, setEditingHotelDays] = useState<Record<string, boolean>>({});
  const [hotelInputValues, setHotelInputValues] = useState<Record<string, string>>({});
  const [hotelFeedback, setHotelFeedback] = useState<Record<string, string>>({});

  const daysMissingHotel = useMemo(() => {
    if (!trip?.days) return [];
    return trip.days.filter((d) => {
      const hasName = Boolean(d.hotelName && d.hotelName.trim());
      const hasObj = Boolean(d.hotelId && hotels.some((h) => h.id === d.hotelId));
      return !hasName && !hasObj;
    });
  }, [trip, hotels]);

  // Quick Add Activity Modal
  const [quickAddDayId, setQuickAddDayId] = useState<string | null>(null);
  const [quickAddStartHour, setQuickAddStartHour] = useState<number>(0);
  const [quickAddDuration, setQuickAddDuration] = useState<number>(2);
  const [quickAddSourceMode, setQuickAddSourceMode] = useState<'library' | 'custom'>('library');
  const [quickAddSelectedLibraryId, setQuickAddSelectedLibraryId] = useState<string>('');
  const [quickAddSaveToLibrary, setQuickAddSaveToLibrary] = useState<boolean>(true);
  const [quickAddLibraryKeyword, setQuickAddLibraryKeyword] = useState<string>('');
  const [quickAddTitle, setQuickAddTitle] = useState<string>('');
  const [quickAddLocation, setQuickAddLocation] = useState<string>('');
  const [quickAddDescription, setQuickAddDescription] = useState<string>('');
  const [quickAddCategory, setQuickAddCategory] = useState<string>('');
  const [quickAddSupplierId, setQuickAddSupplierId] = useState<string>('');
  const [quickAddBookingStatus, setQuickAddBookingStatus] = useState<string>('to be booked');
  const [quickAddStaffId, setQuickAddStaffId] = useState<string>('');
  const [quickAddDeadline, setQuickAddDeadline] = useState<string>('');
  const [quickAddBookingTimeframe, setQuickAddBookingTimeframe] = useState<string>('Within 48 hours');
  const [quickAddFollowUpDate, setQuickAddFollowUpDate] = useState<string>('');
  const [quickAddCost, setQuickAddCost] = useState<number | string>(0);
  const [quickAddCostBasis, setQuickAddCostBasis] = useState<'global' | 'perPerson' | 'noCost'>('global');
  const [quickAddAddress, setQuickAddAddress] = useState<string>('');
  const [quickAddContactPhone, setQuickAddContactPhone] = useState<string>('');
  const [quickAddOtherNotes, setQuickAddOtherNotes] = useState<string>('');
  const [quickAddIncludeInFeedbackSurvey, setQuickAddIncludeInFeedbackSurvey] = useState<boolean>(false);
  const [quickAddIsOptional, setQuickAddIsOptional] = useState<boolean>(false);
  const [quickAddOptionalParticipants, setQuickAddOptionalParticipants] = useState<string[]>([]);

  // Manual Edit Activity State
  const [editingActivityState, setEditingActivityState] = useState<{
    dayId: string;
    activity: ItineraryActivity;
  } | null>(null);

  // Large Table Workspace Modal State
  const [largeTableDayId, setLargeTableDayId] = useState<string | null>(null);

  // Keyword Description Generator Modal State
  const [isKeywordModalOpen, setIsKeywordModalOpen] = useState(false);
  const [keywordTarget, setKeywordTarget] = useState<'quickAdd' | 'editing' | null>(null);

  // Lone Provider Auditor Modal Trigger
  const [auditSupplierState, setAuditSupplierState] = useState<{
    supplierId: string;
    date: string;
  } | null>(null);

  // View style: 'vertical' (hours stacked down with drag-down expand) or 'horizontal' (track)
  const [viewOrientation, setViewOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [timelineBlockAlert, setTimelineBlockAlert] = useState<string | null>(null);

  if (!trip) return null;

  const sortedSuppliers = getGuideSortedSuppliers(suppliers);

  // Check Guide & Lone Provider clash helper for any supplier and date
  const checkLoneProviderClash = (supplierId?: string, date?: string) => {
    if (!supplierId || !date) return null;
    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) return null;

    const check = checkSupplierBlockedForDates({
      supplierId,
      startDate: date,
      endDate: date,
      mode: 'booking',
      suppliers,
      itineraries,
      supplierBookings,
      excludeTripId: trip.id,
    });

    if (!check.isExclusiveResource && !check.isBlocked) return null;

    if (check.isBlocked) {
      return {
        clash: true,
        supplier,
        message: check.reason || `BLOCKED: ${supplier.name} is already booked on ${date}.`,
      };
    }

    return {
      clash: false,
      supplier,
      message: `FREE: ${supplier.name} has zero bookings on ${date} and is available without clash.`,
    };
  };

  // Drag start for moving activity
  const handleDragStart = (e: React.DragEvent, act: ItineraryActivity, dayId: string) => {
    setDraggedActivityInfo({ activity: act, sourceDayId: dayId });
    e.dataTransfer.setData('text/plain', JSON.stringify({ actId: act.id, dayId }));
    e.dataTransfer.effectAllowed = 'move';
  };

  // Drag over target hour box
  const handleDragOver = (e: React.DragEvent, targetDayId: string, hour: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!hoveredDropTarget || hoveredDropTarget.dayId !== targetDayId || hoveredDropTarget.hour !== hour) {
      setHoveredDropTarget({ dayId: targetDayId, hour });
    }
  };

  // Drop onto target hour box
  const handleDrop = (targetDayId: string, targetHour: number) => {
    if (!draggedActivityInfo) return;

    const { activity, sourceDayId } = draggedActivityInfo;
    const targetDay = trip.days.find((d) => d.id === targetDayId);
    if (
      sourceDayId !== targetDayId &&
      activity.supplierId &&
      targetDay &&
      trip.status !== 'Cancelled'
    ) {
      const check = checkSupplierBlockedForDates({
        supplierId: activity.supplierId,
        startDate: targetDay.date,
        endDate: targetDay.date,
        mode: 'booking',
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId: trip.id,
      });
      if (check.isBlocked) {
        setTimelineBlockAlert(
          check.reason || `Cannot move "${activity.title}" to ${targetDay.date}: guide/supplier is already booked.`
        );
        setTimeout(() => setTimelineBlockAlert(null), 6000);
        setDraggedActivityInfo(null);
        setHoveredDropTarget(null);
        return;
      }
    }

    const currentStart = parseTimeToHourFraction(activity.startTime);
    const currentEnd = parseTimeToHourFraction(activity.endTime);
    const duration = Math.max(0.5, Math.round((currentEnd - currentStart) * 2) / 2);

    const newStartH = Math.max(0, Math.min(23.5, targetHour));
    const newEndH = Math.min(24, Math.max(newStartH + 0.5, newStartH + duration));

    const newStartStr = formatHourLabel(newStartH);
    const newEndStr = formatHourLabel(newEndH);

    moveActivity(
      trip.id,
      sourceDayId,
      targetDayId,
      activity.id,
      newStartStr,
      newEndStr
    );

    setDraggedActivityInfo(null);
    setHoveredDropTarget(null);
  };

  // Save or update hotel name freely for a day
  const handleSaveDayHotel = (dayId: string) => {
    if (!trip) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (!targetDay) return;

    const rawInput = hotelInputValues[dayId];
    const currentName =
      targetDay.hotelName || hotels.find((h) => h.id === targetDay.hotelId)?.name || '';
    const hotelName = (rawInput !== undefined ? rawInput : currentName).trim();

    if (!hotelName) {
      updateDayInItinerary(trip.id, {
        ...targetDay,
        hotelId: undefined,
        hotelName: undefined,
      });
      setHotelInputValues((prev) => ({ ...prev, [dayId]: '' }));
      setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
      setHotelFeedback((prev) => ({ ...prev, [dayId]: 'Hotel removed' }));
      setTimeout(() => {
        setHotelFeedback((prev) => {
          const next = { ...prev };
          delete next[dayId];
          return next;
        });
      }, 2500);
      return;
    }

    // Match existing hotel case-insensitively or register a new hotel
    const existingMatch = hotels.find(
      (h) => h.name.toLowerCase() === hotelName.toLowerCase()
    );

    let assignedHotelId = existingMatch?.id;

    if (!existingMatch) {
      const newHotelId = `hotel-${Date.now()}`;
      const newHotel: HotelInfo = {
        id: newHotelId,
        name: hotelName,
        city: '',
        country: '',
        address: '',
        starRating: 5,
        imageUrl:
          'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
        galleryUrls: [
          'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
          'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80',
        ],
        description: '',
        roomType: 'Deluxe Room',
        boardBasis: 'Bed & Breakfast',
        amenities: ['Free WiFi', 'Breakfast Included', 'Concierge Service', 'Air Conditioning'],
        checkInTime: '15:00',
        checkOutTime: '11:00',
        contactPhone: '+972 2-555-0100',
        pricePerNight: 450,
        currency: trip.currency || 'USD',
      };
      addHotel(newHotel);
      assignedHotelId = newHotelId;
    }

    // updateDayInItinerary(trip.id, {
    //   ...targetDay,
    //   hotelId: assignedHotelId,
    //   hotelName: hotelName,
    // });
    
    setPendingHotelAssignment({
      hotelId: assignedHotelId || '',
      hotelName: hotelName,
      targetDays: [targetDay],
    });

    setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
    setHotelFeedback((prev) => ({ ...prev, [dayId]: `Saved: ${hotelName || 'Hotel'}` }));
    setTimeout(() => {
      setHotelFeedback((prev) => {
        const next = { ...prev };
        delete next[dayId];
        return next;
      });
    }, 2500);
  };

  // Select existing hotel from catalog
  const handleSelectDayHotelFromCatalog = (dayId: string, selectedHotelId: string) => {
    if (!trip) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (!targetDay) return;

    if (!selectedHotelId) {
      updateDayInItinerary(trip.id, {
        ...targetDay,
        hotelId: undefined,
        hotelName: undefined,
      });
      setHotelInputValues((prev) => ({ ...prev, [dayId]: '' }));
      setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
      return;
    }

    const hotel = hotels.find((h) => h.id === selectedHotelId);
    if (hotel) {
      updateDayInItinerary(trip.id, {
        ...targetDay,
        hotelId: hotel.id,
        hotelName: hotel.name,
      });
      setHotelInputValues((prev) => ({ ...prev, [dayId]: hotel.name }));
      setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
      setHotelFeedback((prev) => ({ ...prev, [dayId]: `Assigned ${hotel.name}` }));
      setTimeout(() => {
        setHotelFeedback((prev) => {
          const next = { ...prev };
          delete next[dayId];
          return next;
        });
      }, 2500);
    }
  };

  const handleClearDayHotel = (dayId: string) => {
    if (!trip) return;
    const targetDay = trip.days.find((d) => d.id === dayId);
    if (!targetDay) return;
    updateDayInItinerary(trip.id, {
      ...targetDay,
      hotelId: undefined,
      hotelName: undefined,
    });
    setHotelInputValues((prev) => ({ ...prev, [dayId]: '' }));
    setEditingHotelDays((prev) => ({ ...prev, [dayId]: false }));
    setHotelFeedback((prev) => ({ ...prev, [dayId]: 'Hotel removed' }));
    setTimeout(() => {
      setHotelFeedback((prev) => {
        const next = { ...prev };
        delete next[dayId];
        return next;
      });
    }, 2500);
  };

  // Select from activity library dropdown in Visual Timeline
  const handleSelectLibraryItemInTimeline = (catalogItemId: string) => {
    setQuickAddSelectedLibraryId(catalogItemId);
    if (!catalogItemId) {
      setQuickAddTitle('');
      setQuickAddLocation('');
      setQuickAddDescription('');
      setQuickAddCategory('');
      setQuickAddCost('');
      return;
    }
    const item = activityCatalog.find((a) => a.id === catalogItemId);
    if (item) {
      setQuickAddTitle(item.name);
      setQuickAddDescription(stripPlaceholderActivityDescription(item.description));
      setQuickAddCategory(item.category || '');
      setQuickAddDuration(Math.max(0.5, Math.round(item.durationHours * 2) / 2));
      if (item.supplierId) {
        setQuickAddSupplierId(item.supplierId);
      }
      if (item.costEstimate !== undefined && item.costEstimate !== null && !isNaN(Number(item.costEstimate))) {
        setQuickAddCost(Number(item.costEstimate));
      } else {
        setQuickAddCost('');
      }
    }
  };

  // Quick add activity trigger
  const handleOpenQuickAdd = (
    dayId: string,
    hour: number,
    defaultMode: 'library' | 'custom' = 'library',
    options?: { isOptional?: boolean; duration?: number }
  ) => {
    setQuickAddDayId(dayId);
    setQuickAddStartHour(hour);
    setQuickAddDuration(
      options?.duration ? Math.max(0.5, Math.round(options.duration * 2) / 2) : 2
    );
    setQuickAddSourceMode(defaultMode);
    setQuickAddSelectedLibraryId('');
    setQuickAddSaveToLibrary(true);
    setQuickAddLibraryKeyword('');
    setQuickAddTitle('');
    setQuickAddLocation('');
    setQuickAddDescription('');
    setQuickAddCategory('');
    setQuickAddSupplierId('');
    setQuickAddBookingStatus('to be booked');
    setQuickAddStaffId('');
    setQuickAddDeadline('');
    setQuickAddBookingTimeframe('Within 48 hours');
    setQuickAddFollowUpDate('');
    setQuickAddAddress('');
    setQuickAddContactPhone('');
    setQuickAddOtherNotes('');
    setQuickAddIncludeInFeedbackSurvey(false);
    setQuickAddIsOptional(Boolean(options?.isOptional));
    setQuickAddOptionalParticipants([]);
    setQuickAddCost('');
  };

  const handleApplyKeywordSnippet = (snippet: SavedDescriptionSnippet) => {
    if (keywordTarget === 'quickAdd') {
      setQuickAddTitle(snippet.title);
      setQuickAddDescription(snippet.description);
      setQuickAddCategory(snippet.category || '');
      setQuickAddDuration(snippet.defaultDurationHours);
      if (snippet.recommendedSupplierId) {
        setQuickAddSupplierId(snippet.recommendedSupplierId);
      }
      if (snippet.costEstimate && snippet.costEstimate > 0) {
        setQuickAddCost(snippet.costEstimate);
      } else {
        setQuickAddCost(0);
      }
    } else if (keywordTarget === 'editing' && editingActivityState) {
      setEditingActivityState({
        ...editingActivityState,
        activity: {
          ...editingActivityState.activity,
          title: snippet.title,
          description: snippet.description,
          category: snippet.category,
          location: snippet.location,
          supplierId: snippet.recommendedSupplierId || editingActivityState.activity.supplierId,
          costEstimate: snippet.costEstimate && snippet.costEstimate > 0 ? snippet.costEstimate : editingActivityState.activity.costEstimate,
        },
      });
    }
  };

    const previouslyAdvisedCost = useMemo(() => {
        const item = activityCatalog.find((a) => a.id === quickAddSelectedLibraryId);
        return item?.costEstimate !== undefined && item?.costEstimate !== null && !isNaN(Number(item.costEstimate))
            ? Number(item.costEstimate)
            : undefined;
    }, [activityCatalog, quickAddSelectedLibraryId]);

    const handleSaveQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAddDayId || !quickAddTitle.trim()) return;

    if (quickAddSupplierId && trip.status !== 'Cancelled') {
      const targetDay = trip.days.find((d) => d.id === quickAddDayId);
      if (targetDay) {
        const blockCheck = checkSupplierBlockedForDates({
          supplierId: quickAddSupplierId,
          startDate: targetDay.date,
          endDate: targetDay.date,
          mode: 'booking',
          suppliers,
          itineraries,
          supplierBookings,
          excludeTripId: trip.id,
        });
        if (blockCheck.isBlocked) {
          return;
        }
      }
    }

    const startH = Math.max(0, Math.min(23.5, quickAddStartHour));
    const endH = Math.min(24, Math.max(startH + 0.5, startH + quickAddDuration));
    const startStr = formatHourLabel(startH);
    const endStr = formatHourLabel(endH);

    const effectiveCost =
      quickAddCost !== '' && quickAddCost !== undefined && !isNaN(Number(quickAddCost))
        ? Number(quickAddCost)
        : (quickAddSourceMode === 'library' && previouslyAdvisedCost !== undefined ? previouslyAdvisedCost : 0);

    const act: ItineraryActivity = {
      id: `act-${Date.now()}`,
      title: quickAddTitle.trim(),
      startTime: startStr,
      endTime: endStr,
      timeSlot: `${startStr} - ${endStr}`,
      location: quickAddLocation.trim(),
      description: quickAddDescription.trim(),
      category: quickAddCategory.trim() || undefined,
      supplierId: quickAddSupplierId || undefined,
      included: !quickAddIsOptional,
      isOptional: quickAddIsOptional ? true : undefined,
      optionalParticipants: quickAddIsOptional
        ? sanitizeOptionalParticipants(quickAddOptionalParticipants)
        : undefined,
      costEstimate: effectiveCost,
      costBasis: quickAddCostBasis,
      currency: trip.currency,
      bookingStatus: (quickAddBookingStatus as any) || 'to be booked',
      assignedBookingStaffId: quickAddStaffId || undefined,
      bookingDeadline: quickAddDeadline || undefined,
      bookingTimeframe: quickAddBookingTimeframe || undefined,
      followUpDate: quickAddFollowUpDate || undefined,
      address: quickAddAddress.trim() || undefined,
      contactPhone: quickAddContactPhone.trim() || undefined,
      otherNotes: quickAddOtherNotes.trim() || undefined,
      includeInFeedbackSurvey: quickAddIncludeInFeedbackSurvey ? true : undefined,
    };

    addActivityToDay(trip.id, quickAddDayId, act);

    // If custom activity and user opted to automatically save to activity library:
    if (quickAddSourceMode === 'custom' && quickAddSaveToLibrary) {
      const cleanKeyword = quickAddLibraryKeyword.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const newCatalogItem: ActivityCatalogItem = {
        id: `act-${Date.now()}`,
        name: act.title,
        description: act.description,
        durationHours: quickAddDuration,
        category: act.category,
        location: act.location,
        costEstimate: (act.costEstimate || 0) > 0 ? act.costEstimate : undefined,
        currency: act.currency,
        supplierId: act.supplierId,
        included: true,
        keyword: cleanKeyword || undefined,
      };
      addActivityCatalogItem(newCatalogItem);
    }

    setQuickAddDayId(null);
    setQuickAddLocation('');
    setQuickAddBookingStatus('to be booked');
    setQuickAddStaffId('');
    setQuickAddDeadline('');
    setQuickAddBookingTimeframe('Within 48 hours');
    setQuickAddFollowUpDate('');
    setQuickAddAddress('');
    setQuickAddContactPhone('');
    setQuickAddOtherNotes('');
    setQuickAddIncludeInFeedbackSurvey(false);
    setQuickAddIsOptional(false);
    setQuickAddOptionalParticipants([]);
  };

  // Quick duration adjust: extend or shrink in 30-minute increments
  const handleAdjustDuration = (dayId: string, act: ItineraryActivity, deltaHours: number) => {
    const start = parseTimeToHourFraction(act.startTime);
    const end = parseTimeToHourFraction(act.endTime);
    let newEnd = Math.round((end + deltaHours) * 2) / 2;

    if (newEnd < start + 0.5) return; // Minimum 30 mins
    if (newEnd > 24) newEnd = 24;

    const newEndStr = formatHourLabel(newEnd);

    updateActivityInDay(trip.id, dayId, {
      ...act,
      endTime: newEndStr,
      timeSlot: `${act.startTime} - ${newEndStr}`,
    });
  };

  // Interactive mouse drag-down resizing (snaps to 30-minute increments with live height preview)
  const handleStartVerticalResize = (
    e: React.MouseEvent,
    act: ItineraryActivity,
    dayId: string
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const startY = e.clientY;
    const initialEnd = parseTimeToHourFraction(act.endTime);
    const startHour = parseTimeToHourFraction(act.startTime);
    let latestEndH = Math.max(startHour + 0.5, initialEnd);

    setVerticalResizePreview({ dayId, actId: act.id, previewEndH: latestEndH });

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      // Each half-hour slot is VERTICAL_SLOT_HEIGHT_PX tall
      const deltaSlots = Math.round(deltaY / VERTICAL_SLOT_HEIGHT_PX);
      const newEnd = Math.min(
        24,
        Math.max(startHour + 0.5, Math.round((initialEnd + deltaSlots * 0.5) * 2) / 2)
      );
      latestEndH = newEnd;
      setVerticalResizePreview({ dayId, actId: act.id, previewEndH: newEnd });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setVerticalResizePreview(null);

      const newEndStr = formatHourLabel(latestEndH);
      if (newEndStr !== act.endTime) {
        updateActivityInDay(trip.id, dayId, {
          ...act,
          endTime: newEndStr,
          timeSlot: `${act.startTime} - ${newEndStr}`,
        });
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const quickAddTargetDay = trip.days.find((d) => d.id === quickAddDayId);
  const quickAddClash = checkLoneProviderClash(quickAddSupplierId, quickAddTargetDay?.date);

  const editingTargetDay = trip.days.find((d) => d.id === editingActivityState?.dayId);
  const editClash = checkLoneProviderClash(
    editingActivityState?.activity.supplierId,
    editingTargetDay?.date
  );

  return (
    <div className="space-y-6">
      {timelineBlockAlert && (
        <div className="p-3.5 bg-rose-50 border-2 border-rose-300 text-rose-950 rounded-2xl text-xs font-bold flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{timelineBlockAlert}</span>
          </div>
          <button
            type="button"
            onClick={() => setTimelineBlockAlert(null)}
            className="text-rose-700 hover:text-rose-950 font-black px-2"
          >
            &times;
          </button>
        </div>
      )}
      {/* Visual Planner Bar & Lone Provider Search Trigger */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500 text-slate-950">
              Visual Half-Hour Itinerary Designer
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Click any 30-min slot to add &bull; Drag bottom edge to resize in 30m steps &bull; Drag day-to-day to reschedule
            </span>
          </div>
          <h3 className="text-lg font-extrabold text-slate-900 mt-1">
            Visual Day-by-Day Schedule Builder ({trip.startDate} - {trip.endDate})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Direct Lone Provider Clash Search Button */}
          <button
            onClick={() =>
              setAuditSupplierState({
                supplierId: suppliers.find((s) => s.isLoneProvider)?.id || '',
                date: trip.startDate,
              })
            }
            className="px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
            title="Search existing bookings for lone providers to ensure zero clash before booking"
          >
            <Search className="w-3.5 h-3.5 text-amber-600" />
            <span>Search Lone Provider Availability (No Clash)</span>
          </button>

          {/* Keyword Description Generator Tool */}
          <button
            onClick={() => {
              setKeywordTarget('quickAdd');
              setIsKeywordModalOpen(true);
            }}
            className="px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5"
            title="Search and insert saved luxury descriptions by keyword"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Keyword Description Generator</span>
          </button>

          {/* Orientation Switcher */}
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setViewOrientation('vertical')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                viewOrientation === 'vertical'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GripVertical className="w-3.5 h-3.5" />
              <span>Vertical Half-Hour Grid (30m)</span>
            </button>
            <button
              onClick={() => setViewOrientation('horizontal')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                viewOrientation === 'horizontal'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GripHorizontal className="w-3.5 h-3.5" />
              <span>Horizontal Track</span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Helper Banner */}
      <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-200/80 rounded-2xl p-4 flex items-center justify-between text-xs text-slate-700">
        <div className="flex items-center space-x-3">
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Interactive Schedule Features:</strong> Click any 30-minute time slot (e.g. 09:30) to add an activity. Each box spans down to its exact end time—grab the bottom edge and <strong>drag down</strong> to resize in 30-minute increments, or drag cards across slots and days to reschedule.
          </span>
        </div>
      </div>

      {/* Hotel Prompt Alert Banner */}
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
                  {daysMissingHotel.length} of {trip.days.length} Days Need Hotel
                </span>
              </div>
              <p className="text-xs text-amber-900/80 font-medium mt-0.5">
                Please enter the hotel for every day of the tour below. Each night card features a direct input prompt.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const firstMissing = daysMissingHotel[0];
                if (firstMissing) {
                  setEditingHotelDays((prev) => ({ ...prev, [firstMissing.id]: true }));
                  const el = document.getElementById(`timeline-day-card-${firstMissing.id}`);
                  if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }
              }}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>Jump to Night {daysMissingHotel[0]?.dayNumber}</span>
            </button>
          </div>
        </div>
      )}

      {/* Days Listed One Below Another */}
      <div className="space-y-6">
        {trip.days.map((day, idx) => {
          const dayHotel = hotels.find((h) => h.id === day.hotelId);
          const currentHotelName = day.hotelName || dayHotel?.name || '';
          const isEditingHotel = Boolean(editingHotelDays[day.id]);
          const currentHotelInputValue =
            hotelInputValues[day.id] !== undefined ? hotelInputValues[day.id] : currentHotelName;
          const dayConflicts = conflicts.filter(
            (c) => (c.tripId1 === trip.id || c.tripId2 === trip.id) && c.date === day.date
          );
          const showOverlay = day.showBannerOverlay !== false;
          const bannerTag = formatBannerDayTag(day.dayNumber, day.bannerLabel);
          const bannerDate = formatBannerDayDate(day.date);

          return (
            <div key={day.id} className="space-y-3">
              {/* Between-Days Small Live-Link Banner Slot / Preview */}
              {onEditDayBanner &&
                (day.bannerImage ? (
                  <div
                    onClick={() => onEditDayBanner(day)}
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
                            <div className="text-base sm:text-lg font-bold font-serif-display text-white mt-1">
                              {day.title}
                            </div>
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
                      onClick={() => onEditDayBanner(day)}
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
                ))}

            <div
              id={`timeline-day-card-${day.id}`}
              className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4 transition-all"
            >

              {/* Day Header Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center text-sm shadow-xs">
                    {day.dayNumber}
                  </span>
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono font-bold text-slate-400">{day.date}</span>
                      {dayConflicts.length > 0 && (
                        <span className="px-2 py-0.2 rounded-full text-[10px] font-extrabold uppercase bg-red-100 text-red-700 border border-red-200 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-red-600" />
                          {dayConflicts.length} Conflict on this Day
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-slate-900">
                      Day {day.dayNumber}
                      {day.title?.trim() && !/^day\s*0*\d+$/i.test(day.title.trim())
                        ? `: ${day.title.trim()}`
                        : ''}{' '}
                      &bull; {new Date(day.date).toLocaleDateString('en-US', { weekday: 'long' })}
                    </h4>
                  </div>
                </div>

                {/* Hotel badge & fast add activity */}
                <div className="flex flex-wrap items-center gap-2">
                  {onEditDayBanner && (
                    <button
                      type="button"
                      onClick={() => onEditDayBanner(day)}
                      className={`px-3 py-1.5 border rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        day.bannerImage
                          ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950'
                          : 'bg-slate-50 hover:bg-amber-50 border-slate-200 hover:border-amber-300 text-slate-700'
                      }`}
                      title="Add or change the photo banner shown above this day on live links"
                    >
                      <Camera className="w-3.5 h-3.5 text-amber-600" />
                      <span>{day.bannerImage ? 'Day Banner' : '+ Day Banner'}</span>
                    </button>
                  )}
                  {currentHotelName ? (
                    <button
                      onClick={() => {
                        if (dayHotel) {
                          onOpenHotelModal(dayHotel);
                        } else {
                          setEditingHotelDays((prev) => ({ ...prev, [day.id]: true }));
                          setHotelInputValues((prev) => ({ ...prev, [day.id]: currentHotelName }));
                        }
                      }}
                      className="px-3 py-1.5 bg-slate-50 hover:bg-amber-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Hotel for this night - Click to view or change"
                    >
                      <Building className="w-3.5 h-3.5 text-amber-600" />
                      <span className="truncate max-w-[160px] font-bold">{currentHotelName}</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setEditingHotelDays((prev) => ({ ...prev, [day.id]: true }));
                        setHotelInputValues((prev) => ({ ...prev, [day.id]: '' }));
                      }}
                      className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl text-xs font-bold text-amber-800 flex items-center gap-1 transition-colors cursor-pointer"
                      title="Prompt: Enter hotel name for this night"
                    >
                      <Building className="w-3.5 h-3.5 text-amber-600" />
                      <span>+ Enter Hotel Name</span>
                    </button>
                  )}
                  {/* OPEN DAY TO LARGE TABLE WORKSPACE BUTTON */}
                  <button
                    onClick={() => setLargeTableDayId(day.id)}
                    className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors shadow-2xs"
                    title="Open this day in expansive large table workspace with outward box stretching"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-amber-600" />
                    <span>Large Table View</span>
                  </button>

                  {/* CHOOSE FROM SAVED ACTIVITIES BUTTON */}
                  <button
                    onClick={() => handleOpenQuickAdd(day.id, 9, 'library')}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border-2 border-amber-300 text-amber-950 font-extrabold text-xs rounded-xl shadow-2xs flex items-center gap-1.5 transition-colors"
                    title="Choose from list of saved activities"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                    <span>From Saved Activities ({activityCatalog.length})</span>
                  </button>

                  {onSaveDayAsTemplate && (
                    <button
                      type="button"
                      onClick={() => onSaveDayAsTemplate(day)}
                      className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 font-bold text-xs rounded-xl shadow-2xs flex items-center gap-1 transition-colors cursor-pointer"
                      title="Save this day as a reusable Template Day for AI Itinerary Designer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5 text-purple-600" />
                      <span>Save Template</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleOpenQuickAdd(day.id, 9, 'custom')}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Add Activity</span>
                  </button>
                </div>
              </div>

              {/* INTERNAL OPTIONAL ACTIVITY PARTICIPANT NOTE (Hidden on Client Live Link) */}
              <DayOptionalParticipantsNote
                day={day}
                onEditActivity={(act) =>
                  setEditingActivityState({
                    dayId: day.id,
                    activity: {
                      ...act,
                      costToClient: act.costToClient ?? undefined,
                      ourCost: resolveSavedActivityCost(
                        act,
                        trip,
                        expenses,
                        convertCurrency
                      ),
                    },
                  })
                }
              />

              {/* VIEW 1: VERTICAL HALF-HOUR TIMELINE (PROPORTIONAL SPANNING BOXES, ZERO OVERLAP) */}
              {viewOrientation === 'vertical' ? (
                <div className="space-y-1 pt-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 pb-2 flex flex-wrap items-center justify-between gap-2">
                    <span>Half-Hour Schedule Timeline (00:00 &ndash; 23:30)</span>
                    <span className="text-slate-400 font-normal">
                      Click any 30-min slot to add &bull; Drag bottom edge to extend/shrink in 30-min steps
                    </span>
                  </div>

                  {(() => {
                    const totalTrackHeightPx = HALF_HOUR_SLOTS.length * VERTICAL_SLOT_HEIGHT_PX;

                    type RawAct = {
                      act: ItineraryActivity;
                      startH: number;
                      endH: number;
                      isResizing: boolean;
                    };

                    const normalizedActs: RawAct[] = day.activities
                      .map((act) => {
                        const isResizing =
                          verticalResizePreview?.dayId === day.id &&
                          verticalResizePreview?.actId === act.id;
                        const rawStart = parseTimeToHourFraction(act.startTime);
                        const rawEnd = isResizing
                          ? verticalResizePreview.previewEndH
                          : parseTimeToHourFraction(act.endTime);
                        const startH = Math.max(0, Math.min(23.5, rawStart));
                        const endH = Math.max(startH + 0.5, Math.min(24, rawEnd));
                        return { act, startH, endH, isResizing };
                      })
                      .sort((a, b) => {
                        if (a.startH !== b.startH) return a.startH - b.startH;
                        return (b.endH - b.startH) - (a.endH - a.startH);
                      });

                    // Partition into overlapping clusters so back-to-back activities stay full-width
                    // and genuinely overlapping activities sit side-by-side with zero overlap.
                    const clusters: RawAct[][] = [];
                    let currentCluster: RawAct[] = [];
                    let clusterMaxEnd = -1;

                    for (const item of normalizedActs) {
                      if (currentCluster.length === 0 || item.startH < clusterMaxEnd - 0.001) {
                        currentCluster.push(item);
                        clusterMaxEnd = Math.max(clusterMaxEnd, item.endH);
                      } else {
                        clusters.push(currentCluster);
                        currentCluster = [item];
                        clusterMaxEnd = item.endH;
                      }
                    }
                    if (currentCluster.length > 0) {
                      clusters.push(currentCluster);
                    }

                    const laidOutVerticalActs: Array<
                      RawAct & {
                        col: number;
                        totalCols: number;
                        topPx: number;
                        heightPx: number;
                        durationH: number;
                      }
                    > = [];

                    for (const cluster of clusters) {
                      const colEnds: number[] = [];
                      const placed: Array<RawAct & { col: number }> = [];

                      for (const item of cluster) {
                        let col = colEnds.findIndex((colEnd) => colEnd <= item.startH + 0.001);
                        if (col === -1) {
                          col = colEnds.length;
                          colEnds.push(item.endH);
                        } else {
                          colEnds[col] = item.endH;
                        }
                        placed.push({ ...item, col });
                      }

                      const totalCols = Math.max(1, colEnds.length);
                      for (const p of placed) {
                        const topPx = p.startH * 2 * VERTICAL_SLOT_HEIGHT_PX + 2;
                        const heightPx = Math.max(
                          VERTICAL_SLOT_HEIGHT_PX - 4,
                          (p.endH - p.startH) * 2 * VERTICAL_SLOT_HEIGHT_PX - 4
                        );
                        laidOutVerticalActs.push({
                          ...p,
                          totalCols,
                          topPx,
                          heightPx,
                          durationH: p.endH - p.startH,
                        });
                      }
                    }

                    return (
                      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex">
                        {/* Left 30-Minute Time Rail */}
                        <div className="w-[74px] sm:w-[82px] shrink-0 bg-slate-50/90 border-r border-slate-200 select-none">
                          {HALF_HOUR_SLOTS.map((slot, idx) => {
                            const isFullHour = slot % 1 === 0;
                            const isHovered =
                              hoveredDropTarget?.dayId === day.id &&
                              hoveredDropTarget?.hour === slot;

                            return (
                              <div
                                key={slot}
                                style={{ height: `${VERTICAL_SLOT_HEIGHT_PX}px` }}
                                className={`px-2 flex items-start justify-between pt-1.5 group transition-colors ${
                                  idx === 0
                                    ? ''
                                    : isFullHour
                                    ? 'border-t border-slate-200'
                                    : 'border-t border-dashed border-slate-200/75'
                                } ${isHovered ? 'bg-amber-100/90' : ''}`}
                              >
                                <span
                                  className={`font-mono leading-none ${
                                    isFullHour
                                      ? 'text-xs font-extrabold text-slate-800'
                                      : 'text-[11px] font-bold text-slate-500'
                                  }`}
                                >
                                  {formatHourLabel(slot)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleOpenQuickAdd(day.id, slot)}
                                  className="p-0.5 rounded text-slate-400 opacity-60 group-hover:opacity-100 hover:text-amber-700 hover:bg-amber-100 transition-all cursor-pointer"
                                  title={`Add activity at ${formatHourLabel(slot)} (supports simultaneous optional activities)`}
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {/* Right Interactive Schedule Track */}
                        <div
                          className="flex-1 relative min-w-0"
                          style={{ height: `${totalTrackHeightPx}px` }}
                        >
                          {/* Background 48 Half-Hour Clickable & Droppable Grid Rows */}
                          {HALF_HOUR_SLOTS.map((slot, idx) => {
                            const isFullHour = slot % 1 === 0;
                            const isHovered =
                              hoveredDropTarget?.dayId === day.id &&
                              hoveredDropTarget?.hour === slot;

                            return (
                              <div
                                key={slot}
                                onDragOver={(e) => handleDragOver(e, day.id, slot)}
                                onDrop={() => handleDrop(day.id, slot)}
                                onClick={() => handleOpenQuickAdd(day.id, slot)}
                                style={{ height: `${VERTICAL_SLOT_HEIGHT_PX}px` }}
                                className={`w-full px-3 flex items-center justify-between transition-colors cursor-pointer group ${
                                  idx === 0
                                    ? ''
                                    : isFullHour
                                    ? 'border-t border-slate-200'
                                    : 'border-t border-dashed border-slate-200/75'
                                } ${
                                  isHovered
                                    ? 'bg-amber-100/90 ring-2 ring-inset ring-amber-400 z-10 relative'
                                    : isFullHour
                                    ? 'bg-white hover:bg-amber-50/40'
                                    : 'bg-slate-50/35 hover:bg-amber-50/40'
                                }`}
                                title={`Click to schedule activity at ${formatHourLabel(slot)}`}
                              >
                                <span
                                  className={`text-[11px] flex items-center gap-1 font-medium transition-opacity ${
                                    isHovered
                                      ? 'text-amber-900 font-bold opacity-100'
                                      : 'text-slate-400 opacity-0 group-hover:opacity-100'
                                  }`}
                                >
                                  <Plus className="w-3 h-3 text-amber-600" />
                                  <span>
                                    {isHovered
                                      ? `Drop to move to ${formatHourLabel(slot)}`
                                      : `Schedule at ${formatHourLabel(slot)}`}
                                  </span>
                                </span>
                                <span className="text-[10px] text-amber-600 font-semibold uppercase opacity-0 group-hover:opacity-100 transition-opacity">
                                  + Add
                                </span>
                              </div>
                            );
                          })}

                          {/* Positioned Activity Cards Spanning Strictly from Start Time to End Time */}
                          {laidOutVerticalActs.map(
                            ({ act, startH, endH, durationH, col, totalCols, topPx, heightPx, isResizing }) => {
                              const formattedDuration = formatDurationShort(durationH);
                              const displayEndStr = isResizing ? formatHourLabel(endH) : act.endTime;
                              const supplier = suppliers.find((s) => s.id === act.supplierId);
                              const isLone = supplier?.isLoneProvider;

                              const hasClash = dayConflicts.some(
                                (c) =>
                                  c.type === 'SCHEDULE_OVERLAP' ||
                                  (c.supplierId && c.supplierId === act.supplierId)
                              );

                              const norm = (act.bookingStatus || 'to be booked').toLowerCase();
                              const isConfirmed = norm === 'confirmed' || norm === 'booked';
                              const isRequested =
                                norm === 'booking requested' || norm === 'requested';
                              const isToBeBooked = !isConfirmed && !isRequested;

                              const cardColorClass = isConfirmed
                                ? 'bg-emerald-50/95 border-emerald-400 ring-1 ring-emerald-400 text-emerald-950 shadow-sm'
                                : isRequested
                                ? 'bg-blue-50/95 border-blue-400 ring-1 ring-blue-400 text-blue-950 shadow-sm'
                                : 'bg-yellow-50/95 border-yellow-400 ring-1 ring-yellow-400 text-yellow-950 shadow-sm';

                              const assignedStaff = staff.find(
                                (s) => s.id === act.assignedBookingStaffId
                              );

                              const isCompact30m = heightPx < 78;
                              const isMedium1h = heightPx >= 78 && heightPx < 130;
                              const isVeryTall = heightPx >= 210;

                              return (
                                <div
                                  key={act.id}
                                  draggable={!verticalResizePreview}
                                  onDragStart={(e) => handleDragStart(e, act, day.id)}
                                  onDragEnd={() => {
                                    setDraggedActivityInfo(null);
                                    setHoveredDropTarget(null);
                                  }}
                                  onClick={() =>
                                    setEditingActivityState({
                                      dayId: day.id,
                                      activity: {
                                        ...act,
                                        costToClient: act.costToClient ?? undefined,
                                        ourCost: resolveSavedActivityCost(
                                          act,
                                          trip,
                                          expenses,
                                          convertCurrency
                                        ),
                                      },
                                    })
                                  }
                                  style={{
                                    top: `${topPx}px`,
                                    height: `${heightPx}px`,
                                    left: `calc(${(col / totalCols) * 100}% + 4px)`,
                                    width: `calc(${(1 / totalCols) * 100}% - 8px)`,
                                  }}
                                  className={`absolute rounded-xl border cursor-pointer active:cursor-grabbing flex flex-col justify-between select-none overflow-hidden group transition-shadow ${
                                    draggedActivityInfo && draggedActivityInfo.activity.id !== act.id
                                      ? 'pointer-events-none opacity-85'
                                      : ''
                                  } ${
                                    isResizing
                                      ? 'ring-4 ring-amber-400 border-amber-500 bg-amber-50/95 shadow-xl z-30'
                                      : hasClash
                                      ? 'bg-rose-50/95 border-rose-300 ring-2 ring-rose-400 z-20 hover:shadow-md'
                                      : `${cardColorClass} z-20 hover:shadow-md`
                                  } ${act.isOptional ? 'border-l-4 border-l-violet-500' : ''} ${isCompact30m ? 'px-2.5 py-1' : isMedium1h ? 'px-3 py-1.5' : 'px-3.5 py-2.5'}`}
                                >
                                  {isCompact30m ? (
                                    /* ULTRA-COMPACT 30-MIN LAYOUT (FITS STRICTLY IN 48px) */
                                    <div className="flex items-center justify-between gap-2 min-w-0 h-full pb-1">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/95 border border-slate-200 shrink-0">
                                          {act.startTime}&ndash;{displayEndStr}
                                        </span>
                                        <span
                                          className={`w-2 h-2 rounded-full shrink-0 ${
                                            isConfirmed
                                              ? 'bg-emerald-600'
                                              : isRequested
                                              ? 'bg-blue-600'
                                              : 'bg-yellow-500'
                                          }`}
                                          title={
                                            isConfirmed
                                              ? 'Confirmed'
                                              : isRequested
                                              ? 'Booking Requested'
                                              : 'To Be Booked'
                                          }
                                        />
                                        {act.isOptional && (
                                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-violet-600 text-white shrink-0">
                                            Opt{act.optionalParticipants?.length ? ` (${act.optionalParticipants.length})` : ''}
                                          </span>
                                        )}
                                        <span className="text-xs font-bold text-slate-950 truncate">
                                          {act.title}
                                        </span>
                                        {supplier && totalCols === 1 && (
                                          <span className="hidden md:inline text-[11px] text-slate-600 truncate">
                                            &bull; {supplier.name}
                                          </span>
                                        )}
                                      </div>

                                      <div
                                        className="flex items-center gap-1 shrink-0"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => handleAdjustDuration(day.id, act, 0.5)}
                                          className="px-1.5 py-0.5 bg-amber-200 hover:bg-amber-300 text-amber-950 text-[10px] font-bold rounded cursor-pointer"
                                          title="Extend +30 minutes"
                                        >
                                          +30m
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingActivityState({
                                              dayId: day.id,
                                              activity: {
                                                ...act,
                                                costToClient: act.costToClient ?? undefined,
                                                ourCost: resolveSavedActivityCost(
                                                  act,
                                                  trip,
                                                  expenses,
                                                  convertCurrency
                                                ),
                                              },
                                            })
                                          }
                                          className="p-1 text-slate-500 hover:text-slate-900 bg-white/90 hover:bg-white rounded border border-slate-200 cursor-pointer"
                                          title="Edit activity"
                                        >
                                          <Edit2 className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            deleteActivityFromDay(trip.id, day.id, act.id)
                                          }
                                          className="p-1 text-slate-500 hover:text-rose-600 bg-white/90 hover:bg-white rounded border border-slate-200 cursor-pointer"
                                          title="Delete activity"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    /* 1-HOUR & MULTI-HOUR PROPORTIONAL LAYOUT */
                                    <>
                                      <div className="min-h-0 overflow-hidden">
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md flex items-center gap-1 bg-white/95 border border-slate-200 shrink-0">
                                              <Clock className="w-3 h-3 text-slate-600" />
                                              {act.startTime} &ndash; {displayEndStr} ({formattedDuration})
                                            </span>

                                            {isConfirmed && (
                                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-2xs shrink-0">
                                                🟢 Confirmed
                                              </span>
                                            )}
                                            {isRequested && (
                                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-600 text-white shadow-2xs shrink-0">
                                                🔵 Requested
                                              </span>
                                            )}
                                            {isToBeBooked && (
                                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-yellow-400 text-slate-950 shadow-2xs shrink-0">
                                                🟡 To Book
                                              </span>
                                            )}

                                            {!isMedium1h && act.category && (
                                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/85 border border-slate-200 text-slate-700 shrink-0">
                                                {act.category}
                                              </span>
                                            )}
                                            {isLone && (
                                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-purple-100 text-purple-900 border border-purple-300 flex items-center gap-0.5 shrink-0">
                                                <Star className="w-2.5 h-2.5 fill-purple-700" />
                                                LONE
                                              </span>
                                            )}
                                            {act.isOptional && (
                                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-violet-600 text-white shadow-2xs inline-flex items-center gap-1 shrink-0">
                                                <span>Optional</span>
                                                {act.optionalParticipants && act.optionalParticipants.length > 0 && (
                                                  <span className="inline-flex items-center gap-0.5 bg-white/20 px-1 rounded-full">
                                                    <Users className="w-2.5 h-2.5" />
                                                    {act.optionalParticipants.length}
                                                  </span>
                                                )}
                                              </span>
                                            )}
                                          </div>

                                          <div
                                            className="flex items-center space-x-1 shrink-0"
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            {act.isOptional && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleOpenQuickAdd(day.id, startH, 'custom', {
                                                    isOptional: true,
                                                    duration: durationH,
                                                  })
                                                }
                                                className="px-1.5 py-0.5 text-[10px] font-bold text-violet-900 bg-violet-100 hover:bg-violet-200 rounded-md border border-violet-300 transition-colors shadow-2xs cursor-pointer flex items-center gap-0.5"
                                                title={`Schedule another simultaneous optional activity at ${act.startTime}`}
                                              >
                                                <Plus className="w-2.5 h-2.5" />
                                                <span className="hidden xl:inline">Parallel</span>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setEditingActivityState({
                                                  dayId: day.id,
                                                  activity: {
                                                    ...act,
                                                    costToClient: act.costToClient ?? undefined,
                                                    ourCost: resolveSavedActivityCost(
                                                      act,
                                                      trip,
                                                      expenses,
                                                      convertCurrency
                                                    ),
                                                  },
                                                })
                                              }
                                              className="p-1 text-slate-500 hover:text-slate-900 bg-white/90 hover:bg-white rounded-md border border-slate-200 transition-colors shadow-2xs cursor-pointer"
                                              title="Click to edit activity details and booking status"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                deleteActivityFromDay(trip.id, day.id, act.id)
                                              }
                                              className="p-1 text-slate-500 hover:text-rose-600 bg-white/90 hover:bg-white rounded-md border border-slate-200 transition-colors shadow-2xs cursor-pointer"
                                              title="Delete activity"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        </div>

                                        <div className="text-sm font-bold text-slate-950 truncate leading-snug">
                                          {act.title}
                                        </div>
                                        {(act.location?.trim() || supplier) && (
                                          <div className="text-xs text-slate-700 truncate">
                                            {act.location?.trim()}
                                            {act.location?.trim() && supplier ? ' • ' : ''}
                                            {supplier && (
                                              <span>
                                                Supplier: <strong>{supplier.name}</strong>
                                              </span>
                                            )}
                                          </div>
                                        )}

                                        {/* Staff Assignment & Deadline preview on 1.5h+ cards */}
                                        {!isMedium1h &&
                                          (assignedStaff ||
                                            act.bookingDeadline ||
                                            act.followUpDate) && (
                                            <div className="mt-1.5 text-[11px] font-medium flex flex-wrap items-center gap-2">
                                              {assignedStaff && (
                                                <span className="bg-white/85 border border-slate-200 px-1.5 py-0.5 rounded-md text-slate-800">
                                                  Staff:{' '}
                                                  <strong>{assignedStaff.name.split(' ')[0]}</strong>
                                                </span>
                                              )}
                                              {isToBeBooked &&
                                                (act.bookingDeadline || act.bookingTimeframe) && (
                                                  <span className="text-yellow-900 font-bold">
                                                    Deadline:{' '}
                                                    {act.bookingDeadline || act.bookingTimeframe}
                                                  </span>
                                                )}
                                              {isRequested && act.followUpDate && (
                                                <span className="text-blue-900 font-bold">
                                                  Follow-up: {act.followUpDate}
                                                </span>
                                              )}
                                            </div>
                                          )}

                                        {/* Optional Participants Preview on 1.5h+ cards */}
                                        {!isMedium1h &&
                                          act.isOptional &&
                                          act.optionalParticipants &&
                                          act.optionalParticipants.length > 0 && (
                                            <div className="mt-1 px-2 py-0.5 rounded-md bg-violet-100/90 border border-violet-200 text-[10px] text-violet-950 font-semibold truncate flex items-center gap-1">
                                              <Users className="w-3 h-3 text-violet-700 shrink-0" />
                                              <span className="truncate">
                                                Selected: {act.optionalParticipants.join(', ')}
                                              </span>
                                            </div>
                                          )}

                                        {/* Description preview on tall 2h+ cards */}
                                        {isVeryTall && act.description && (
                                          <p className="mt-2 text-xs text-slate-600 line-clamp-3 leading-relaxed">
                                            {act.description}
                                          </p>
                                        )}
                                      </div>

                                      {/* BOTTOM RESIZE BAR ANCHORED TO EXACT END TIME */}
                                      <div
                                        className={`pt-1 border-t border-slate-300/60 flex items-center justify-between gap-2 shrink-0 ${
                                          isMedium1h ? 'pb-0.5' : 'pb-1'
                                        }`}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <span className="text-[10px] text-slate-500 font-semibold truncate">
                                          Ends {displayEndStr} &bull; {formattedDuration}
                                        </span>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => handleAdjustDuration(day.id, act, -0.5)}
                                            disabled={durationH <= 0.5}
                                            className="px-1.5 py-0.5 bg-white/90 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-[10px] font-bold rounded border border-slate-200 cursor-pointer"
                                            title="Shrink 30 minutes"
                                          >
                                            -30m
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAdjustDuration(day.id, act, 0.5)}
                                            disabled={endH >= 24}
                                            className="px-1.5 py-0.5 bg-amber-200 hover:bg-amber-300 disabled:opacity-40 text-amber-950 text-[10px] font-bold rounded cursor-pointer"
                                            title="Extend +30 minutes"
                                          >
                                            +30m
                                          </button>
                                          {!isMedium1h && (
                                            <div
                                              onMouseDown={(e) =>
                                                handleStartVerticalResize(e, act, day.id)
                                              }
                                              className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold rounded cursor-ns-resize flex items-center gap-1 shadow-xs"
                                              title="Drag down or up to resize in 30-minute increments"
                                            >
                                              <GripVertical className="w-3 h-3 text-amber-400" />
                                              <span className="hidden sm:inline">Drag to Resize</span>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </>
                                  )}

                                  {/* Full-width bottom edge drag-resize strip on every card */}
                                  <div
                                    onMouseDown={(e) => handleStartVerticalResize(e, act, day.id)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute left-0 right-0 bottom-0 h-2 cursor-ns-resize hover:bg-amber-400/50 transition-colors flex items-center justify-center"
                                    title="Drag bottom edge up or down to resize in 30-minute increments"
                                  >
                                    <div className="w-10 h-1 rounded-full bg-slate-400/50 group-hover:bg-amber-600/80 transition-colors" />
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* VIEW 2: HORIZONTAL HALF-HOUR TIME TRACK (00:00 – 23:30) */
                <div className="space-y-2">
                  <div className="overflow-x-auto pb-2 scrollbar-thin">
                    {(() => {
                      const totalHorizWidthPx = HALF_HOUR_SLOTS.length * HORIZONTAL_SLOT_WIDTH_PX;
                      const sortedHorizontalActs = [...day.activities].sort(
                        (a, b) =>
                          parseTimeToHourFraction(a.startTime) -
                          parseTimeToHourFraction(b.startTime)
                      );
                      const laneEndPx: number[] = [];
                      const laidOutActs = sortedHorizontalActs.map((act) => {
                        const startH = parseTimeToHourFraction(act.startTime);
                        const endH = parseTimeToHourFraction(act.endTime);
                        const clampedStart = Math.max(0, Math.min(23.5, startH));
                        const clampedEnd = Math.max(clampedStart + 0.5, Math.min(24, endH));
                        const durationHours = clampedEnd - clampedStart;
                        const leftPx = clampedStart * 2 * HORIZONTAL_SLOT_WIDTH_PX + 3;
                        const widthPx = Math.max(
                          durationHours * 2 * HORIZONTAL_SLOT_WIDTH_PX - 6,
                          HORIZONTAL_SLOT_WIDTH_PX - 6
                        );
                        const rightPx = leftPx + widthPx;

                        let lane = laneEndPx.findIndex((laneEnd) => leftPx >= laneEnd + 4);
                        if (lane === -1) {
                          lane = laneEndPx.length;
                          laneEndPx.push(rightPx);
                        } else {
                          laneEndPx[lane] = rightPx;
                        }
                        return { act, durationHours, leftPx, widthPx, lane };
                      });
                      const totalLanes = Math.max(1, laneEndPx.length);
                      const trackHeightPx = 112 + (totalLanes - 1) * 102;

                      return (
                        <div style={{ width: `${totalHorizWidthPx}px` }}>
                          {/* Half-Hour Labels Header */}
                          <div
                            className="grid text-[11px] font-mono text-center pb-1 border-b border-slate-200"
                            style={{
                              gridTemplateColumns: `repeat(${HALF_HOUR_SLOTS.length}, ${HORIZONTAL_SLOT_WIDTH_PX}px)`,
                            }}
                          >
                            {HALF_HOUR_SLOTS.map((slot) => {
                              const isFullHour = slot % 1 === 0;
                              return (
                                <div
                                  key={slot}
                                  className={`py-1 border-l ${
                                    isFullHour
                                      ? 'border-slate-200 font-extrabold text-slate-800'
                                      : 'border-dashed border-slate-200/70 font-semibold text-slate-500'
                                  }`}
                                >
                                  {formatHourLabel(slot)}
                                </div>
                              );
                            })}
                          </div>

                          {/* Interactive Half-Hour Slots Row (Clickable Drop Targets) */}
                          <div
                            className="grid pt-2 relative"
                            style={{
                              gridTemplateColumns: `repeat(${HALF_HOUR_SLOTS.length}, ${HORIZONTAL_SLOT_WIDTH_PX}px)`,
                              minHeight: `${trackHeightPx}px`,
                            }}
                          >
                            {HALF_HOUR_SLOTS.map((slot) => {
                              const isFullHour = slot % 1 === 0;
                              const isHovered =
                                hoveredDropTarget?.dayId === day.id &&
                                hoveredDropTarget?.hour === slot;

                              return (
                                <div
                                  key={slot}
                                  onDragOver={(e) => handleDragOver(e, day.id, slot)}
                                  onDrop={() => handleDrop(day.id, slot)}
                                  onClick={() => handleOpenQuickAdd(day.id, slot)}
                                  style={{ minHeight: `${trackHeightPx - 14}px` }}
                                  className={`border-l transition-all cursor-pointer flex flex-col items-center justify-end pb-2 p-1 group relative ${
                                    isHovered
                                      ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-400'
                                      : isFullHour
                                      ? 'border-slate-200 bg-white hover:bg-amber-50/40'
                                      : 'border-dashed border-slate-200/70 bg-slate-50/40 hover:bg-amber-50/40'
                                  }`}
                                  title={`Click to add activity at ${formatHourLabel(slot)}`}
                                >
                                  <Plus className="w-3 h-3 text-slate-300 group-hover:text-amber-600 transition-transform group-hover:scale-125" />
                                  <span className="text-[9px] font-mono text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {formatHourLabel(slot)}
                                  </span>
                                </div>
                              );
                            })}

                            {/* Positioned Activity Cards Overlay (Proportional width from startTime to endTime) */}
                            {laidOutActs.map(({ act, durationHours, leftPx, widthPx, lane }) => {
                              const supplier = suppliers.find((s) => s.id === act.supplierId);
                              const isLone = supplier?.isLoneProvider;

                              const hasClash = dayConflicts.some(
                                (c) =>
                                  c.type === 'SCHEDULE_OVERLAP' ||
                                  (c.supplierId && c.supplierId === act.supplierId)
                              );

                              const normH = (act.bookingStatus || 'to be booked').toLowerCase();
                              const isConfirmedH = normH === 'confirmed' || normH === 'booked';
                              const isRequestedH =
                                normH === 'booking requested' || normH === 'requested';
                              const isToBeBookedH = !isConfirmedH && !isRequestedH;

                              const cardColorClassH = isConfirmedH
                                ? 'bg-emerald-50/95 border-emerald-400 ring-1 ring-emerald-400 text-emerald-950 shadow-sm'
                                : isRequestedH
                                ? 'bg-blue-50/95 border-blue-400 ring-1 ring-blue-400 text-blue-950 shadow-sm'
                                : 'bg-yellow-50/95 border-yellow-400 ring-1 ring-yellow-400 text-yellow-950 shadow-sm';

                              return (
                                <div
                                  key={act.id}
                                  draggable={true}
                                  onDragStart={(e) => handleDragStart(e, act, day.id)}
                                  onClick={() =>
                                    setEditingActivityState({
                                      dayId: day.id,
                                      activity: {
                                        ...act,
                                        costToClient: act.costToClient ?? undefined,
                                        ourCost: resolveSavedActivityCost(
                                          act,
                                          trip,
                                          expenses,
                                          convertCurrency
                                        ),
                                      },
                                    })
                                  }
                                  style={{
                                    left: `${leftPx}px`,
                                    width: `${widthPx}px`,
                                    top: `${8 + lane * 102}px`,
                                  }}
                                  className={`absolute h-[92px] rounded-2xl p-2 shadow-md border cursor-pointer active:cursor-grabbing transition-shadow flex flex-col justify-between overflow-hidden group select-none z-10 ${
                                    hasClash
                                      ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-400'
                                      : cardColorClassH
                                  } ${act.isOptional ? 'border-l-4 border-l-violet-500' : ''}`}
                                >
                                  <div>
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                      <div className="flex items-center gap-1 truncate">
                                        <span className="text-[10px] font-mono font-bold flex items-center gap-0.5 bg-white/90 px-1 rounded-md">
                                          <Clock className="w-2.5 h-2.5" />
                                          {act.startTime}&ndash;{act.endTime}
                                        </span>
                                        {isConfirmedH && (
                                          <span className="px-1 rounded-full text-[8px] font-black uppercase bg-emerald-600 text-white">
                                            🟢
                                          </span>
                                        )}
                                        {isRequestedH && (
                                          <span className="px-1 rounded-full text-[8px] font-black uppercase bg-blue-600 text-white">
                                            🔵
                                          </span>
                                        )}
                                        {isToBeBookedH && (
                                          <span className="px-1 rounded-full text-[8px] font-black uppercase bg-yellow-400 text-slate-950">
                                            🟡
                                          </span>
                                        )}
                                        {act.isOptional && (
                                          <span className="px-1.5 rounded-full text-[8px] font-black uppercase bg-violet-600 text-white shrink-0">
                                            Opt{act.optionalParticipants?.length ? ` (${act.optionalParticipants.length})` : ''}
                                          </span>
                                        )}
                                      </div>
                                      <div
                                        className="flex items-center space-x-1 shrink-0"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {act.isOptional && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleOpenQuickAdd(
                                                day.id,
                                                parseTimeToHourFraction(act.startTime),
                                                'custom',
                                                { isOptional: true, duration: durationHours }
                                              )
                                            }
                                            className="p-0.5 text-violet-800 bg-violet-100 hover:bg-violet-200 rounded-sm border border-violet-300 cursor-pointer"
                                            title={`Add simultaneous optional activity at ${act.startTime}`}
                                          >
                                            <Plus className="w-2.5 h-2.5" />
                                          </button>
                                        )}
                                        {isLone && (
                                          <span className="px-1 rounded-full text-[8px] font-extrabold bg-purple-100 text-purple-900 border border-purple-300">
                                            ★
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingActivityState({
                                              dayId: day.id,
                                              activity: {
                                                ...act,
                                                costToClient: act.costToClient ?? undefined,
                                                ourCost: resolveSavedActivityCost(
                                                  act,
                                                  trip,
                                                  expenses,
                                                  convertCurrency
                                                ),
                                              },
                                            })
                                          }
                                          className="p-0.5 text-slate-500 hover:text-slate-900 bg-white/70 hover:bg-white rounded-sm"
                                          title="Edit activity"
                                        >
                                          <Edit2 className="w-2.5 h-2.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            deleteActivityFromDay(trip.id, day.id, act.id)
                                          }
                                          className="p-0.5 text-slate-500 hover:text-rose-600 bg-white/70 hover:bg-white rounded-sm"
                                          title="Delete"
                                        >
                                          <Trash2 className="w-2.5 h-2.5" />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="font-bold text-xs text-slate-950 line-clamp-1">
                                      {act.title}
                                    </div>
                                    {(act.location?.trim() || supplier) && (
                                      <div className="text-[10px] text-slate-700 line-clamp-1">
                                        {[act.location?.trim(), supplier?.name].filter(Boolean).join(' • ')}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 text-[9px] text-slate-500">
                                    <span className="font-semibold text-slate-600">
                                      {formatDurationShort(durationHours)}
                                    </span>
                                    <div className="flex items-center space-x-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAdjustDuration(day.id, act, -0.5);
                                        }}
                                        className="px-1 bg-slate-100 hover:bg-slate-200 rounded font-bold text-slate-700"
                                        title="Decrease 30 minutes"
                                      >
                                        -30m
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAdjustDuration(day.id, act, 0.5);
                                        }}
                                        className="px-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-bold"
                                        title="Extend +30 minutes"
                                      >
                                        +30m
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* BOTTOM OF THAT DAY: HOTEL PROMPT & FREELY EDITABLE ACCOMMODATION */}
              <div className="mt-4 pt-3 border-t border-slate-200">
                {!currentHotelName || isEditingHotel ? (
                  /* PROMPT STATE / FREE EDITING STATE */
                  <div className="bg-gradient-to-r from-amber-50/90 via-amber-50/50 to-white border-2 border-amber-300/80 rounded-2xl p-4 shadow-2xs space-y-3">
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
                                ⚠️ Hotel Needed &bull; Please enter hotel name
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                                ✏️ Changing Hotel
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 font-medium mt-0.5">
                            {!currentHotelName
                              ? `Please enter the name of the hotel for Night ${day.dayNumber}. You can change this freely at any time.`
                              : `Freely update or change the hotel name for Night ${day.dayNumber}:`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 self-start sm:self-center">
                        {hotelFeedback[day.id] && (
                          <span className="text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-2xs">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            {hotelFeedback[day.id]}
                          </span>
                        )}
                        {currentHotelName && isEditingHotel && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingHotelDays((prev) => ({ ...prev, [day.id]: false }))
                            }
                            className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-800 font-bold rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                      <div className="relative flex-1">
                        <Building className="w-4 h-4 text-amber-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={currentHotelInputValue}
                          onChange={(e) =>
                            setHotelInputValues((prev) => ({
                              ...prev,
                              [day.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveDayHotel(day.id);
                            }
                          }}
                          placeholder={`Enter hotel name (e.g. King David Hotel, The Norman, Waldorf Astoria, Inbal)...`}
                          className="w-full pl-10 pr-3 py-2.5 bg-white border-2 border-amber-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl text-sm font-semibold text-slate-900 placeholder:text-slate-400 shadow-2xs transition-all"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSaveDayHotel(day.id)}
                        disabled={!currentHotelInputValue.trim()}
                        className="px-4 py-2.5 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 disabled:hover:bg-slate-950 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                        <span>{currentHotelName ? 'Update Hotel' : 'Set Hotel'}</span>
                      </button>

                      <div className="relative shrink-0 md:w-60">
                        <select
                          value={day.hotelId || ''}
                          onChange={(e) =>
                            handleSelectDayHotelFromCatalog(day.id, e.target.value)
                          }
                          className="w-full px-3 py-2.5 bg-white border border-slate-300 hover:border-amber-400 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-amber-500/20 cursor-pointer shadow-2xs"
                        >
                          <option value="">-- Or choose from catalog ({hotels.length}) --</option>
                          {hotels.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}{h.city ? ` (${h.city})` : ''} &bull; ${h.pricePerNight}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Quick Suggestion Chips */}
                    {hotels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-600">Quick select:</span>
                        {hotels.slice(0, 6).map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => handleSelectDayHotelFromCatalog(day.id, h.id)}
                            className="px-2 py-0.5 bg-white hover:bg-amber-100 hover:text-amber-900 text-slate-700 border border-slate-200 hover:border-amber-300 rounded-md font-medium transition-colors cursor-pointer"
                          >
                            + {h.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* ALLOCATED HOTEL CARD WITH FREELY CHANGE BUTTON */
                  <div className="bg-slate-50/80 hover:bg-amber-50/30 border border-slate-200 hover:border-amber-300/80 rounded-2xl p-3.5 transition-all shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 flex items-center justify-center shrink-0">
                          <Building className="w-4 h-4 text-amber-700" />
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              Night {day.dayNumber} Overnight Hotel &bull; {day.date}
                            </span>
                            <span className="px-2 py-0.2 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                              Hotel Allocated
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <h5 className="text-sm font-black text-slate-950">
                              {currentHotelName}
                            </h5>
                            {dayHotel && (
                              <div className="flex items-center space-x-1.5 text-xs text-slate-500">
                                {dayHotel.starRating && (
                                  <>
                                    <span>&bull;</span>
                                    <span className="text-amber-500 font-bold">
                                      {'★'.repeat(dayHotel.starRating)}
                                    </span>
                                  </>
                                )}
                                {dayHotel.roomType && (
                                  <>
                                    <span>&bull;</span>
                                    <span className="font-semibold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                                      {dayHotel.roomType}
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        {hotelFeedback[day.id] && (
                          <span className="text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-lg flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            {hotelFeedback[day.id]}
                          </span>
                        )}

                        {/* FREELY CHANGE HOTEL BUTTON */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingHotelDays((prev) => ({ ...prev, [day.id]: true }));
                            setHotelInputValues((prev) => ({
                              ...prev,
                              [day.id]: currentHotelName,
                            }));
                          }}
                          className="px-3 py-1.5 bg-white hover:bg-amber-50 border border-slate-300 hover:border-amber-400 text-slate-800 font-bold text-xs rounded-xl shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Freely change or rename the hotel for this day"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                          <span>Change Hotel</span>
                        </button>

                        {dayHotel && (
                          <button
                            type="button"
                            onClick={() => onOpenHotelModal(dayHotel)}
                            className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-xs rounded-xl shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="View amenities, room gallery, contact phone, and details"
                          >
                            <Info className="w-3.5 h-3.5 text-slate-500" />
                            <span>View Details</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleClearDayHotel(day.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                          title="Clear hotel for this night"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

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

                {/* BOTTOM OF DAY: INTERNAL OPERATOR NOTES (NEVER SHOWN IN CLIENT LIVE LINK) */}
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
            </div>
          );
        })}
      </div>

      {/* Quick Add Activity Modal */}
      {quickAddDayId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl w-[96vw] max-w-7xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white shrink-0">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-amber-100 text-amber-800 rounded-xl">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Add Activity at {formatHourLabel(quickAddStartHour)}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Day {trip.days.find((d) => d.id === quickAddDayId)?.dayNumber || ''} &bull; {trip.days.find((d) => d.id === quickAddDayId)?.date || ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickAddDayId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveQuickAdd} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="space-y-4">
              {/* SOURCE MODE SWITCHER: LIBRARY DROPDOWN VS CUSTOM ACTIVITY */}
              <div className="flex items-center p-1 bg-slate-100 rounded-2xl gap-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddSourceMode('library');
                  }}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    quickAddSourceMode === 'library'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Choose from Saved Activities ({activityCatalog.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddSourceMode('custom');
                    setQuickAddSelectedLibraryId('');
                    setQuickAddTitle('');
                    setQuickAddLocation('');
                    setQuickAddDescription('');
                    setQuickAddCategory('');
                  }}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    quickAddSourceMode === 'custom'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Type New Custom Activity</span>
                </button>
              </div>

              {/* MODE 1: CHOOSE FROM SAVED ACTIVITIES DROPDOWN */}
              {quickAddSourceMode === 'library' && (
                <div className="p-3 bg-amber-50/70 rounded-2xl border-2 border-amber-300 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-amber-950 uppercase flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                      <span>Select Activity from Saved Library *</span>
                    </label>
                    <span className="text-[10px] text-amber-800 font-semibold">Autofills details &amp; duration</span>
                  </div>
                  <select
                    value={quickAddSelectedLibraryId}
                    onChange={(e) => handleSelectLibraryItemInTimeline(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold bg-white border-2 border-amber-400 rounded-xl text-slate-900 outline-none shadow-2xs"
                  >
                    <option value="">-- Choose an activity from library --</option>
                    {activityCatalog.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.durationHours}h{item.category ? ` • ${item.category}` : ''}{item.keyword ? ` • Shift+"${item.keyword}"` : ''})
                      </option>
                    ))}
                  </select>

                  {quickAddSelectedLibraryId && (
                    <div className="text-[11px] text-amber-950 bg-white/90 p-2.5 rounded-xl border border-amber-200 space-y-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>Selected: {quickAddTitle}</span>
                        <span className="font-mono text-[10px] bg-amber-200 px-1.5 py-0.5 rounded font-black text-amber-950">
                          {quickAddDuration} Hours
                        </span>
                      </div>
                      {quickAddDescription && (
                        <p className="line-clamp-2 text-slate-600">{quickAddDescription}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* MODE 2: TYPE NEW CUSTOM ACTIVITY & AUTO-ADD TO LIBRARY OPTION */}
              {quickAddSourceMode === 'custom' && (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase">Custom Activity Title *</label>
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="e.g. Private Helicopter Flight over Dead Sea..."
                      value={quickAddTitle}
                      onChange={(e) => setQuickAddTitle(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold focus:bg-white focus:ring-2 focus:ring-amber-500/20 outline-none"
                    />
                  </div>

                  {/* AUTOMATICALLY ADD TO ACTIVITY LIBRARY CHECKBOX */}
                  <div className="p-3 bg-amber-50/60 rounded-2xl border-2 border-amber-300 space-y-2">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quickAddSaveToLibrary}
                        onChange={(e) => setQuickAddSaveToLibrary(e.target.checked)}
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
                          Saves this custom activity into your Master Activity Catalog so it can be reused across all days and future itineraries!
                        </div>
                      </div>
                    </label>

                    {quickAddSaveToLibrary && (
                      <div className="pt-2 border-t border-amber-200/80 flex items-center gap-2">
                        <Tag className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className="text-[11px] font-bold text-slate-800 whitespace-nowrap">Link Keyword (optional):</span>
                        <div className="relative flex-1">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700">
                            Shift +
                          </span>
                          <input
                            type="text"
                            placeholder="e.g. chopper"
                            value={quickAddLibraryKeyword}
                            onChange={(e) => setQuickAddLibraryKeyword(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                            className="w-full pl-14 pr-2 py-1 text-xs font-mono font-bold bg-white border border-amber-300 rounded-lg outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Title Input when in Library mode for optional fine-tuning */}
              {quickAddSourceMode === 'library' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600 uppercase">Activity Title (Customizable)</label>
                    <button
                      type="button"
                      onClick={() => {
                        setKeywordTarget('quickAdd');
                        setIsKeywordModalOpen(true);
                      }}
                      className="text-xs font-bold text-amber-700 hover:text-amber-900 flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      <span>Generate from Keyword</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={quickAddTitle}
                    onChange={(e) => setQuickAddTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Location (Optional)</label>
                <input
                  type="text"
                  placeholder="Optional location (leave blank if none)"
                  value={quickAddLocation}
                  onChange={(e) => setQuickAddLocation(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Description</label>
                <textarea
                  rows={2}
                  placeholder="Optional activity description..."
                  value={quickAddDescription}
                  onChange={(e) => setQuickAddDescription(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Start Time</label>
                  <select
                    value={quickAddStartHour}
                    onChange={(e) => setQuickAddStartHour(Number(e.target.value))}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    {HALF_HOUR_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {formatHourLabel(slot)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Duration</label>
                  <select
                    value={quickAddDuration}
                    onChange={(e) => setQuickAddDuration(Number(e.target.value))}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold text-amber-800"
                  >
                    <option value={0.5}>30 Minutes</option>
                    <option value={1}>1 Hour</option>
                    <option value={1.5}>1.5 Hours</option>
                    <option value={2}>2 Hours</option>
                    <option value={2.5}>2.5 Hours</option>
                    <option value={3}>3 Hours (Half Day)</option>
                    <option value={3.5}>3.5 Hours</option>
                    <option value={4}>4 Hours</option>
                    <option value={4.5}>4.5 Hours</option>
                    <option value={5}>5 Hours</option>
                    <option value={6}>6 Hours</option>
                    <option value={8}>8 Hours (Full Day)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Category / Type (Optional)</label>
                  <select
                    value={quickAddCategory}
                    onChange={(e) => setQuickAddCategory(e.target.value)}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none"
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
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Assign Supplier</label>
                  <select
                    value={quickAddSupplierId}
                    onChange={(e) => setQuickAddSupplierId(e.target.value)}
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="">-- No Direct Supplier --</option>
                    {sortedSuppliers.map((s) => {
                      const c = quickAddTargetDay
                        ? checkSupplierBlockedForDates({
                            supplierId: s.id,
                            startDate: quickAddTargetDay.date,
                            endDate: quickAddTargetDay.date,
                            mode: 'booking',
                            suppliers,
                            itineraries,
                            supplierBookings,
                            excludeTripId: trip.id,
                          })
                        : null;
                      const isBlocked = Boolean(c?.isBlocked && s.id !== quickAddSupplierId);
                      return (
                        <option key={s.id} value={s.id} disabled={isBlocked}>
                          {s.name} {s.category === 'Guide' ? '[Guide]' : ''} {s.isLoneProvider ? '★ (LONE PROVIDER)' : ''} {c?.isBlocked ? `🔒 (${formatShortBlockLabel(c)})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Optional Venue Address, Contact Phone & Other Notes (Visible to Tour Guide) */}
              <div className="p-3 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900">
                    Venue Contact &amp; Guide Details (Optional)
                  </span>
                  <span className="text-[10px] font-semibold text-indigo-700">
                    Visible in Guide Portal
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-700 uppercase">
                      Activity Address (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="e.g. 23 King David St, Jerusalem"
                      value={quickAddAddress}
                      onChange={(e) => setQuickAddAddress(e.target.value)}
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
                      value={quickAddContactPhone}
                      onChange={(e) => setQuickAddContactPhone(e.target.value)}
                      className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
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
                    value={quickAddOtherNotes}
                    onChange={(e) => setQuickAddOtherNotes(e.target.value)}
                    className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500 leading-relaxed"
                  />
                </div>
              </div>
                  </div>

                  <div className="space-y-4">
              {/* COST TO ME SECTION */}
              {hasFullFinancialView && (
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-800 uppercase flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-amber-600" />
                      <span>Activity Cost to Me (Company Expense)</span>
                    </label>
                  </div>

                  <div className="flex bg-slate-100 rounded-lg p-0.5 mb-2">
                      {(['global', 'perPerson', 'noCost'] as const).map(basis => (
                        <button
                          key={basis}
                          type="button"
                          onClick={() => setQuickAddCostBasis(basis)}
                          className={`flex-1 text-[10px] font-bold py-1 rounded-md transition-all ${
                            (quickAddCostBasis || 'global') === basis
                              ? 'bg-white shadow text-slate-900'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {basis === 'global' ? 'Our cost global' : basis === 'perPerson' ? 'Our cost per person' : 'No cost'}
                        </button>
                      ))}
                  </div>

                  {quickAddCostBasis !== 'noCost' && (
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">$</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="Amount"
                        value={quickAddCost === 0 && (quickAddCostBasis as any) === 'noCost' ? '' : quickAddCost}
                        onChange={(e) => setQuickAddCost(e.target.value ? Number(e.target.value) : 0)}
                        className="w-full pl-6 pr-3 py-1.5 text-xs font-bold bg-white border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  )}

                  <p className="text-[10px] text-slate-500 leading-tight">
                    {quickAddSourceMode === 'library' && previouslyAdvisedCost !== undefined
                      ? `Previously advised: $${previouslyAdvisedCost}.`
                      : 'Define cost basis and amount for company expense.'}
                  </p>
                </div>
              )}

              {/* Lone Provider Clash Warning & Direct Search Trigger */}
              {quickAddClash && (
                <div
                  className={`p-3 rounded-xl border text-xs space-y-2 ${
                    quickAddClash.clash
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {quickAddClash.clash ? (
                      <XCircle className="w-4 h-4 text-red-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>{quickAddClash.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAuditSupplierState({
                        supplierId: quickAddSupplierId,
                        date: quickAddTargetDay?.date || trip.startDate,
                      })
                    }
                    className="text-[11px] underline font-bold text-slate-800 hover:text-black flex items-center gap-1"
                  >
                    <Search className="w-3 h-3" />
                    <span>Search all existing bookings for {quickAddClash.supplier.name}</span>
                  </button>
                </div>
              )}

              {/* AUTOMATIC BOOKING STATUS & WORKER ASSIGNMENT PROMPT */}
              <div className="p-3 bg-amber-50/60 rounded-2xl border-2 border-amber-300 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                    <span>Activity Booking Status (Required)</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-semibold">Color-coded on timeline</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickAddBookingStatus('to be booked')}
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      quickAddBookingStatus === 'to be booked'
                        ? 'bg-yellow-100 border-yellow-500 ring-2 ring-yellow-400 text-yellow-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-yellow-50/50'
                    }`}
                  >
                    <div>🟡 To Be Booked</div>
                    <div className="text-[9px] text-yellow-800 font-medium">Yellow marker</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuickAddBookingStatus('booking requested')}
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      quickAddBookingStatus === 'booking requested'
                        ? 'bg-blue-100 border-blue-500 ring-2 ring-blue-400 text-blue-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50/50'
                    }`}
                  >
                    <div>🔵 Requested</div>
                    <div className="text-[9px] text-blue-800 font-medium">Blue marker</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuickAddBookingStatus('confirmed')}
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      quickAddBookingStatus === 'confirmed'
                        ? 'bg-emerald-100 border-emerald-500 ring-2 ring-emerald-400 text-emerald-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50/50'
                    }`}
                  >
                    <div>🟢 Confirmed</div>
                    <div className="text-[9px] text-emerald-800 font-medium">Green marker</div>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-amber-200/60">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                      Assign Employee
                    </label>
                    <select
                      value={quickAddStaffId}
                      onChange={(e) => setQuickAddStaffId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none font-medium"
                    >
                      <option value="">-- No Staff Assignment --</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    {quickAddBookingStatus === 'to be booked' && (
                      <div>
                        <label className="text-[10px] font-bold text-yellow-900 uppercase block mb-1">
                          Booking Timeframe / Deadline
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="date"
                            value={quickAddDeadline}
                            onChange={(e) => setQuickAddDeadline(e.target.value)}
                            className="w-1/2 px-2 py-1.5 text-xs bg-white border border-yellow-300 rounded-lg outline-none"
                          />
                          <select
                            value={quickAddBookingTimeframe}
                            onChange={(e) => setQuickAddBookingTimeframe(e.target.value)}
                            className="w-1/2 px-1 py-1.5 text-[10px] font-bold bg-white border border-yellow-300 rounded-lg outline-none text-yellow-950"
                          >
                            <option value="Within 24 hours">24h</option>
                            <option value="Within 48 hours">48h</option>
                            <option value="Within 7 days">7d</option>
                            <option value="Urgent">Urgent</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {quickAddBookingStatus === 'booking requested' && (
                      <div>
                        <label className="text-[10px] font-bold text-blue-900 uppercase block mb-1">
                          Follow-up Date *
                        </label>
                        <input
                          type="date"
                          value={quickAddFollowUpDate}
                          onChange={(e) => setQuickAddFollowUpDate(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs font-bold text-blue-950 bg-white border border-blue-400 rounded-lg outline-none"
                        />
                      </div>
                    )}

                    {quickAddBookingStatus === 'confirmed' && (
                      <div className="text-[11px] text-emerald-800 bg-emerald-50 px-2.5 py-2 rounded-lg border border-emerald-200">
                        ✓ Confirmed &amp; locked in.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Activity & Internal Participants Selector */}
              <OptionalActivityFields
                isOptional={quickAddIsOptional}
                optionalParticipants={quickAddOptionalParticipants}
                suggestedParticipants={tourParticipantNames}
                onChangeOptional={(checked) => {
                  setQuickAddIsOptional(checked);
                  if (!checked) setQuickAddOptionalParticipants([]);
                }}
                onChangeParticipants={setQuickAddOptionalParticipants}
              />

              {/* Include in Tour Feedback Survey Checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50/70 border border-amber-200 cursor-pointer hover:bg-amber-50 transition-colors">
                <input
                  type="checkbox"
                  checked={quickAddIncludeInFeedbackSurvey}
                  onChange={(e) => setQuickAddIncludeInFeedbackSurvey(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-600 rounded border-amber-300 cursor-pointer"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Include in tour feedback survey
                  </span>
                  <span className="text-[10px] text-slate-600">
                    Tick this box to include this activity on the anonymous tour feedback survey (1–5 rating).
                  </span>
                </div>
              </label>

                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setQuickAddDayId(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(quickAddClash?.clash)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                >
                  Place Activity on Grid
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Edit Activity Modal */}
      {editingActivityState && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl w-[96vw] max-w-7xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                Edit Activity &amp; Timings
              </h3>
              <button
                type="button"
                onClick={() => setEditingActivityState(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editClash?.clash) return;
                const sanitizedParticipants = editingActivityState.activity.isOptional
                  ? sanitizeOptionalParticipants(editingActivityState.activity.optionalParticipants)
                  : undefined;
                updateActivityInDay(trip.id, editingActivityState.dayId, {
                  ...editingActivityState.activity,
                  isOptional: editingActivityState.activity.isOptional ? true : undefined,
                  optionalParticipants: sanitizedParticipants,
                  included: editingActivityState.activity.isOptional
                    ? false
                    : editingActivityState.activity.included ?? true,
                  timeSlot: `${editingActivityState.activity.startTime} - ${editingActivityState.activity.endTime}`,
                });
                setEditingActivityState(null);
              }}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="space-y-4">
              {/* Load from Saved Activity Library */}
              <div className="p-3 bg-amber-50/80 rounded-2xl border-2 border-amber-300 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-amber-950 uppercase flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                    <span>Load / Replace from Activity Library ({activityCatalog.length})</span>
                  </label>
                  <span className="text-[10px] text-amber-800 font-semibold">Autofills details &amp; duration</span>
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const selected = activityCatalog.find((a) => a.id === e.target.value);
                    if (selected && editingActivityState) {
                      const currentStartH = parseTimeToHourFraction(editingActivityState.activity.startTime);
                      const newEndH = Math.min(24, Math.max(currentStartH + 0.5, currentStartH + selected.durationHours));
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: {
                          ...editingActivityState.activity,
                          title: selected.name,
                          description: stripPlaceholderActivityDescription(selected.description),
                          category: selected.category || editingActivityState.activity.category,
                          supplierId: selected.supplierId || editingActivityState.activity.supplierId,
                          endTime: formatHourLabel(newEndH),
                        },
                      });
                    }
                  }}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white border border-amber-300 rounded-xl text-slate-900 outline-none shadow-2xs"
                >
                  <option value="">-- Choose to replace with saved activity --</option>
                  {activityCatalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.durationHours}h{item.category ? ` • ${item.category}` : ''}{item.keyword ? ` • Shift+"${item.keyword}"` : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Title</label>
                <input
                  type="text"
                  required
                  value={editingActivityState.activity.title}
                  onChange={(e) =>
                    setEditingActivityState({
                      ...editingActivityState,
                      activity: { ...editingActivityState.activity, title: e.target.value },
                    })
                  }
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Description</label>
                <textarea
                  rows={2}
                  value={editingActivityState.activity.description || ''}
                  onChange={(e) =>
                    setEditingActivityState({
                      ...editingActivityState,
                      activity: { ...editingActivityState.activity, description: e.target.value },
                    })
                  }
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Start Time</label>
                  <input
                    type="time"
                    required
                    value={editingActivityState.activity.startTime}
                    onChange={(e) =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, startTime: e.target.value },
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
                    value={editingActivityState.activity.endTime}
                    onChange={(e) =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, endTime: e.target.value },
                      })
                    }
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Category / Type (Optional)</label>
                  <select
                    value={editingActivityState.activity.category || ''}
                    onChange={(e) =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, category: e.target.value || undefined },
                      })
                    }
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none"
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
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase">Supplier</label>
                  <select
                    value={editingActivityState.activity.supplierId || ''}
                    onChange={(e) =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, supplierId: e.target.value || undefined },
                      })
                    }
                    className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="">-- No Direct Supplier --</option>
                    {sortedSuppliers.map((s) => {
                      const c = editingTargetDay
                        ? checkSupplierBlockedForDates({
                            supplierId: s.id,
                            startDate: editingTargetDay.date,
                            endDate: editingTargetDay.date,
                            mode: 'booking',
                            suppliers,
                            itineraries,
                            supplierBookings,
                            excludeTripId: trip.id,
                          })
                        : null;
                      const isBlocked = Boolean(
                        c?.isBlocked && s.id !== editingActivityState.activity.supplierId
                      );
                      return (
                        <option key={s.id} value={s.id} disabled={isBlocked}>
                          {s.name} {s.category === 'Guide' ? '[Guide]' : ''} {s.isLoneProvider ? '★ (LONE PROVIDER)' : ''} {c?.isBlocked ? `🔒 (${formatShortBlockLabel(c)})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase">Location (Optional)</label>
                <input
                  type="text"
                  placeholder="Optional location (leave blank if none)"
                  value={editingActivityState.activity.location || ''}
                  onChange={(e) =>
                    setEditingActivityState({
                      ...editingActivityState,
                      activity: { ...editingActivityState.activity, location: e.target.value },
                    })
                  }
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {/* Optional Venue Address, Contact Phone & Other Notes (Visible to Tour Guide) */}
              <div className="p-3 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900">
                    Venue Contact &amp; Guide Details (Optional)
                  </span>
                  <span className="text-[10px] font-semibold text-indigo-700">
                    Visible in Guide Portal
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-700 uppercase">
                      Activity Address (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="e.g. 23 King David St, Jerusalem"
                      value={editingActivityState.activity.address || ''}
                      onChange={(e) =>
                        setEditingActivityState({
                          ...editingActivityState,
                          activity: {
                            ...editingActivityState.activity,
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
                      value={editingActivityState.activity.contactPhone || ''}
                      onChange={(e) =>
                        setEditingActivityState({
                          ...editingActivityState,
                          activity: {
                            ...editingActivityState.activity,
                            contactPhone: e.target.value || undefined,
                          },
                        })
                      }
                      className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500"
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
                    value={editingActivityState.activity.otherNotes || ''}
                    onChange={(e) =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: {
                          ...editingActivityState.activity,
                          otherNotes: e.target.value || undefined,
                        },
                      })
                    }
                    className="w-full mt-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg outline-none focus:border-indigo-500 leading-relaxed"
                  />
                </div>
              </div>
                  </div>

                  <div className="space-y-4">
              {/* Financials */}
              {hasFullFinancialView && (
                <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 space-y-3">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 block">Financials</span>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-700 uppercase block mb-1">Client Cost</label>
                      <input type="number" value={editingActivityState.activity.costToClient ?? ''} onChange={(e) => setEditingActivityState({...editingActivityState, activity: {...editingActivityState.activity, costToClient: e.target.value ? Number(e.target.value) : undefined, }, })} className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg outline-none"/>
                    </div>
                    <div className="col-span-2">
                      <label className="text-[10px] font-bold text-slate-700 uppercase block mb-1">Cost Basis & Amount</label>
                      <div className="flex bg-slate-100 rounded-lg p-0.5 mb-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingActivityState({
                              ...editingActivityState,
                              activity: { ...editingActivityState.activity, costBasis: 'global', ourCost: editingActivityState.activity.ourCost || 0 },
                            })
                          }
                          className={`flex-1 text-[10px] font-bold py-1 rounded-md transition-all ${
                            (editingActivityState.activity.costBasis || 'global') === 'global'
                              ? 'bg-white shadow text-slate-900'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          Our cost global
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingActivityState({
                              ...editingActivityState,
                              activity: { ...editingActivityState.activity, costBasis: 'perPerson', ourCost: editingActivityState.activity.ourCost || 0 },
                            })
                          }
                          className={`flex-1 text-[10px] font-bold py-1 rounded-md transition-all ${
                            editingActivityState.activity.costBasis === 'perPerson'
                              ? 'bg-white shadow text-slate-900'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          Our cost per person
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingActivityState({
                              ...editingActivityState,
                              activity: { ...editingActivityState.activity, costBasis: 'noCost', ourCost: 0 },
                            })
                          }
                          className={`flex-1 text-[10px] font-bold py-1 rounded-md transition-all ${
                            editingActivityState.activity.costBasis === 'noCost'
                              ? 'bg-white shadow text-slate-900'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          No cost
                        </button>
                      </div>
                      {(editingActivityState.activity.costBasis !== 'noCost') && (
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="Amount"
                          value={editingActivityState.activity.ourCost ?? ''}
                          onChange={(e) =>
                            setEditingActivityState({
                              ...editingActivityState,
                              activity: {
                                ...editingActivityState.activity,
                                ourCost: e.target.value ? Number(e.target.value) : undefined,
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg outline-none"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}


              {/* Lone Provider Clash Warning & Schedule Audit in Edit Modal */}
              {editClash && (
                <div
                  className={`p-3 rounded-xl border text-xs space-y-2 ${
                    editClash.clash
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {editClash.clash ? (
                      <XCircle className="w-4 h-4 text-red-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>{editClash.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAuditSupplierState({
                        supplierId: editingActivityState.activity.supplierId || '',
                        date: editingTargetDay?.date || trip.startDate,
                      })
                    }
                    className="text-[11px] underline font-bold text-slate-800 hover:text-black flex items-center gap-1"
                  >
                    <Search className="w-3 h-3" />
                    <span>Search all existing bookings for {editClash.supplier.name}</span>
                  </button>
                </div>
              )}

              {/* BOOKING STATUS, TIMEFRAME, AND STAFF ASSIGNMENT */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border-2 border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    Internal Working Booking Marker
                  </label>
                  <span className="text-[10px] text-slate-500 font-semibold">Color-coded across itinerary</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, bookingStatus: 'to be booked' },
                      })
                    }
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      editingActivityState.activity.bookingStatus === 'to be booked'
                        ? 'bg-yellow-100 border-yellow-500 ring-2 ring-yellow-400 text-yellow-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-yellow-50/50'
                    }`}
                  >
                    <div>🟡 To Be Booked</div>
                    <div className="text-[9px] text-yellow-800 font-medium">Yellow marker</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, bookingStatus: 'booking requested' },
                      })
                    }
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      editingActivityState.activity.bookingStatus === 'booking requested'
                        ? 'bg-blue-100 border-blue-500 ring-2 ring-blue-400 text-blue-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50/50'
                    }`}
                  >
                    <div>🔵 Requested</div>
                    <div className="text-[9px] text-blue-800 font-medium">Blue marker</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setEditingActivityState({
                        ...editingActivityState,
                        activity: { ...editingActivityState.activity, bookingStatus: 'confirmed' },
                      })
                    }
                    className={`p-2 rounded-xl border text-left text-xs font-extrabold transition-all ${
                      editingActivityState.activity.bookingStatus === 'confirmed'
                        ? 'bg-emerald-100 border-emerald-500 ring-2 ring-emerald-400 text-emerald-950 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50/50'
                    }`}
                  >
                    <div>🟢 Confirmed</div>
                    <div className="text-[9px] text-emerald-800 font-medium">Green marker</div>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-200">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                      Assigned Employee
                    </label>
                    <select
                      value={editingActivityState.activity.assignedBookingStaffId || ''}
                      onChange={(e) =>
                        setEditingActivityState({
                          ...editingActivityState,
                          activity: {
                            ...editingActivityState.activity,
                            assignedBookingStaffId: e.target.value || undefined,
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none font-medium"
                    >
                      <option value="">-- No Staff Assignment --</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    {editingActivityState.activity.bookingStatus === 'to be booked' && (
                      <div>
                        <label className="text-[10px] font-bold text-yellow-900 uppercase block mb-1">
                          Timeframe / Deadline to Book
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="date"
                            value={editingActivityState.activity.bookingDeadline || ''}
                            onChange={(e) =>
                              setEditingActivityState({
                                ...editingActivityState,
                                activity: {
                                  ...editingActivityState.activity,
                                  bookingDeadline: e.target.value || undefined,
                                },
                              })
                            }
                            className="w-1/2 px-2 py-1.5 text-xs bg-white border border-yellow-300 rounded-lg outline-none"
                          />
                          <select
                            value={editingActivityState.activity.bookingTimeframe || 'Within 48 hours'}
                            onChange={(e) =>
                              setEditingActivityState({
                                ...editingActivityState,
                                activity: {
                                  ...editingActivityState.activity,
                                  bookingTimeframe: e.target.value,
                                },
                              })
                            }
                            className="w-1/2 px-1 py-1.5 text-[10px] font-bold bg-white border border-yellow-300 rounded-lg outline-none text-yellow-950"
                          >
                            <option value="Within 24 hours">24h</option>
                            <option value="Within 48 hours">48h</option>
                            <option value="Within 7 days">7d</option>
                            <option value="Urgent">Urgent</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {editingActivityState.activity.bookingStatus === 'booking requested' && (
                      <div>
                        <label className="text-[10px] font-bold text-blue-900 uppercase block mb-1">
                          Follow-up Date *
                        </label>
                        <input
                          type="date"
                          value={editingActivityState.activity.followUpDate || ''}
                          onChange={(e) =>
                            setEditingActivityState({
                              ...editingActivityState,
                              activity: {
                                ...editingActivityState.activity,
                                followUpDate: e.target.value || undefined,
                              },
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-bold text-blue-950 bg-white border border-blue-400 rounded-lg outline-none"
                        />
                      </div>
                    )}

                    {editingActivityState.activity.bookingStatus === 'confirmed' && (
                      <div className="text-[11px] text-emerald-800 bg-emerald-50 px-2.5 py-2 rounded-lg border border-emerald-200">
                        ✓ Confirmed &amp; booked. Any prior tasks removed.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Activity & Internal Participants Selector */}
              <OptionalActivityFields
                isOptional={Boolean(editingActivityState.activity.isOptional)}
                optionalParticipants={editingActivityState.activity.optionalParticipants || []}
                suggestedParticipants={tourParticipantNames}
                onChangeOptional={(checked) =>
                  setEditingActivityState({
                    ...editingActivityState,
                    activity: {
                      ...editingActivityState.activity,
                      isOptional: checked ? true : undefined,
                      included: checked ? false : true,
                      optionalParticipants: checked
                        ? editingActivityState.activity.optionalParticipants || []
                        : undefined,
                    },
                  })
                }
                onChangeParticipants={(participants) =>
                  setEditingActivityState({
                    ...editingActivityState,
                    activity: {
                      ...editingActivityState.activity,
                      optionalParticipants: participants,
                    },
                  })
                }
              />

              {/* Include in Tour Feedback Survey Checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50/70 border border-amber-200 cursor-pointer hover:bg-amber-50 transition-colors">
                <input
                  type="checkbox"
                  checked={Boolean(editingActivityState.activity.includeInFeedbackSurvey)}
                  onChange={(e) =>
                    setEditingActivityState({
                      ...editingActivityState,
                      activity: {
                        ...editingActivityState.activity,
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
                    Tick this box to include this activity on the anonymous tour feedback survey (1–5 rating).
                  </span>
                </div>
              </label>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingActivityState(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(editClash?.clash)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lone Provider Availability Search Modal */}
      {auditSupplierState && (
        <LoneProviderAvailabilityChecker
          isModal={true}
          initialSupplierId={auditSupplierState.supplierId}
          initialDate={auditSupplierState.date}
          onClose={() => setAuditSupplierState(null)}
          onQuickBook={(supplierId) => {
            if (editingActivityState) {
              setEditingActivityState({
                ...editingActivityState,
                activity: { ...editingActivityState.activity, supplierId },
              });
            } else if (quickAddDayId) {
              setQuickAddSupplierId(supplierId);
            }
            setAuditSupplierState(null);
          }}
        />
      )}
    </div>
  );
};
