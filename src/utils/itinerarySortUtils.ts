import { ItineraryActivity, ItineraryDay } from '../types';

/**
 * Parses a clock string such as "07:30", "7:30", "14:00", "7:30 AM", or "1:30 PM"
 * into numeric minutes since midnight (0–1439). Returns null if unparseable.
 */
export function parseActivityTimeMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const cleaned = timeStr.trim();
  if (!cleaned) return null;

  const match = cleaned.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s*(am|pm))?$/i);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.toLowerCase();

  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return hours * 60 + minutes;
}

function splitTimeSlot(timeSlot?: string | null): [string, string] {
  if (!timeSlot) return ['', ''];
  const parts = timeSlot.split(/\s*(?:[-–—]|\bto\b)\s*/i);
  return [parts[0]?.trim() || '', parts[1]?.trim() || ''];
}

export function getActivityStartMinutes(
  act: Pick<ItineraryActivity, 'startTime' | 'timeSlot'>
): number {
  const fromStart = parseActivityTimeMinutes(act.startTime);
  if (fromStart !== null) return fromStart;

  const [slotStart] = splitTimeSlot(act.timeSlot);
  const fromSlot = parseActivityTimeMinutes(slotStart);
  if (fromSlot !== null) return fromSlot;

  return Number.MAX_SAFE_INTEGER;
}

export function getActivityEndMinutes(
  act: Pick<ItineraryActivity, 'endTime' | 'timeSlot'>
): number {
  const fromEnd = parseActivityTimeMinutes(act.endTime);
  if (fromEnd !== null) return fromEnd;

  const [, slotEnd] = splitTimeSlot(act.timeSlot);
  const fromSlot = parseActivityTimeMinutes(slotEnd);
  if (fromSlot !== null) return fromSlot;

  return Number.MAX_SAFE_INTEGER;
}

/**
 * Returns a new array of activities sorted chronologically by start time,
 * then end time, preserving relative order for exact ties.
 */
export function sortActivitiesChronologically(
  activities?: ItineraryActivity[] | null
): ItineraryActivity[] {
  if (!Array.isArray(activities) || activities.length <= 1) {
    return Array.isArray(activities) ? [...activities] : [];
  }

  return [...activities].sort((a, b) => {
    const startDiff = getActivityStartMinutes(a) - getActivityStartMinutes(b);
    if (startDiff !== 0) return startDiff;

    const endDiff = getActivityEndMinutes(a) - getActivityEndMinutes(b);
    if (endDiff !== 0) return endDiff;

    return 0;
  });
}

/**
 * Returns a new array of itinerary days ordered by dayNumber (ascending),
 * falling back to ISO date when dayNumber is equal or missing.
 */
export function sortDaysChronologically(days?: ItineraryDay[] | null): ItineraryDay[] {
  if (!Array.isArray(days) || days.length <= 1) {
    return Array.isArray(days) ? [...days] : [];
  }

  return [...days].sort((a, b) => {
    const numA = typeof a.dayNumber === 'number' ? a.dayNumber : Number.MAX_SAFE_INTEGER;
    const numB = typeof b.dayNumber === 'number' ? b.dayNumber : Number.MAX_SAFE_INTEGER;
    if (numA !== numB) return numA - numB;

    return (a.date || '').localeCompare(b.date || '');
  });
}

/**
 * Formats an activity's displayed time range using authoritative startTime/endTime
 * so moved or edited activities never display a stale timeSlot string.
 */
export function formatActivityTimeDisplay(
  act: Pick<ItineraryActivity, 'startTime' | 'endTime' | 'timeSlot'>
): string {
  const start = act.startTime?.trim() || '';
  const end = act.endTime?.trim() || '';
  if (start && end) return `${start} - ${end}`;
  if (act.timeSlot?.trim()) return act.timeSlot.trim();
  return start || end;
}
