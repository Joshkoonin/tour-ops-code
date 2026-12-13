import { Itinerary, SupplierBooking, SupplierBookingStatus } from '../types';

function sanitizeIdPart(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function buildItineraryActivityBookingId(tripId: string, activityId: string): string {
  return `itn-${sanitizeIdPart(tripId)}-${sanitizeIdPart(activityId)}`.slice(0, 128);
}

export function buildItineraryCostBookingId(tripId: string, costItemId: string): string {
  return `itn-gpc-${sanitizeIdPart(tripId)}-${sanitizeIdPart(costItemId)}`.slice(0, 128);
}

export function buildItineraryGuideBookingId(tripId: string): string {
  return `itn-guide-${sanitizeIdPart(tripId)}`.slice(0, 128);
}

export interface ActivitySyncOverride {
  autoWhatsApp?: boolean;
  autoEmail?: boolean;
}

function mapActivityStatusToBookingStatus(
  trip: Itinerary,
  activityBookingStatus: string | undefined,
  existing?: SupplierBooking
): SupplierBookingStatus {
  if (trip.status === 'Cancelled') {
    return 'Cancelled';
  }
  if (
    existing &&
    (existing.status === 'Paid' ||
      existing.status === 'Voucher Issued' ||
      existing.status === 'Cancelled')
  ) {
    return existing.status;
  }
  const normalized = (activityBookingStatus || '').toLowerCase();
  if (normalized === 'confirmed') {
    return 'Confirmed';
  }
  if (normalized === 'booking requested') {
    return 'Requested';
  }
  return existing?.status || 'Confirmed';
}

export function isBookingEligibleForAutoReminder(
  booking: SupplierBooking,
  itineraries: Itinerary[]
): boolean {
  if (booking.status === 'Cancelled') return false;
  const trip = itineraries.find((t) => t.id === booking.tripId);
  if (trip?.status === 'Cancelled') return false;

  // Manually created supplier requests that aren't from an itinerary still require Confirmed/Voucher/Paid
  const isItineraryLinked =
    booking.id.startsWith('itn-') ||
    Boolean(booking.sourceActivityId) ||
    booking.sourceType === 'activity' ||
    booking.sourceType === 'general_cost' ||
    booking.sourceType === 'tour_guide';

  if (isItineraryLinked) {
    return true;
  }

  return (
    booking.status === 'Confirmed' ||
    booking.status === 'Voucher Issued' ||
    booking.status === 'Paid'
  );
}

function hasBookingChanged(a: SupplierBooking, b: SupplierBooking): boolean {
  return (
    a.supplierId !== b.supplierId ||
    a.tripId !== b.tripId ||
    a.serviceDescription !== b.serviceDescription ||
    a.date !== b.date ||
    (a.startTime || '') !== (b.startTime || '') ||
    (a.endTime || '') !== (b.endTime || '') ||
    a.guestsCount !== b.guestsCount ||
    a.status !== b.status ||
    a.cost !== b.cost ||
    a.currency !== b.currency ||
    Boolean(a.autoRemindersEnabled) !== Boolean(b.autoRemindersEnabled) ||
    (a.whatsappReminderStatus || '') !== (b.whatsappReminderStatus || '') ||
    (a.emailReminderStatus || '') !== (b.emailReminderStatus || '') ||
    (a.sourceActivityId || '') !== (b.sourceActivityId || '') ||
    (a.sourceType || '') !== (b.sourceType || '') ||
    (a.sourceItineraryCode || '') !== (b.sourceItineraryCode || '')
  );
}

export function computeItineraryBookingSyncPlan(
  trip: Itinerary,
  existingBookings: SupplierBooking[],
  overridesByActivityId?: Record<string, ActivitySyncOverride>
): {
  toUpsert: SupplierBooking[];
  toDeleteIds: string[];
  nextBookingsSnapshot: SupplierBooking[];
} {
  const tripBookings = existingBookings.filter((b) => b.tripId === trip.id);
  const desiredBookingsMap = new Map<string, SupplierBooking>();
  const matchedExistingIds = new Set<string>();
  const coveredSupplierDates = new Set<string>();

  const days = Array.isArray(trip.days) ? trip.days : [];
  for (const day of days) {
    if (!day.date || day.date.length !== 10) continue;
    const activities = Array.isArray(day.activities) ? day.activities : [];

    for (const act of activities) {
      if (!act.supplierId) continue;

      const detId = buildItineraryActivityBookingId(trip.id, act.id);
      const existing =
        tripBookings.find((b) => b.id === detId) ||
        tripBookings.find((b) => b.sourceActivityId === act.id) ||
        tripBookings.find(
          (b) =>
            !matchedExistingIds.has(b.id) &&
            b.supplierId === act.supplierId &&
            b.date === day.date &&
            b.serviceDescription === act.title
        );

      const targetId = existing ? existing.id : detId;
      matchedExistingIds.add(targetId);
      coveredSupplierDates.add(`${act.supplierId}::${day.date}`);

      const override = overridesByActivityId?.[act.id];
      const nextAutoWhatsApp =
        override?.autoWhatsApp !== undefined
          ? override.autoWhatsApp
          : existing?.autoRemindersEnabled !== undefined
          ? existing.autoRemindersEnabled
          : true;

      const nextWhatsappStatus =
        trip.status === 'Cancelled'
          ? 'Disabled'
          : override?.autoWhatsApp === false
          ? 'Disabled'
          : existing?.whatsappReminderStatus === 'Sent' ||
            existing?.whatsappReminderStatus === 'Failed' ||
            existing?.whatsappReminderStatus === 'Disabled'
          ? existing.whatsappReminderStatus
          : 'Scheduled';

      const nextEmailStatus =
        trip.status === 'Cancelled'
          ? 'Disabled'
          : override?.autoEmail === false
          ? 'Disabled'
          : existing?.emailReminderStatus || 'Scheduled';

      const derivedCost = Number(act.ourCost ?? act.costEstimate ?? existing?.cost ?? 0) || 0;

      const nextBooking: SupplierBooking = {
        ...(existing || {}),
        id: targetId,
        supplierId: act.supplierId,
        tripId: trip.id,
        serviceDescription: (act.title || 'Itinerary Supplier Service').slice(0, 1000),
        date: day.date,
        startTime: act.startTime || undefined,
        endTime: act.endTime || undefined,
        guestsCount: trip.partySize || existing?.guestsCount || 2,
        status: mapActivityStatusToBookingStatus(trip, act.bookingStatus, existing),
        cost: derivedCost,
        currency: act.currency || trip.currency || existing?.currency || 'USD',
        notes:
          existing?.notes ||
          `Auto-scheduled from itinerary ${trip.code || trip.id} (Day ${day.dayNumber}). Day-prior WhatsApp reminder active.`,
        autoRemindersEnabled: trip.status === 'Cancelled' ? false : nextAutoWhatsApp,
        whatsappReminderStatus: nextWhatsappStatus,
        emailReminderStatus: nextEmailStatus,
        sourceActivityId: act.id,
        sourceType: 'activity',
        sourceItineraryCode: trip.code || '',
      };

      desiredBookingsMap.set(targetId, nextBooking);
    }
  }

  // Whole-tour suppliers entered under General Projected Costs (scheduled 1 day prior to trip.startDate)
  const projectedCosts = Array.isArray(trip.generalProjectedCosts) ? trip.generalProjectedCosts : [];
  if (trip.startDate && trip.startDate.length === 10) {
    for (const item of projectedCosts) {
      if (!item.supplierId) continue;
      if (coveredSupplierDates.has(`${item.supplierId}::${trip.startDate}`)) continue;

      const detId = buildItineraryCostBookingId(trip.id, item.id);
      const existing =
        tripBookings.find((b) => b.id === detId) ||
        tripBookings.find((b) => b.sourceActivityId === item.id);

      const targetId = existing ? existing.id : detId;
      matchedExistingIds.add(targetId);
      coveredSupplierDates.add(`${item.supplierId}::${trip.startDate}`);

      const nextWhatsappStatus =
        trip.status === 'Cancelled'
          ? 'Disabled'
          : existing?.whatsappReminderStatus === 'Sent' ||
            existing?.whatsappReminderStatus === 'Failed' ||
            existing?.whatsappReminderStatus === 'Disabled'
          ? existing.whatsappReminderStatus
          : 'Scheduled';

      const nextBooking: SupplierBooking = {
        ...(existing || {}),
        id: targetId,
        supplierId: item.supplierId,
        tripId: trip.id,
        serviceDescription: (item.title || 'Tour-Wide Supplier Service').slice(0, 1000),
        date: trip.startDate,
        guestsCount: trip.partySize || existing?.guestsCount || 2,
        status: trip.status === 'Cancelled' ? 'Cancelled' : existing?.status || 'Confirmed',
        cost: Number(item.estimatedAmount ?? item.costEstimate ?? existing?.cost ?? 0) || 0,
        currency: item.currency || trip.currency || existing?.currency || 'USD',
        notes:
          existing?.notes ||
          `Auto-scheduled from itinerary ${trip.code || trip.id} (Tour-Wide Supplier). Day-prior WhatsApp reminder active.`,
        autoRemindersEnabled:
          trip.status === 'Cancelled'
            ? false
            : existing?.autoRemindersEnabled !== undefined
            ? existing.autoRemindersEnabled
            : true,
        whatsappReminderStatus: nextWhatsappStatus,
        emailReminderStatus: existing?.emailReminderStatus || 'Scheduled',
        sourceActivityId: item.id,
        sourceType: 'general_cost',
        sourceItineraryCode: trip.code || '',
      };

      desiredBookingsMap.set(targetId, nextBooking);
    }
  }

  // Dedicated Tour Guide appointed on the itinerary (scheduled 1 day prior to trip.startDate)
  if (
    trip.guideSupplierId &&
    trip.startDate &&
    trip.startDate.length === 10 &&
    !coveredSupplierDates.has(`${trip.guideSupplierId}::${trip.startDate}`)
  ) {
    const detId = buildItineraryGuideBookingId(trip.id);
    const existing =
      tripBookings.find((b) => b.id === detId) ||
      tripBookings.find((b) => b.sourceType === 'tour_guide');

    const targetId = existing ? existing.id : detId;
    matchedExistingIds.add(targetId);
    coveredSupplierDates.add(`${trip.guideSupplierId}::${trip.startDate}`);

    const guideSupplierChanged = existing && existing.supplierId !== trip.guideSupplierId;
    const nextWhatsappStatus =
      trip.status === 'Cancelled'
        ? 'Disabled'
        : guideSupplierChanged
        ? 'Scheduled'
        : existing?.whatsappReminderStatus === 'Sent' ||
          existing?.whatsappReminderStatus === 'Failed' ||
          existing?.whatsappReminderStatus === 'Disabled'
        ? existing.whatsappReminderStatus
        : 'Scheduled';

    const spanLabel =
      trip.endDate && trip.endDate >= trip.startDate
        ? `${trip.startDate} to ${trip.endDate}`
        : trip.startDate;

    const nextBooking: SupplierBooking = {
      ...(existing || {}),
      id: targetId,
      supplierId: trip.guideSupplierId,
      tripId: trip.id,
      serviceDescription: `Dedicated Tour Guide (${spanLabel}): ${trip.tourName || trip.title}`.slice(0, 1000),
      date: trip.startDate,
      guestsCount: trip.partySize || existing?.guestsCount || 2,
      status: trip.status === 'Cancelled' ? 'Cancelled' : existing?.status || 'Confirmed',
      cost: existing?.cost || 0,
      currency: trip.currency || existing?.currency || 'USD',
      notes:
        existing?.notes ||
        `Auto-scheduled dedicated guide for itinerary ${trip.code || trip.id} (${spanLabel}).`,
      autoRemindersEnabled:
        trip.status === 'Cancelled'
          ? false
          : existing?.autoRemindersEnabled !== undefined
          ? existing.autoRemindersEnabled
          : true,
      whatsappReminderStatus: nextWhatsappStatus,
      emailReminderStatus: guideSupplierChanged
        ? 'Scheduled'
        : existing?.emailReminderStatus || 'Scheduled',
      sourceActivityId: `guide-${trip.id}`,
      sourceType: 'tour_guide',
      sourceItineraryCode: trip.code || '',
    };

    desiredBookingsMap.set(targetId, nextBooking);
  }

  const toUpsert: SupplierBooking[] = [];
  for (const [id, nextBooking] of desiredBookingsMap.entries()) {
    const existing = tripBookings.find((b) => b.id === id);
    if (!existing || hasBookingChanged(existing, nextBooking)) {
      toUpsert.push(nextBooking);
    }
  }

  // Delete auto-synced bookings whose activity or supplier assignment was removed from the itinerary
  const toDeleteIds: string[] = [];
  for (const existing of tripBookings) {
    const isAutoSynced =
      existing.id.startsWith('itn-') ||
      existing.sourceType === 'activity' ||
      existing.sourceType === 'general_cost' ||
      existing.sourceType === 'tour_guide';
    if (
      isAutoSynced &&
      !desiredBookingsMap.has(existing.id) &&
      existing.whatsappReminderStatus !== 'Sent'
    ) {
      toDeleteIds.push(existing.id);
    }
  }

  const deleteSet = new Set(toDeleteIds);
  const nextMap = new Map<string, SupplierBooking>();
  for (const b of existingBookings) {
    if (!deleteSet.has(b.id)) {
      nextMap.set(b.id, b);
    }
  }
  for (const b of toUpsert) {
    nextMap.set(b.id, b);
  }

  return {
    toUpsert,
    toDeleteIds,
    nextBookingsSnapshot: Array.from(nextMap.values()),
  };
}

export function reconcileAllItinerariesToBookings(
  itineraries: Itinerary[],
  existingBookings: SupplierBooking[]
): {
  toUpsert: SupplierBooking[];
  toDeleteIds: string[];
  nextBookingsSnapshot: SupplierBooking[];
} {
  let workingBookings = [...existingBookings];
  const allToUpsert: SupplierBooking[] = [];
  const allToDeleteIds: string[] = [];

  for (const trip of itineraries) {
    const plan = computeItineraryBookingSyncPlan(trip, workingBookings);
    if (plan.toUpsert.length > 0 || plan.toDeleteIds.length > 0) {
      allToUpsert.push(...plan.toUpsert);
      allToDeleteIds.push(...plan.toDeleteIds);
      workingBookings = plan.nextBookingsSnapshot;
    }
  }

  return {
    toUpsert: allToUpsert,
    toDeleteIds: allToDeleteIds,
    nextBookingsSnapshot: workingBookings,
  };
}
