import {
  HotelInfo,
  Itinerary,
  ItineraryFeedbackSurveyResponse,
} from '../types';
import {
  sortActivitiesChronologically,
  sortDaysChronologically,
} from './itinerarySortUtils';

export interface SurveyActivityPrompt {
  itemId: string;
  dayId: string;
  dayNumber: number;
  date: string;
  title: string;
  timeSlot: string;
}

export interface SurveyHotelPrompt {
  itemId: string;
  hotelName: string;
  nights: number[];
  nightsLabel: string;
}

export interface SurveyDefinition {
  activities: SurveyActivityPrompt[];
  guideName: string;
  driverName: string;
  hotels: SurveyHotelPrompt[];
}

export interface AggregatedRatingStats {
  itemId: string;
  label: string;
  subtitle?: string;
  count: number;
  average: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

/**
 * Formats an array of sorted night numbers into a compact human label,
 * e.g. [1, 2, 3] -> "Nights 1–3", [1, 4] -> "Nights 1, 4", [2] -> "Night 2".
 */
function formatNightsLabel(nights: number[]): string {
  if (nights.length === 0) return '';
  const uniqueSorted = Array.from(new Set(nights)).sort((a, b) => a - b);
  if (uniqueSorted.length === 1) return `Night ${uniqueSorted[0]}`;

  const ranges: string[] = [];
  let start = uniqueSorted[0];
  let prev = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i++) {
    const curr = uniqueSorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return `Nights ${ranges.join(', ')}`;
}

/**
 * Extracts the exact structured survey items from an itinerary in required order:
 * 1. Activities ticked with includeInFeedbackSurvey === true (chronological)
 * 2. Guide
 * 3. Driver
 * 4. Each unique hotel stayed at across the itinerary days (chronological stay order)
 */
export function buildSurveyDefinition(
  trip: Itinerary,
  hotels: HotelInfo[]
): SurveyDefinition {
  const sortedDays = sortDaysChronologically(trip.days || []);
  const activities: SurveyActivityPrompt[] = [];

  for (const day of sortedDays) {
    const sortedActs = sortActivitiesChronologically(day.activities || []);
    for (const act of sortedActs) {
      if (act.includeInFeedbackSurvey) {
        activities.push({
          itemId: act.id,
          dayId: day.id,
          dayNumber: day.dayNumber,
          date: day.date,
          title: act.title,
          timeSlot: act.timeSlot || `${act.startTime} - ${act.endTime}`,
        });
      }
    }
  }

  // Deduplicate hotels stayed at in chronological order of first night
  const hotelOrder: string[] = [];
  const hotelMap = new Map<
    string,
    { itemId: string; hotelName: string; nights: number[] }
  >();

  const registerHotelNight = (
    rawId: string | undefined,
    rawName: string | undefined,
    dayNumber: number
  ) => {
    const lookedUp = rawId ? hotels.find((h) => h.id === rawId) : undefined;
    const resolvedName = (rawName || lookedUp?.name || '').trim();
    if (!resolvedName) return;

    const normalizedKey = resolvedName.toLowerCase().replace(/\s+/g, ' ');
    const existing = hotelMap.get(normalizedKey);
    if (existing) {
      if (!existing.nights.includes(dayNumber)) {
        existing.nights.push(dayNumber);
      }
    } else {
      const slug = normalizedKey
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      const itemId = rawId?.trim() || `hotel-${slug || hotelOrder.length + 1}`;
      hotelOrder.push(normalizedKey);
      hotelMap.set(normalizedKey, {
        itemId,
        hotelName: resolvedName,
        nights: [dayNumber],
      });
    }
  };

  for (const day of sortedDays) {
    if (day.hotelStays && day.hotelStays.length > 0) {
      for (const stay of day.hotelStays) {
        registerHotelNight(stay.hotelId, stay.hotelName, day.dayNumber);
      }
    } else if (day.hotelName?.trim() || day.hotelId) {
      registerHotelNight(day.hotelId, day.hotelName, day.dayNumber);
    }
  }

  const surveyHotels: SurveyHotelPrompt[] = hotelOrder.map((key) => {
    const entry = hotelMap.get(key)!;
    return {
      itemId: entry.itemId,
      hotelName: entry.hotelName,
      nights: entry.nights,
      nightsLabel: formatNightsLabel(entry.nights),
    };
  });

  return {
    activities,
    guideName: (trip.guideName || '').trim(),
    driverName: (trip.driverName || '').trim(),
    hotels: surveyHotels,
  };
}

function createEmptyDistribution(): Record<1 | 2 | 3 | 4 | 5, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

function addRatingToBucket(
  dist: Record<1 | 2 | 3 | 4 | 5, number>,
  rating: number
) {
  const clamped = Math.max(1, Math.min(5, Math.round(rating))) as
    | 1
    | 2
    | 3
    | 4
    | 5;
  dist[clamped] = (dist[clamped] || 0) + 1;
}

export interface AggregatedSurveyResults {
  totalResponses: number;
  overallAverage: number;
  totalRatingsCount: number;
  activities: AggregatedRatingStats[];
  guide: AggregatedRatingStats;
  driver: AggregatedRatingStats;
  hotels: AggregatedRatingStats[];
}

export function aggregateSurveyResults(
  responses: ItineraryFeedbackSurveyResponse[],
  definition: SurveyDefinition
): AggregatedSurveyResults {
  let grandSum = 0;
  let grandCount = 0;

  // Activities aggregation (preserve current itinerary order first, then any historically rated activities)
  const actMap = new Map<
    string,
    {
      itemId: string;
      label: string;
      subtitle?: string;
      sum: number;
      count: number;
      distribution: Record<1 | 2 | 3 | 4 | 5, number>;
    }
  >();

  for (const act of definition.activities) {
    actMap.set(act.itemId, {
      itemId: act.itemId,
      label: act.title,
      subtitle: `Day ${act.dayNumber}`,
      sum: 0,
      count: 0,
      distribution: createEmptyDistribution(),
    });
  }

  // Hotels aggregation
  const hotelMap = new Map<
    string,
    {
      itemId: string;
      label: string;
      subtitle?: string;
      sum: number;
      count: number;
      distribution: Record<1 | 2 | 3 | 4 | 5, number>;
    }
  >();

  for (const h of definition.hotels) {
    hotelMap.set(h.itemId, {
      itemId: h.itemId,
      label: h.hotelName,
      subtitle: h.nightsLabel,
      sum: 0,
      count: 0,
      distribution: createEmptyDistribution(),
    });
  }

  // Guide & Driver
  let guideSum = 0;
  let guideCount = 0;
  const guideDist = createEmptyDistribution();

  let driverSum = 0;
  let driverCount = 0;
  const driverDist = createEmptyDistribution();

  for (const res of responses) {
    for (const item of res.activityRatings || []) {
      if (typeof item.rating !== 'number' || item.rating < 1 || item.rating > 5)
        continue;
      let bucket = actMap.get(item.itemId);
      if (!bucket) {
        bucket = {
          itemId: item.itemId,
          label: item.label,
          subtitle: item.dayNumber ? `Day ${item.dayNumber}` : undefined,
          sum: 0,
          count: 0,
          distribution: createEmptyDistribution(),
        };
        actMap.set(item.itemId, bucket);
      }
      bucket.sum += item.rating;
      bucket.count += 1;
      addRatingToBucket(bucket.distribution, item.rating);
      grandSum += item.rating;
      grandCount += 1;
    }

    if (
      typeof res.guideRating === 'number' &&
      res.guideRating >= 1 &&
      res.guideRating <= 5
    ) {
      guideSum += res.guideRating;
      guideCount += 1;
      addRatingToBucket(guideDist, res.guideRating);
      grandSum += res.guideRating;
      grandCount += 1;
    }

    if (
      typeof res.driverRating === 'number' &&
      res.driverRating >= 1 &&
      res.driverRating <= 5
    ) {
      driverSum += res.driverRating;
      driverCount += 1;
      addRatingToBucket(driverDist, res.driverRating);
      grandSum += res.driverRating;
      grandCount += 1;
    }

    for (const item of res.hotelRatings || []) {
      if (typeof item.rating !== 'number' || item.rating < 1 || item.rating > 5)
        continue;
      // Match by itemId OR case-insensitive hotel label
      let bucket = hotelMap.get(item.itemId);
      if (!bucket) {
        const lowerLabel = item.label.trim().toLowerCase();
        for (const candidate of hotelMap.values()) {
          if (candidate.label.trim().toLowerCase() === lowerLabel) {
            bucket = candidate;
            break;
          }
        }
      }
      if (!bucket) {
        bucket = {
          itemId: item.itemId,
          label: item.label,
          sum: 0,
          count: 0,
          distribution: createEmptyDistribution(),
        };
        hotelMap.set(item.itemId, bucket);
      }
      bucket.sum += item.rating;
      bucket.count += 1;
      addRatingToBucket(bucket.distribution, item.rating);
      grandSum += item.rating;
      grandCount += 1;
    }
  }

  return {
    totalResponses: responses.length,
    overallAverage: grandCount > 0 ? grandSum / grandCount : 0,
    totalRatingsCount: grandCount,
    activities: Array.from(actMap.values()).map((b) => ({
      itemId: b.itemId,
      label: b.label,
      subtitle: b.subtitle,
      count: b.count,
      average: b.count > 0 ? b.sum / b.count : 0,
      distribution: b.distribution,
    })),
    guide: {
      itemId: 'guide',
      label: definition.guideName ? `Your Guide (${definition.guideName})` : 'Your Guide',
      count: guideCount,
      average: guideCount > 0 ? guideSum / guideCount : 0,
      distribution: guideDist,
    },
    driver: {
      itemId: 'driver',
      label: definition.driverName ? `Your Driver (${definition.driverName})` : 'Your Driver',
      count: driverCount,
      average: driverCount > 0 ? driverSum / driverCount : 0,
      distribution: driverDist,
    },
    hotels: Array.from(hotelMap.values()).map((b) => ({
      itemId: b.itemId,
      label: b.label,
      subtitle: b.subtitle,
      count: b.count,
      average: b.count > 0 ? b.sum / b.count : 0,
      distribution: b.distribution,
    })),
  };
}

export function buildLiveSurveyUrl(tripId: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'survey');
  url.searchParams.set('trip', tripId);
  return url.toString();
}
