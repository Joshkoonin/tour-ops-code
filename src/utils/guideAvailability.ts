import { ConflictNotice, Itinerary, Supplier, SupplierBooking } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value?: string): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function computeEndDateFromDuration(startDate: string, daysCount: number): string {
  if (!isValidIsoDate(startDate)) return startDate;
  const safeDays = Math.max(1, Math.min(365, Math.floor(Number(daysCount) || 1)));
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  return new Date(startMs + (safeDays - 1) * DAY_MS).toISOString().slice(0, 10);
}

export function enumerateDateRange(startDate?: string, endDate?: string): string[] {
  if (!isValidIsoDate(startDate)) {
    return isValidIsoDate(endDate) ? [endDate] : [];
  }
  const effectiveEnd = isValidIsoDate(endDate) && endDate >= startDate ? endDate : startDate;
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${effectiveEnd}T00:00:00Z`);
  const count = Math.min(365, Math.floor((endMs - startMs) / DAY_MS) + 1);
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(new Date(startMs + i * DAY_MS).toISOString().slice(0, 10));
  }
  return dates;
}

function normalizeGuideMatchName(raw?: string): string {
  if (!raw) return '';
  return raw
    .split(/[—(]/)[0]
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Resolves the dedicated guide supplier ID for an itinerary.
 * Prefers explicit `trip.guideSupplierId`, falling back cleanly to matching legacy `trip.guideName`.
 */
export function resolveTripGuideSupplierId(
  trip: Itinerary,
  suppliers: Supplier[]
): string | undefined {
  if (trip.guideSupplierId) {
    return trip.guideSupplierId;
  }
  const rawName = trip.guideName?.trim();
  if (!rawName) return undefined;

  const exactNorm = rawName.toLowerCase();
  const baseNorm = normalizeGuideMatchName(rawName);
  const candidates = suppliers.filter((s) => s.category === 'Guide');
  const pool = candidates.length > 0 ? candidates : suppliers;

  const exactMatch = pool.find((s) => s.name.trim().toLowerCase() === exactNorm);
  if (exactMatch) return exactMatch.id;

  if (baseNorm.length >= 3) {
    const partialMatch = pool.find((s) => {
      const sBase = normalizeGuideMatchName(s.name);
      return (
        sBase === baseNorm ||
        s.name.toLowerCase().startsWith(baseNorm) ||
        baseNorm.startsWith(sBase)
      );
    });
    if (partialMatch) return partialMatch.id;
  }

  return undefined;
}

export function getGuideSortedSuppliers(suppliers: Supplier[]): Supplier[] {
  return [...suppliers].sort((a, b) => {
    const aIsGuide = a.category === 'Guide' ? 0 : a.isLoneProvider ? 1 : 2;
    const bIsGuide = b.category === 'Guide' ? 0 : b.isLoneProvider ? 1 : 2;
    if (aIsGuide !== bIsGuide) return aIsGuide - bIsGuide;
    return a.name.localeCompare(b.name);
  });
}

export interface SupplierCommitmentRecord {
  id: string;
  supplierId: string;
  tripId: string;
  tripCode: string;
  tripTitle: string;
  source: 'tour_guide' | 'activity' | 'general_cost' | 'supplier_booking';
  startDate: string;
  endDate: string;
  dates: string[];
  description: string;
  status: string;
  bookingId?: string;
  activityId?: string;
}

export interface CommitmentFilterOptions {
  excludeTripId?: string;
  excludeBookingId?: string;
  excludeActivityId?: string;
}

export function getSupplierCommitments(
  supplierId: string,
  itineraries: Itinerary[],
  supplierBookings: SupplierBooking[],
  suppliers: Supplier[],
  options: CommitmentFilterOptions = {}
): SupplierCommitmentRecord[] {
  if (!supplierId) return [];

  const records: SupplierCommitmentRecord[] = [];
  const tripsById = new Map<string, Itinerary>(itineraries.map((t) => [t.id, t]));

  const cancelledBookingKeys = new Set<string>();
  for (const b of supplierBookings) {
    if (b.supplierId === supplierId && b.status === 'Cancelled' && b.tripId && b.date) {
      cancelledBookingKeys.add(`${b.tripId}::${b.date}`);
    }
  }

  for (const trip of itineraries) {
    if (trip.status === 'Cancelled') continue;
    if (options.excludeTripId && trip.id === options.excludeTripId) continue;

    const tripLabel = trip.tourName || trip.title || trip.code;
    const effectiveGuideId = resolveTripGuideSupplierId(trip, suppliers);

    // 1. Tour-level Dedicated Guide Appointment covers the entire tour span
    if (effectiveGuideId === supplierId) {
      const spanSet = new Set<string>(enumerateDateRange(trip.startDate, trip.endDate));
      for (const day of trip.days || []) {
        if (isValidIsoDate(day.date)) spanSet.add(day.date);
      }
      const dates = Array.from(spanSet).sort();
      if (dates.length > 0) {
        records.push({
          id: `guide-${trip.id}-${supplierId}`,
          supplierId,
          tripId: trip.id,
          tripCode: trip.code,
          tripTitle: tripLabel,
          source: 'tour_guide',
          startDate: dates[0],
          endDate: dates[dates.length - 1],
          dates,
          description: `Appointed Dedicated Guide for ${trip.code} (${tripLabel})`,
          status: trip.status,
        });
      }
    }

    // 2. Day-level Activities
    for (const day of trip.days || []) {
      if (!isValidIsoDate(day.date)) continue;
      for (const act of day.activities || []) {
        if (act.supplierId !== supplierId) continue;
        if (options.excludeActivityId && act.id === options.excludeActivityId) continue;
        if ((act.bookingStatus || '').toLowerCase() === 'cancelled') continue;
        if (cancelledBookingKeys.has(`${trip.id}::${day.date}`)) continue;

        records.push({
          id: `act-${trip.id}-${act.id}`,
          supplierId,
          tripId: trip.id,
          tripCode: trip.code,
          tripTitle: tripLabel,
          source: 'activity',
          startDate: day.date,
          endDate: day.date,
          dates: [day.date],
          description: act.title || 'Itinerary Activity',
          status: act.bookingStatus || 'Scheduled',
          activityId: act.id,
        });
      }
    }

    // 3. Whole-tour General Projected Costs
    for (const item of trip.generalProjectedCosts || []) {
      if (item.supplierId !== supplierId) continue;
      const dates = enumerateDateRange(trip.startDate, trip.endDate);
      if (dates.length > 0) {
        records.push({
          id: `gpc-${trip.id}-${item.id}`,
          supplierId,
          tripId: trip.id,
          tripCode: trip.code,
          tripTitle: tripLabel,
          source: 'general_cost',
          startDate: dates[0],
          endDate: dates[dates.length - 1],
          dates,
          description: item.title || 'Tour-Wide Projected Cost',
          status: trip.status,
        });
      }
    }
  }

  // 4. Direct / Synced Supplier Bookings
  for (const booking of supplierBookings) {
    if (booking.supplierId !== supplierId) continue;
    if (booking.status === 'Cancelled') continue;
    if (options.excludeBookingId && booking.id === options.excludeBookingId) continue;
    if (options.excludeTripId && booking.tripId === options.excludeTripId) continue;
    if (!isValidIsoDate(booking.date)) continue;

    const parentTrip = booking.tripId ? tripsById.get(booking.tripId) : undefined;
    if (parentTrip?.status === 'Cancelled') continue;

    // Avoid duplicating an activity/tour_guide booking if already represented for this trip+date
    const alreadyRepresented = records.some(
      (r) => r.tripId === booking.tripId && r.dates.includes(booking.date)
    );
    if (alreadyRepresented) continue;

    records.push({
      id: `booking-${booking.id}`,
      supplierId,
      tripId: booking.tripId,
      tripCode: parentTrip?.code || booking.sourceItineraryCode || 'Booking',
      tripTitle: parentTrip?.tourName || parentTrip?.title || 'Booked Engagement',
      source: 'supplier_booking',
      startDate: booking.date,
      endDate: booking.date,
      dates: [booking.date],
      description: booking.serviceDescription || 'Supplier Booking',
      status: booking.status,
      bookingId: booking.id,
    });
  }

  return records.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export interface SupplierBlockCheckParams {
  supplierId?: string;
  startDate?: string;
  endDate?: string;
  mode?: 'guide' | 'booking';
  suppliers: Supplier[];
  itineraries: Itinerary[];
  supplierBookings: SupplierBooking[];
  excludeTripId?: string;
  excludeBookingId?: string;
  excludeActivityId?: string;
}

export interface SupplierBlockCheckResult {
  isBlocked: boolean;
  isExclusiveResource: boolean;
  supplier?: Supplier;
  reason: string | null;
  overlappingDates: string[];
  conflictingTripCodes: string[];
  conflicts: Array<{
    commitment: SupplierCommitmentRecord;
    overlappingDates: string[];
  }>;
}

export function checkSupplierBlockedForDates({
  supplierId,
  startDate,
  endDate,
  mode = 'booking',
  suppliers,
  itineraries,
  supplierBookings,
  excludeTripId,
  excludeBookingId,
  excludeActivityId,
}: SupplierBlockCheckParams): SupplierBlockCheckResult {
  if (!supplierId || !isValidIsoDate(startDate)) {
    return {
      isBlocked: false,
      isExclusiveResource: false,
      reason: null,
      overlappingDates: [],
      conflictingTripCodes: [],
      conflicts: [],
    };
  }

  const supplier = suppliers.find((s) => s.id === supplierId);
  const targetDates = enumerateDateRange(startDate, endDate || startDate);
  const targetSet = new Set(targetDates);

  const commitments = getSupplierCommitments(
    supplierId,
    itineraries,
    supplierBookings,
    suppliers,
    { excludeTripId, excludeBookingId, excludeActivityId }
  );

  const rawConflicts: Array<{
    commitment: SupplierCommitmentRecord;
    overlappingDates: string[];
  }> = [];

  for (const commitment of commitments) {
    const overlap = commitment.dates.filter((d) => targetSet.has(d));
    if (overlap.length > 0) {
      rawConflicts.push({ commitment, overlappingDates: overlap });
    }
  }

  // Exclusive enforcement:
  // - Appointing a guide to a tour ('guide' mode) ALWAYS requires exclusive dates.
  // - A Guide supplier, a Lone Provider, or any supplier already appointed as another tour's Dedicated Guide is blocked.
  const isGuideOrLone =
    Boolean(supplier?.category === 'Guide') ||
    Boolean(supplier?.isLoneProvider) ||
    rawConflicts.some((c) => c.commitment.source === 'tour_guide');

  const isExclusiveResource = mode === 'guide' || isGuideOrLone;

  if (!isExclusiveResource || rawConflicts.length === 0) {
    return {
      isBlocked: false,
      isExclusiveResource,
      supplier,
      reason: null,
      overlappingDates: [],
      conflictingTripCodes: [],
      conflicts: [],
    };
  }

  const overlapDateSet = new Set<string>();
  const tripCodeSet = new Set<string>();
  rawConflicts.forEach((c) => {
    c.overlappingDates.forEach((d) => overlapDateSet.add(d));
    tripCodeSet.add(c.commitment.tripCode);
  });

  const primary = rawConflicts[0];
  const dateSummary =
    primary.overlappingDates.length === 1
      ? primary.overlappingDates[0]
      : `${primary.overlappingDates[0]} to ${primary.overlappingDates[primary.overlappingDates.length - 1]}`;

  const supplierLabel = supplier?.name || 'This supplier';
  const roleLabel =
    primary.commitment.source === 'tour_guide'
      ? `is already appointed as guide on ${primary.commitment.tripCode} (${primary.commitment.startDate} to ${primary.commitment.endDate})`
      : `is already booked on ${dateSummary} for ${primary.commitment.tripCode} ("${primary.commitment.description}")`;

  return {
    isBlocked: true,
    isExclusiveResource: true,
    supplier,
    reason: `BLOCKED: ${supplierLabel} ${roleLabel} and cannot be promised to another client on overlapping dates (${Array.from(overlapDateSet).sort().join(', ')}).`,
    overlappingDates: Array.from(overlapDateSet).sort(),
    conflictingTripCodes: Array.from(tripCodeSet),
    conflicts: rawConflicts,
  };
}

export function formatShortBlockLabel(check: SupplierBlockCheckResult): string {
  if (!check.isBlocked || check.conflicts.length === 0) return '';
  const first = check.conflicts[0].commitment;
  return `BLOCKED — Booked on ${first.tripCode} (${first.startDate}${first.endDate !== first.startDate ? `..${first.endDate}` : ''})`;
}

/**
 * Global clash engine for AppContext so both Tour-Guide spans and Lone-Provider activities
 * appear inside the system Conflict Center.
 */
export function detectAllGlobalClashes(
  itineraries: Itinerary[],
  supplierBookings: SupplierBooking[],
  suppliers: Supplier[]
): ConflictNotice[] {
  const detected: ConflictNotice[] = [];
  const seenConflictKeys = new Set<string>();

  for (const supplier of suppliers) {
    const commitments = getSupplierCommitments(
      supplier.id,
      itineraries,
      supplierBookings,
      suppliers
    );

    if (commitments.length < 2) continue;

    // Check pairs across different trips
    for (let i = 0; i < commitments.length; i++) {
      for (let j = i + 1; j < commitments.length; j++) {
        const c1 = commitments[i];
        const c2 = commitments[j];
        if (c1.tripId === c2.tripId) continue;

        const isExclusive =
          supplier.isLoneProvider ||
          supplier.category === 'Guide' ||
          c1.source === 'tour_guide' ||
          c2.source === 'tour_guide';

        if (!isExclusive) continue;

        const c2Dates = new Set(c2.dates);
        const overlap = c1.dates.filter((d) => c2Dates.has(d));
        if (overlap.length === 0) continue;

        const firstOverlapDate = overlap[0];
        const sortedTrips = [c1.tripId, c2.tripId].sort();
        const conflictKey = `exclusive-conflict-${supplier.id}-${firstOverlapDate}-${sortedTrips[0]}-${sortedTrips[1]}`;
        if (seenConflictKeys.has(conflictKey)) continue;
        seenConflictKeys.add(conflictKey);

        const isGuideClash =
          supplier.category === 'Guide' ||
          c1.source === 'tour_guide' ||
          c2.source === 'tour_guide';

        const overlapLabel =
          overlap.length === 1
            ? overlap[0]
            : `${overlap[0]} to ${overlap[overlap.length - 1]} (${overlap.length} days)`;

        detected.push({
          id: conflictKey,
          severity: 'CRITICAL',
          type: 'LONE_PROVIDER_DOUBLE_BOOKING',
          title: isGuideClash
            ? `Guide Double Booking: ${supplier.name}`
            : `Lone Provider Double Booking: ${supplier.name}`,
          description: `"${supplier.name}" is committed on ${overlapLabel} for both ${c1.tripCode} (${c1.description}) and ${c2.tripCode} (${c2.description}).`,
          tripId1: c1.tripId,
          tripCode1: c1.tripCode,
          tripId2: c2.tripId,
          tripCode2: c2.tripCode,
          date: firstOverlapDate,
          supplierId: supplier.id,
          supplierName: supplier.name,
          resolutionHint: isGuideClash
            ? 'Unassign or replace the guide on one of the overlapping tours.'
            : 'Reassign one trip to an alternative supplier.',
        });
      }
    }
  }

  return detected;
}
