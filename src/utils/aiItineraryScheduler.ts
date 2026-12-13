import {
  AiDesignedActivity,
  AiDesignedDay,
  AiSchedulingRules,
  DayTemplate,
  Itinerary,
  StayCityBlock,
  Supplier,
  SupplierBooking,
  TemplateActivityPositionRule,
  TemplateDayActivity,
} from '../types';
import {
  checkSupplierBlockedForDates,
  computeEndDateFromDuration,
  enumerateDateRange,
  isValidIsoDate,
} from './guideAvailability';

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const ACTIVITY_POSITION_RULE_OPTIONS: Array<{
  value: TemplateActivityPositionRule;
  label: string;
  shortLabel: string;
}> = [
  { value: 'none', label: 'None (Flexible Order)', shortLabel: '' },
  { value: 'must_be_first', label: 'Must be First Activity', shortLabel: 'First Activity' },
  { value: 'before_lunch', label: 'Must be Before Lunch', shortLabel: 'Before Lunch' },
  { value: 'middle_of_day', label: 'Must be in Middle of Day', shortLabel: 'Middle of Day' },
  { value: 'after_lunch', label: 'Must be After Lunch', shortLabel: 'After Lunch' },
  { value: 'must_be_last', label: 'Must be Last Activity', shortLabel: 'Last Activity' },
];

export function getActivityPositionRuleLabel(rule?: TemplateActivityPositionRule): string {
  if (!rule || rule === 'none') return '';
  return ACTIVITY_POSITION_RULE_OPTIONS.find((o) => o.value === rule)?.shortLabel || '';
}

export const DEFAULT_AI_SCHEDULING_RULES: AiSchedulingRules = {
  enforceWeekdayRules: true,
  enforceStayLocationRules: true,
  globalDisallowedWeekdays: [],
  excludeJewishIsraeliHolidaysGlobally: false,
  avoidAllLoneProviderClashes: true,
  autoRearrangeDaysToAvoidClashes: true,
  enforceLunchRule: true,
  lunchWindowStart: '12:30',
  lunchWindowEnd: '14:00',
  lunchDurationMinutes: 60,
  lunchDefaultTitle: 'Curated Local Luncheon',
  lunchDefaultLocation: '',
  minGapMinutesBetweenActivities: 30,
  dayStartTime: '09:00',
  dayEndTime: '18:30',
  generalTourInstructions: '',
  stayCityPlan: [],
  customPromptRules: '',
};

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  single: 1,
  one: 1,
  two: 2,
  couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
};

function parseCountToken(token: string): number {
  const lower = token.trim().toLowerCase();
  if (NUMBER_WORDS[lower]) return NUMBER_WORDS[lower];
  const n = parseInt(lower, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(30, n) : 1;
}

function cleanParsedCityName(raw: string): string {
  return raw
    .replace(/\b(one of which.*|including.*|with.*|and spend.*|then.*)$/i, '')
    .replace(/[.,;!?()]+$/g, '')
    .trim();
}

/**
 * Parses natural-language instructions such as:
 * "Spend two nights in Tel Aviv, spend 5 nights in Jerusalem, one of which is shabbat and one of which is saturday night"
 */
export function parseGeneralTourInstructions(text: string): StayCityBlock[] {
  if (!text || !text.trim()) return [];

  const blocks: StayCityBlock[] = [];
  // Split into clauses while keeping punctuation awareness so "Jerusalem, one of which is shabbat" stays linked to Jerusalem
  const rawClauses = text
    .split(
      /(?:[\n;.]+|\bthen\b|\bfollowed by\b|\band\s+(?=(?:spend|stay)\b)|(?:,|and)\s*(?=(?:spend|stay)\b)|(?:,|\band)\s+(?=(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|a|an|single)\s+nights?\b))/i
    )
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of rawClauses) {
    // Pattern A: "spend two nights in Tel Aviv..." or "5 nights at Jerusalem..."
    const matchNightsInCity = clause.match(
      /(?:spend|stay)?\s*\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|a|an|single)\b\s+nights?\s+(?:in|at)?\s*([a-zA-Z][a-zA-Z\s'-]{1,40}?)(?=\s*(?:,|including|with|which|one of which|where|and\s+(?:one|a|shabbat|saturday)|$))/i
    );
    // Pattern B: "Jerusalem (5 nights)" or "Tel Aviv 2 nights"
    const matchCityThenNights = !matchNightsInCity
      ? clause.match(
          /\b([A-Z][a-zA-Z\s'-]{1,30}?)\s*(?:\(|for|-|:)?\s*\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b\s+nights?\b/i
        )
      : null;

    const hasShabbat = /\b(shabbat|shabbos|sabbath|friday\s+night)\b/i.test(clause);
    const hasSaturdayNight = /\b(saturday\s+night|sat\s+night|motzei\s+shabbat|motzash)\b/i.test(clause);

    if (matchNightsInCity) {
      const nights = parseCountToken(matchNightsInCity[1]);
      const city = cleanParsedCityName(matchNightsInCity[2]);
      if (city) {
        blocks.push({
          id: `stay-${Date.now()}-${blocks.length + 1}-${Math.floor(Math.random() * 1000)}`,
          city,
          nights,
          mustIncludeShabbat: hasShabbat,
          mustIncludeSaturdayNight: hasSaturdayNight,
        });
        continue;
      }
    } else if (matchCityThenNights) {
      const city = cleanParsedCityName(matchCityThenNights[1]);
      const nights = parseCountToken(matchCityThenNights[2]);
      if (city && !/^(spend|stay|day|tour)$/i.test(city)) {
        blocks.push({
          id: `stay-${Date.now()}-${blocks.length + 1}-${Math.floor(Math.random() * 1000)}`,
          city,
          nights,
          mustIncludeShabbat: hasShabbat,
          mustIncludeSaturdayNight: hasSaturdayNight,
        });
        continue;
      }
    }

    // Sub-clause modifier ("one of which is shabbat and one of which is saturday night") applies to latest block
    if (blocks.length > 0 && (hasShabbat || hasSaturdayNight)) {
      const latest = blocks[blocks.length - 1];
      if (hasShabbat) latest.mustIncludeShabbat = true;
      if (hasSaturdayNight) latest.mustIncludeSaturdayNight = true;
    }
  }

  return blocks;
}

export function doesStayMatchRule(
  dayStayCity: string | undefined,
  requiredStayLocation: string | undefined
): boolean {
  const req = (requiredStayLocation || '').trim().toLowerCase();
  if (!req) return true;
  const stay = (dayStayCity || '').trim().toLowerCase();
  if (!stay) return true; // No stay plan active; don't artificially reject
  if (stay === req || stay.includes(req) || req.includes(stay)) return true;

  // Common region aliases
  const normalize = (s: string) =>
    s
      .replace(/\bold city\b/g, '')
      .replace(/\bregion\b/g, '')
      .trim();
  const nReq = normalize(req);
  const nStay = normalize(stay);
  return Boolean(nReq && nStay && (nStay.includes(nReq) || nReq.includes(nStay)));
}

export interface StayDayAssignment {
  dayNumber: number;
  date: string;
  weekday: number;
  weekdayName: string;
  stayLocation?: string;
  preferredHotelName?: string;
  isShabbatNight: boolean;
  isSaturdayNight: boolean;
  isDepartureDay: boolean;
}

export interface StayPlanResult {
  assignments: StayDayAssignment[];
  usedBlocks: StayCityBlock[];
  wasReorderedForConstraints: boolean;
  stayWarnings: string[];
}

export function computeStayPlan(params: {
  startDate: string;
  daysCount: number;
  stayBlocks: StayCityBlock[];
}): StayPlanResult {
  const { startDate, daysCount, stayBlocks } = params;
  const safeDays = Math.max(1, Math.min(30, Math.floor(Number(daysCount) || 1)));
  const endDate = computeEndDateFromDuration(startDate, safeDays);
  const dates = enumerateDateRange(startDate, endDate);

  const validBlocks = (stayBlocks || []).filter((b) => b.city.trim() && b.nights > 0);
  if (validBlocks.length === 0) {
    return {
      assignments: dates.map((date, idx) => {
        const wd = getWeekdayNumber(date);
        return {
          dayNumber: idx + 1,
          date,
          weekday: wd,
          weekdayName: WEEKDAY_NAMES[wd],
          isShabbatNight: wd === 5,
          isSaturdayNight: wd === 6,
          isDepartureDay: idx === dates.length - 1,
        };
      }),
      usedBlocks: [],
      wasReorderedForConstraints: false,
      stayWarnings: [],
    };
  }

  const evaluateBlockOrder = (blocksOrder: StayCityBlock[]) => {
    const dayCity: Array<StayCityBlock | null> = new Array(dates.length).fill(null);
    let cursor = 0;
    for (const block of blocksOrder) {
      for (let n = 0; n < block.nights && cursor < dates.length; n++) {
        dayCity[cursor] = block;
        cursor++;
      }
    }
    const lastBlock = blocksOrder[blocksOrder.length - 1];
    // Remaining trailing day(s) (e.g. departure day after total nights) base in final city
    while (cursor < dates.length) {
      dayCity[cursor] = lastBlock || null;
      cursor++;
    }

    const warnings: string[] = [];
    let violationScore = 0;

    for (const block of blocksOrder) {
      const assignedIndices = dayCity
        .map((b, i) => (b?.id === block.id ? i : -1))
        .filter((i) => i >= 0);
      // Night indices are those up to sum(nights) (excluding pure departure day if extra)
      const hasFridayNight = assignedIndices.some((i) => getWeekdayNumber(dates[i]) === 5);
      const hasSaturdayNight = assignedIndices.some((i) => getWeekdayNumber(dates[i]) === 6);

      if (block.mustIncludeShabbat && !hasFridayNight) {
        violationScore += 100;
        warnings.push(
          `Stay block "${block.city}" (${block.nights} nights) requires Shabbat (Friday night), which did not fall inside its assigned dates.`
        );
      }
      if (block.mustIncludeSaturdayNight && !hasSaturdayNight) {
        violationScore += 100;
        warnings.push(
          `Stay block "${block.city}" (${block.nights} nights) requires Saturday night, which did not fall inside its assigned dates.`
        );
      }
    }

    return { dayCity, violationScore, warnings };
  };

  let bestOrder = [...validBlocks];
  let bestEval = evaluateBlockOrder(bestOrder);
  let wasReorderedForConstraints = false;

  // If current order violates Shabbat / Saturday night constraints, test permutations (for <= 6 blocks)
  if (bestEval.violationScore > 0 && validBlocks.length > 1 && validBlocks.length <= 6) {
    const permute = (arr: StayCityBlock[]): StayCityBlock[][] => {
      if (arr.length <= 1) return [arr];
      const out: StayCityBlock[][] = [];
      for (let i = 0; i < arr.length; i++) {
        const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
        for (const p of permute(rest)) {
          out.push([arr[i], ...p]);
        }
      }
      return out;
    };

    for (const candidateOrder of permute(validBlocks)) {
      const candEval = evaluateBlockOrder(candidateOrder);
      if (candEval.violationScore < bestEval.violationScore) {
        bestOrder = candidateOrder;
        bestEval = candEval;
        wasReorderedForConstraints = true;
      }
    }
  }

  const totalNights = bestOrder.reduce((sum, b) => sum + b.nights, 0);
  const assignments: StayDayAssignment[] = dates.map((date, idx) => {
    const wd = getWeekdayNumber(date);
    const block = bestEval.dayCity[idx];
    return {
      dayNumber: idx + 1,
      date,
      weekday: wd,
      weekdayName: WEEKDAY_NAMES[wd],
      stayLocation: block?.city,
      preferredHotelName: block?.preferredHotelName,
      isShabbatNight: wd === 5,
      isSaturdayNight: wd === 6,
      isDepartureDay: idx >= totalNights && idx === dates.length - 1,
    };
  });

  if (totalNights > dates.length) {
    bestEval.warnings.push(
      `Your stay instructions specify ${totalNights} overnight nights across cities, which exceeds the ${dates.length}-day trip duration.`
    );
  }

  return {
    assignments,
    usedBlocks: bestOrder,
    wasReorderedForConstraints,
    stayWarnings: bestEval.warnings,
  };
}

export function getWeekdayNumber(isoDate: string): number {
  if (!isValidIsoDate(isoDate)) return 0;
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export function timeToMinutes(hhmm?: string, fallbackMinutes = 9 * 60): number {
  if (!hhmm || typeof hhmm !== 'string') return fallbackMinutes;
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinutes;
  const h = Math.max(0, Math.min(23, Number(match[1])));
  const m = Math.max(0, Math.min(59, Number(match[2])));
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
}

let cachedHebrewFormatter: Intl.DateTimeFormat | null = null;

function getHebrewFormatter(): Intl.DateTimeFormat | null {
  if (cachedHebrewFormatter) return cachedHebrewFormatter;
  try {
    cachedHebrewFormatter = new Intl.DateTimeFormat('en-u-ca-hebrew', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return cachedHebrewFormatter;
  } catch {
    return null;
  }
}

/**
 * Detects major Jewish holidays (Yom Tov, Chol HaMoed, Purim, Tisha B'Av) and Israeli national holidays
 * (Yom HaShoah, Yom HaZikaron, Yom HaAtzmaut, Yom Yerushalayim) using the Hebrew calendar.
 * Does NOT match regular weekly Shabbat on its own.
 */
export function getJewishOrIsraeliHoliday(isoDate: string): string | null {
  if (!isValidIsoDate(isoDate)) return null;
  const formatter = getHebrewFormatter();
  if (!formatter) return null;

  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const wd = dt.getUTCDay();
  const parts = formatter.formatToParts(dt);
  const month = (parts.find((p) => p.type === 'month')?.value || '').trim().toLowerCase();
  const day = Number(parts.find((p) => p.type === 'day')?.value || 0);
  if (!month || !day) return null;

  if (month.startsWith('tishr')) {
    if (day === 1 || day === 2) return 'Rosh Hashanah';
    if (day === 10) return 'Yom Kippur';
    if (day === 15) return 'Sukkot (Day 1)';
    if (day >= 16 && day <= 21) return 'Sukkot (Chol HaMoed)';
    if (day === 22) return 'Shemini Atzeret / Simchat Torah';
  }

  // Only match Adar (non-leap) or Adar II (leap year), not Adar I
  if (month === 'adar' || month === 'adar ii') {
    if (day === 14) return 'Purim';
    if (day === 15) return 'Shushan Purim';
  }

  if (month === 'nisan') {
    if (day === 15) return 'Pesach (Day 1)';
    if (day >= 16 && day <= 20) return 'Pesach (Chol HaMoed)';
    if (day === 21) return 'Pesach (Day 7)';
    if (
      (day === 26 && wd === 4) ||
      (day === 27 && wd !== 5 && wd !== 0) ||
      (day === 28 && wd === 1)
    ) {
      return 'Yom HaShoah';
    }
  }

  if (month === 'iyar' || month === 'iyyar') {
    const wd5 = (wd + (5 - day) + 70) % 7;
    let zikaronDay = 4;
    let atzmautDay = 5;
    if (wd5 === 5) {
      zikaronDay = 3;
      atzmautDay = 4;
    } else if (wd5 === 6) {
      zikaronDay = 2;
      atzmautDay = 3;
    } else if (wd5 === 1) {
      zikaronDay = 5;
      atzmautDay = 6;
    }
    if (day === zikaronDay) return 'Yom HaZikaron';
    if (day === atzmautDay) return 'Yom HaAtzmaut';
    if (day === 28) return 'Yom Yerushalayim';
  }

  if (month === 'sivan' && day === 6) {
    return 'Shavuot';
  }

  if (month === 'av') {
    if ((day === 9 && wd !== 6) || (day === 10 && wd === 0)) {
      return "Tisha B'Av";
    }
  }

  return null;
}

export interface SupplierDateAvailability {
  supplierId: string;
  supplierName: string;
  isExclusive: boolean;
  blockedDates: Record<string, string>; // date -> short reason
}

export function buildSupplierAvailabilityMatrix(
  startDate: string,
  daysCount: number,
  suppliers: Supplier[],
  itineraries: Itinerary[],
  supplierBookings: SupplierBooking[],
  excludeTripId?: string
): SupplierDateAvailability[] {
  const endDate = computeEndDateFromDuration(startDate, daysCount);
  const dates = enumerateDateRange(startDate, endDate);

  return suppliers
    .filter((s) => s.isLoneProvider || s.category === 'Guide')
    .map((sup) => {
      const blockedDates: Record<string, string> = {};
      for (const date of dates) {
        const check = checkSupplierBlockedForDates({
          supplierId: sup.id,
          startDate: date,
          endDate: date,
          mode: 'booking',
          suppliers,
          itineraries,
          supplierBookings,
          excludeTripId,
        });
        if (check.isBlocked) {
          const tripSummary = check.conflictingTripCodes.join(', ') || 'Existing booking';
          blockedDates[date] = `Booked on ${tripSummary}`;
        }
      }
      return {
        supplierId: sup.id,
        supplierName: sup.name,
        isExclusive: true,
        blockedDates,
      };
    });
}

export function getExclusiveSupplierIdsForTemplate(
  template: DayTemplate,
  suppliers: Supplier[]
): string[] {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  const ids = new Set<string>();
  for (const act of template.activities || []) {
    if (!act.supplierId) continue;
    const sup = supplierMap.get(act.supplierId);
    if (sup && (sup.isLoneProvider || sup.category === 'Guide')) {
      ids.add(act.supplierId);
    }
  }
  return Array.from(ids);
}

export interface SolvedDaySlot {
  dayNumber: number;
  date: string;
  weekday: number;
  weekdayName: string;
  holidayName?: string | null;
  stayLocation?: string;
  preferredHotelName?: string;
  isShabbatNight?: boolean;
  isSaturdayNight?: boolean;
  template: DayTemplate | null;
  originalOrderIndex?: number;
  wasReordered: boolean;
  weekdayViolations: string[];
  holidayViolations: string[];
  stayLocationViolations: string[];
  positionViolations: string[];
  pairingViolations: string[];
  pairingNotice?: string;
  loneProviderConflicts: string[];
  placementReason: string;
}

export interface SolverPlanResult {
  dates: string[];
  slots: SolvedDaySlot[];
  stayPlan: StayPlanResult;
  hasUnresolvableConflicts: boolean;
  reorderingSummary: string[];
  unusedTemplatesNotice?: string;
}

export function solveTemplateDayAssignment(params: {
  startDate: string;
  daysCount: number;
  selectedTemplates: DayTemplate[];
  rules: AiSchedulingRules;
  suppliers: Supplier[];
  itineraries: Itinerary[];
  supplierBookings: SupplierBooking[];
  excludeTripId?: string;
}): SolverPlanResult {
  const {
    startDate,
    daysCount,
    selectedTemplates,
    rules,
    suppliers,
    itineraries,
    supplierBookings,
    excludeTripId,
  } = params;

  const safeDays = Math.max(1, Math.min(30, Math.floor(Number(daysCount) || 1)));
  const stayPlan = computeStayPlan({
    startDate,
    daysCount: safeDays,
    stayBlocks: rules.stayCityPlan || [],
  });
  const dates = stayPlan.assignments.map((a) => a.date);
  const matrix = buildSupplierAvailabilityMatrix(
    startDate,
    safeDays,
    suppliers,
    itineraries,
    supplierBookings,
    excludeTripId
  );
  const blockedMap = new Map<string, Record<string, string>>(
    matrix.map((m) => [m.supplierId, m.blockedDates])
  );
  const supplierById = new Map(suppliers.map((s) => [s.id, s]));

  // Cap templates to available tour days if user selected more than daysCount
  const templatesToPlace = selectedTemplates.slice(0, dates.length);
  const unusedTemplatesNotice =
    selectedTemplates.length > dates.length
      ? `${selectedTemplates.length - dates.length} extra template day(s) exceed the ${dates.length}-day trip duration and were omitted.`
      : undefined;

  // Represent items to assign across dates: templates [0..K-1] + (D - K) null placeholders
  const items: Array<{ template: DayTemplate | null; origIdx: number }> = templatesToPlace.map(
    (tpl, idx) => ({ template: tpl, origIdx: idx })
  );
  while (items.length < dates.length) {
    items.push({ template: null, origIdx: items.length });
  }

  const templateById = new Map(selectedTemplates.map((t) => [t.id, t]));

  const evaluatePlacement = (
    item: { template: DayTemplate | null; origIdx: number },
    dayIndex: number
  ): {
    cost: number;
    holidayName: string | null;
    weekdayViolations: string[];
    holidayViolations: string[];
    stayLocationViolations: string[];
    positionViolations: string[];
    loneProviderConflicts: string[];
  } => {
    const date = dates[dayIndex];
    const wd = getWeekdayNumber(date);
    const holidayName = getJewishOrIsraeliHoliday(date);
    const dayStay = stayPlan.assignments[dayIndex]?.stayLocation;
    const weekdayViolations: string[] = [];
    const holidayViolations: string[] = [];
    const stayLocationViolations: string[] = [];
    const positionViolations: string[] = [];
    const loneProviderConflicts: string[] = [];
    let cost = 0;

    if (!item.template) {
      return {
        cost: 0,
        holidayName,
        weekdayViolations,
        holidayViolations,
        stayLocationViolations,
        positionViolations,
        loneProviderConflicts,
      };
    }

    const tpl = item.template;
    if (rules.enforceWeekdayRules) {
      const reqDays = tpl.requiredWeekdays || [];
      if (reqDays.length > 0 && !reqDays.includes(wd)) {
        const allowedLabels = reqDays.map((d) => WEEKDAY_NAMES[d]).join(' or ');
        weekdayViolations.push(
          `"${tpl.name}" MUST be on ${allowedLabels} (not ${WEEKDAY_NAMES[wd]})`
        );
        cost += 10000;
      }
      if ((tpl.disallowedWeekdays || []).includes(wd)) {
        const msg = `"${tpl.name}" is disallowed on ${WEEKDAY_NAMES[wd]}`;
        weekdayViolations.push(msg);
        cost += 10000;
      }
      if ((rules.globalDisallowedWeekdays || []).includes(wd)) {
        const msg = `Global rule avoids structured template touring on ${WEEKDAY_NAMES[wd]}`;
        weekdayViolations.push(msg);
        cost += 10000;
      }
    }

    if (
      holidayName &&
      (tpl.excludeJewishIsraeliHolidays || rules.excludeJewishIsraeliHolidaysGlobally)
    ) {
      holidayViolations.push(
        `"${tpl.name}" cannot fall on Jewish/Israeli holiday (${holidayName})`
      );
      cost += 10000;
    }

    if (rules.enforceStayLocationRules && tpl.requiredStayLocation && dayStay) {
      if (!doesStayMatchRule(dayStay, tpl.requiredStayLocation)) {
        const msg = `"${tpl.name}" requires staying in ${tpl.requiredStayLocation} (Day ${dayIndex + 1} stays in ${dayStay})`;
        stayLocationViolations.push(msg);
        cost += 10000;
      }
    }

    if (rules.avoidAllLoneProviderClashes) {
      const excIds = getExclusiveSupplierIdsForTemplate(tpl, suppliers);
      for (const supId of excIds) {
        const supBlocked = blockedMap.get(supId);
        if (supBlocked && supBlocked[date]) {
          const supName = supplierById.get(supId)?.name || supId;
          loneProviderConflicts.push(`${supName} unavailable on ${date} (${supBlocked[date]})`);
          cost += 10000;
        }
      }
    }

    // Position rules (hard Must NOT be First Day + soft preferences)
    if (tpl.mustNotBeFirstDay && dayIndex === 0) {
      positionViolations.push(`"${tpl.name}" must NOT be placed on Day 1 (First Day)`);
      cost += 10000;
    } else if (tpl.preferredPosition === 'first' && dayIndex !== 0) {
      cost += 200;
    } else if (tpl.preferredPosition === 'last' && dayIndex !== dates.length - 1) {
      cost += 200;
    }

    // Order preservation tie-breaker
    const distance = Math.abs(dayIndex - item.origIdx);
    cost += rules.autoRearrangeDaysToAvoidClashes ? distance * 2 : distance * 2000;

    return {
      cost,
      holidayName,
      weekdayViolations,
      holidayViolations,
      stayLocationViolations,
      positionViolations,
      loneProviderConflicts,
    };
  };

  // Relational day-pairing evaluator: enforces "must immediately precede or follow partner template"
  const evaluatePairing = (
    assignment: Array<{ template: DayTemplate | null; origIdx: number }>
  ): {
    cost: number;
    violationsByDay: Map<number, string[]>;
    noticesByDay: Map<number, string>;
  } => {
    let cost = 0;
    const violationsByDay = new Map<number, string[]>();
    const noticesByDay = new Map<number, string>();

    const positionsByTemplateId = new Map<string, number[]>();
    assignment.forEach((slotItem, idx) => {
      if (!slotItem.template) return;
      const list = positionsByTemplateId.get(slotItem.template.id) || [];
      list.push(idx);
      positionsByTemplateId.set(slotItem.template.id, list);
    });

    assignment.forEach((slotItem, idx) => {
      const tpl = slotItem.template;
      if (!tpl || !tpl.pairedTemplateId) return;

      const partnerPositions = positionsByTemplateId.get(tpl.pairedTemplateId) || [];
      const partnerName = templateById.get(tpl.pairedTemplateId)?.name || 'paired template day';

      if (partnerPositions.length === 0) {
        noticesByDay.set(
          idx,
          `Paired with "${partnerName}" (not included in this tour's selected days).`
        );
        return;
      }

      const mode = tpl.pairingMode || 'adjacent_either';
      const isSatisfied = partnerPositions.some((pIdx) => {
        if (pIdx === idx) return false;
        if (mode === 'immediately_before') return pIdx === idx + 1;
        if (mode === 'immediately_after') return pIdx === idx - 1;
        return Math.abs(pIdx - idx) === 1;
      });

      if (!isSatisfied) {
        cost += 10000;
        const msg =
          mode === 'immediately_before'
            ? `"${tpl.name}" must immediately precede "${partnerName}"`
            : mode === 'immediately_after'
            ? `"${tpl.name}" must come right after "${partnerName}"`
            : `"${tpl.name}" must immediately precede or follow "${partnerName}"`;
        const existing = violationsByDay.get(idx) || [];
        existing.push(msg);
        violationsByDay.set(idx, existing);
      }
    });

    return { cost, violationsByDay, noticesByDay };
  };

  let bestAssignment: Array<{ template: DayTemplate | null; origIdx: number }> = [...items];

  if (templatesToPlace.length > 0 && rules.autoRearrangeDaysToAvoidClashes) {
    if (dates.length <= 9) {
      // Exact branch-and-bound search over assignments
      let bestCost = Infinity;
      let iterations = 0;
      const MAX_ITERATIONS = 220000;
      const used = new Array(items.length).fill(false);
      const current: Array<{ template: DayTemplate | null; origIdx: number }> = new Array(dates.length);

      const search = (dayIdx: number, accCost: number) => {
        if (iterations >= MAX_ITERATIONS) return;
        iterations++;
        if (accCost >= bestCost) return;
        if (dayIdx === dates.length) {
          const finalCost = accCost + evaluatePairing(current).cost;
          if (finalCost < bestCost) {
            bestCost = finalCost;
            bestAssignment = [...current];
          }
          return;
        }

        // Deduplicate null slots in branching to keep search instantaneous
        let triedNull = false;
        // Order candidates by local cost ascending for fast pruning
        const candidates: Array<{ itemIdx: number; evalRes: ReturnType<typeof evaluatePlacement> }> = [];
        for (let i = 0; i < items.length; i++) {
          if (used[i]) continue;
          if (!items[i].template) {
            if (triedNull) continue;
            triedNull = true;
          }
          candidates.push({ itemIdx: i, evalRes: evaluatePlacement(items[i], dayIdx) });
        }
        candidates.sort((a, b) => a.evalRes.cost - b.evalRes.cost);

        for (const cand of candidates) {
          used[cand.itemIdx] = true;
          current[dayIdx] = items[cand.itemIdx];
          search(dayIdx + 1, accCost + cand.evalRes.cost);
          used[cand.itemIdx] = false;
        }
      };

      search(0, 0);
    } else {
      // Pairwise 2-opt swap + single-day shift refinement for long tours (10..30 days)
      const current = [...items];
      const totalCost = (arr: typeof current) =>
        arr.reduce((sum, item, idx) => sum + evaluatePlacement(item, idx).cost, 0) +
        evaluatePairing(arr).cost;

      let improved = true;
      let passes = 0;
      while (improved && passes < 40) {
        improved = false;
        passes++;
        let baseCost = totalCost(current);
        for (let i = 0; i < current.length; i++) {
          for (let j = i + 1; j < current.length; j++) {
            const swapped = [...current];
            const tmp = swapped[i];
            swapped[i] = swapped[j];
            swapped[j] = tmp;
            const nextCost = totalCost(swapped);
            if (nextCost < baseCost) {
              current[i] = swapped[i];
              current[j] = swapped[j];
              baseCost = nextCost;
              improved = true;
            }
          }
        }
        // Single-item shift moves help bring paired templates adjacent on long itineraries
        for (let fromIdx = 0; fromIdx < current.length; fromIdx++) {
          for (let toIdx = 0; toIdx < current.length; toIdx++) {
            if (fromIdx === toIdx) continue;
            const shifted = [...current];
            const [moved] = shifted.splice(fromIdx, 1);
            shifted.splice(toIdx, 0, moved);
            const nextCost = totalCost(shifted);
            if (nextCost < baseCost) {
              for (let k = 0; k < current.length; k++) current[k] = shifted[k];
              baseCost = nextCost;
              improved = true;
            }
          }
        }
      }
      bestAssignment = current;
    }
  }

  const finalPairingEval = evaluatePairing(bestAssignment);
  const reorderingSummary: string[] = [];
  let hasUnresolvableConflicts = stayPlan.stayWarnings.length > 0;

  if (stayPlan.wasReorderedForConstraints) {
    reorderingSummary.push(
      `Stay city order adjusted to ${stayPlan.usedBlocks.map((b) => `${b.city} (${b.nights}n)`).join(' -> ')} so Shabbat / Saturday night requirements are satisfied.`
    );
  }

  const slots: SolvedDaySlot[] = dates.map((date, dayIdx) => {
    const item = bestAssignment[dayIdx];
    const stayInfo = stayPlan.assignments[dayIdx];
    const wd = getWeekdayNumber(date);
    const weekdayName = WEEKDAY_NAMES[wd];
    const evalRes = evaluatePlacement(item, dayIdx);
    const dayPairingViolations = finalPairingEval.violationsByDay.get(dayIdx) || [];
    const dayPairingNotice = finalPairingEval.noticesByDay.get(dayIdx);

    if (
      evalRes.weekdayViolations.length > 0 ||
      evalRes.holidayViolations.length > 0 ||
      evalRes.stayLocationViolations.length > 0 ||
      evalRes.positionViolations.length > 0 ||
      dayPairingViolations.length > 0 ||
      evalRes.loneProviderConflicts.length > 0
    ) {
      hasUnresolvableConflicts = true;
    }

    const wasReordered = Boolean(item.template && item.origIdx !== dayIdx);
    const stayPrefix = stayInfo?.stayLocation ? `Based in ${stayInfo.stayLocation}. ` : '';
    let placementReason = `${stayPrefix}AI-curated bespoke day tailored to trip pace and available suppliers.`;

    if (item.template) {
      const partnerTpl = item.template.pairedTemplateId
        ? templateById.get(item.template.pairedTemplateId)
        : undefined;
      const pairingOkNote =
        partnerTpl && dayPairingViolations.length === 0 && !dayPairingNotice
          ? ` Paired adjacent to "${partnerTpl.name}".`
          : '';

      if (wasReordered) {
        const origDate = dates[item.origIdx];
        const origWd = origDate ? WEEKDAY_NAMES[getWeekdayNumber(origDate)] : `Day ${item.origIdx + 1}`;
        const origCheck = origDate
          ? evaluatePlacement(item, item.origIdx)
          : {
              weekdayViolations: [],
              holidayViolations: [],
              stayLocationViolations: [],
              positionViolations: [],
              loneProviderConflicts: [],
            };

        const clashHints = [
          ...origCheck.weekdayViolations,
          ...origCheck.holidayViolations,
          ...origCheck.stayLocationViolations,
          ...origCheck.positionViolations,
          ...origCheck.loneProviderConflicts,
        ];
        placementReason =
          clashHints.length > 0
            ? `${stayPrefix}Moved from Day ${item.origIdx + 1} (${origWd}) to Day ${dayIdx + 1} (${weekdayName}) to avoid: ${clashHints.join('; ')}.${pairingOkNote}`
            : `${stayPrefix}Sequenced on Day ${dayIdx + 1} (${weekdayName}) for optimal stay location, pairing, and lone provider availability.${pairingOkNote}`;
        reorderingSummary.push(`Day ${dayIdx + 1} (${date}): "${item.template.name}" — ${placementReason}`);
      } else {
        placementReason = `${stayPrefix}Placed on Day ${dayIdx + 1} (${weekdayName}) — verified clear of stay, weekday, holiday, position & lone provider clashes.${pairingOkNote}`;
      }
    } else if ((rules.globalDisallowedWeekdays || []).includes(wd)) {
      placementReason = `${stayPrefix}${weekdayName} held as restful/custom leisure day in line with weekday touring rule.`;
    } else if (evalRes.holidayName && rules.excludeJewishIsraeliHolidaysGlobally) {
      placementReason = `${stayPrefix}${evalRes.holidayName} (${weekdayName}) kept free of excluded template days.`;
    }

    return {
      dayNumber: dayIdx + 1,
      date,
      weekday: wd,
      weekdayName,
      holidayName: evalRes.holidayName,
      stayLocation: stayInfo?.stayLocation,
      preferredHotelName: item.template?.recommendedHotelName || stayInfo?.preferredHotelName,
      isShabbatNight: stayInfo?.isShabbatNight,
      isSaturdayNight: stayInfo?.isSaturdayNight,
      template: item.template,
      originalOrderIndex: item.template ? item.origIdx : undefined,
      wasReordered,
      weekdayViolations: evalRes.weekdayViolations,
      holidayViolations: evalRes.holidayViolations,
      stayLocationViolations: evalRes.stayLocationViolations,
      positionViolations: evalRes.positionViolations,
      pairingViolations: dayPairingViolations,
      pairingNotice: dayPairingNotice,
      loneProviderConflicts: evalRes.loneProviderConflicts,
      placementReason,
    };
  });

  return {
    dates,
    slots,
    stayPlan,
    hasUnresolvableConflicts,
    reorderingSummary,
    unusedTemplatesNotice,
  };
}

function isActivityLunch(act: Pick<AiDesignedActivity, 'title' | 'category' | 'isLunch'>): boolean {
  if (act.isLunch) return true;
  const titleLower = (act.title || '').toLowerCase();
  return (
    (act.category === 'Dining' || titleLower.includes('lunch') || titleLower.includes('luncheon')) &&
    (titleLower.includes('lunch') || titleLower.includes('luncheon') || titleLower.includes('midday'))
  );
}

/**
 * Packs a day's activities sequentially while enforcing:
 * - rules.dayStartTime (minimum start of first non-fixed activity)
 * - rules.minGapMinutesBetweenActivities between consecutive activities
 * - rules.enforceLunchRule: guarantees a lunch activity sits inside [lunchWindowStart .. lunchWindowEnd]
 */
export function packActivitiesWithRules(
  rawActivities: Array<
    (Partial<AiDesignedActivity> & Partial<TemplateDayActivity>) & {
      title: string;
      description: string;
    }
  >,
  rules: AiSchedulingRules,
  defaultLocation = '',
  sourceTemplate?: DayTemplate
): AiDesignedActivity[] {
  const effectiveGapRaw =
    sourceTemplate?.customMinGapMinutes !== undefined
      ? sourceTemplate.customMinGapMinutes
      : rules.minGapMinutesBetweenActivities;
  const gap = Math.max(0, Math.min(180, Number(effectiveGapRaw) || 0));
  const hasExplicitFirstTime = Boolean(sourceTemplate?.customDayStartTime?.trim());
  const dayStartMin = timeToMinutes(
    sourceTemplate?.customDayStartTime || rules.dayStartTime,
    9 * 60
  );
  const lastActivityTargetMin = sourceTemplate?.customLastActivityTime?.trim()
    ? timeToMinutes(sourceTemplate.customLastActivityTime)
    : undefined;
  const lunchWinStart = timeToMinutes(
    sourceTemplate?.customLunchWindowStart || rules.lunchWindowStart,
    12 * 60 + 30
  );
  const lunchWinEnd = Math.max(
    lunchWinStart + 30,
    timeToMinutes(sourceTemplate?.customLunchWindowEnd || rules.lunchWindowEnd, 14 * 60)
  );
  const lunchDur = Math.max(30, Math.min(180, Number(rules.lunchDurationMinutes) || 60));
  const enforceLunch = Boolean(rules.enforceLunchRule) && !sourceTemplate?.disableAutoLunch;

  const normalized = rawActivities.map((act, rawIdx) => {
    const startMin = act.startTime
      ? timeToMinutes(act.startTime)
      : act.preferredStartTime
      ? timeToMinutes(act.preferredStartTime)
      : undefined;
    const endMin = act.endTime ? timeToMinutes(act.endTime) : undefined;
    const computedDurationMin =
      startMin !== undefined && endMin !== undefined && endMin > startMin
        ? endMin - startMin
        : Math.max(30, Math.round((Number(act.durationHours) || 2) * 60));

    return {
      title: act.title,
      description: act.description || '',
      location: act.location || defaultLocation,
      category: act.category || 'Sightseeing',
      durationMin: computedDurationMin,
      supplierId: act.supplierId || undefined,
      isFixedTime: Boolean(act.isFixedTime),
      positionRule: (act.positionRule || 'none') as TemplateActivityPositionRule,
      isLunch: isActivityLunch({
        title: act.title,
        category: act.category || '',
        isLunch: act.isLunch,
      }),
      included: act.included !== false,
      costEstimate: act.costEstimate ?? 0,
      internalNotes: act.internalNotes,
      origStartMin: startMin,
      rawIdx,
    };
  });

  type NormalizedAct = (typeof normalized)[number];

  const orderItemsForDay = (items: NormalizedAct[]): NormalizedAct[] => {
    const firstItems = items.filter((a) => a.positionRule === 'must_be_first');
    const beforeLunchItems = items.filter((a) => a.positionRule === 'before_lunch');
    const middleItems = items.filter((a) => a.positionRule === 'middle_of_day');
    const flexItems = items.filter((a) => !a.positionRule || a.positionRule === 'none');
    const afterLunchItems = items.filter((a) => a.positionRule === 'after_lunch');
    const lastItems = items.filter((a) => a.positionRule === 'must_be_last');

    if (middleItems.length === 0) {
      return [...firstItems, ...beforeLunchItems, ...flexItems, ...afterLunchItems, ...lastItems];
    }

    const hasBefore = firstItems.length + beforeLunchItems.length > 0;
    const hasAfter = afterLunchItems.length + lastItems.length > 0;
    let flexBefore: NormalizedAct[] = [];
    let flexAfter: NormalizedAct[] = [];

    if (!hasBefore && !hasAfter) {
      if (flexItems.length >= 2) {
        const splitIdx = Math.floor(flexItems.length / 2);
        flexBefore = flexItems.slice(0, splitIdx);
        flexAfter = flexItems.slice(splitIdx);
      } else {
        flexBefore = flexItems;
      }
    } else if (!hasBefore && hasAfter) {
      flexBefore = flexItems.slice(0, 1);
      flexAfter = flexItems.slice(1);
    } else if (hasBefore && !hasAfter) {
      flexBefore = flexItems.slice(0, Math.max(0, flexItems.length - 1));
      flexAfter = flexItems.slice(Math.max(0, flexItems.length - 1));
    } else {
      flexBefore = [];
      flexAfter = flexItems;
    }

    return [
      ...firstItems,
      ...beforeLunchItems,
      ...flexBefore,
      ...middleItems,
      ...flexAfter,
      ...afterLunchItems,
      ...lastItems,
    ];
  };

  if (!enforceLunch || normalized.length === 0) {
    // Pack straight without forcing lunch slot, while respecting position rules & first/last activity times
    const ordered = orderItemsForDay(normalized);
    let cursor = dayStartMin;
    return ordered.map((act, idx) => {
      const isFinalItem = idx === ordered.length - 1;
      let start: number;
      if (act.isFixedTime && act.origStartMin !== undefined && act.origStartMin >= cursor) {
        start = act.origStartMin;
      } else if (
        lastActivityTargetMin !== undefined &&
        isFinalItem &&
        (ordered.length > 1 || !hasExplicitFirstTime)
      ) {
        start = Math.max(cursor, lastActivityTargetMin);
      } else if (
        idx === 0 &&
        !hasExplicitFirstTime &&
        act.origStartMin !== undefined &&
        act.origStartMin > dayStartMin
      ) {
        start = act.origStartMin;
      } else {
        start = cursor;
      }
      const end = Math.min(23 * 60 + 45, start + act.durationMin);
      cursor = end + gap;
      return {
        title: act.title,
        description: act.description,
        location: act.location,
        category: act.category,
        startTime: minutesToTime(start),
        endTime: minutesToTime(end),
        supplierId: act.supplierId,
        isLunch: act.isLunch,
        positionRule: act.positionRule !== 'none' ? act.positionRule : undefined,
        included: act.included,
        costEstimate: act.costEstimate,
        internalNotes: act.internalNotes,
      };
    });
  }

  // Extract explicit/existing lunch item or create default lunch item
  const existingLunchIdx = normalized.findIndex((a) => a.isLunch);
  const lunchItem =
    existingLunchIdx >= 0
      ? { ...normalized[existingLunchIdx], isLunch: true, durationMin: lunchDur }
      : {
          title: rules.lunchDefaultTitle || 'Curated Local Luncheon',
          description: 'Seated midday dining break arranged within preferred lunch hours.',
          location: rules.lunchDefaultLocation || defaultLocation || 'Selected Local Bistro',
          category: 'Dining',
          durationMin: lunchDur,
          supplierId: undefined,
          isLunch: true,
          positionRule: 'none' as TemplateActivityPositionRule,
          included: true,
          costEstimate: 0,
          internalNotes: 'Auto-scheduled by AI Itinerary Designer lunch window rule',
          origStartMin: undefined,
          rawIdx: -1,
        };

  const nonLunch = normalized.filter((_, idx) => idx !== existingLunchIdx);

  // Split into morning vs afternoon queues honoring explicit positionRule first
  const morningQueue: NormalizedAct[] = [];
  const afternoonQueue: NormalizedAct[] = [];

  const firstItems = nonLunch.filter((a) => a.positionRule === 'must_be_first');
  const beforeLunchItems = nonLunch.filter((a) => a.positionRule === 'before_lunch');
  const middleItems = nonLunch.filter((a) => a.positionRule === 'middle_of_day');
  const flexItems = nonLunch.filter((a) => !a.positionRule || a.positionRule === 'none');
  const afterLunchItems = nonLunch.filter((a) => a.positionRule === 'after_lunch');
  const lastItems = nonLunch.filter((a) => a.positionRule === 'must_be_last');

  // Hard morning items
  morningQueue.push(...firstItems, ...beforeLunchItems);

  // Distribute flexible items using explicit lunch index if present, or morning capacity simulation
  const flexMorning: NormalizedAct[] = [];
  const flexAfternoon: NormalizedAct[] = [];

  if (existingLunchIdx >= 0) {
    flexItems.forEach((act) => {
      if (act.rawIdx < existingLunchIdx) {
        flexMorning.push(act);
      } else {
        flexAfternoon.push(act);
      }
    });
  } else {
    let simCursor = dayStartMin;
    for (const mAct of morningQueue) {
      simCursor += mAct.durationMin + gap;
    }
    flexItems.forEach((act) => {
      if (
        morningQueue.length + flexMorning.length === 0 &&
        simCursor + act.durationMin + gap <= lunchWinEnd
      ) {
        flexMorning.push(act);
        simCursor += act.durationMin + gap;
      } else if (
        simCursor + act.durationMin + gap <= lunchWinStart + 30 &&
        simCursor + act.durationMin + gap <= lunchWinEnd
      ) {
        flexMorning.push(act);
        simCursor += act.durationMin + gap;
      } else {
        flexAfternoon.push(act);
      }
    });
  }

  // If Time of Last Activity targets afternoon (>= lunchWinStart) and nothing landed after lunch yet,
  // shift the last flexible morning activity after lunch so it anchors at customLastActivityTime
  if (
    lastActivityTargetMin !== undefined &&
    lastActivityTargetMin >= lunchWinStart &&
    flexAfternoon.length + afterLunchItems.length + lastItems.length === 0 &&
    flexMorning.length > 0 &&
    (morningQueue.length + flexMorning.length > 1 || !hasExplicitFirstTime)
  ) {
    const movedLast = flexMorning.pop();
    if (movedLast) flexAfternoon.push(movedLast);
  }

  morningQueue.push(...flexMorning);

  // Place middle_of_day items in the true middle:
  // Right after lunch if there will be items after them in the afternoon;
  // otherwise right before lunch (provided morning isn't empty, or alongside flexMorning)
  const hasTrailingAfterMiddle = flexAfternoon.length + afterLunchItems.length + lastItems.length > 0;
  if (middleItems.length > 0) {
    if (hasTrailingAfterMiddle) {
      afternoonQueue.push(...middleItems);
    } else if (morningQueue.length > 0) {
      morningQueue.push(...middleItems);
    } else {
      afternoonQueue.push(...middleItems);
    }
  }

  afternoonQueue.push(...flexAfternoon, ...afterLunchItems, ...lastItems);

  const packed: AiDesignedActivity[] = [];
  let cursor = dayStartMin;

  for (let i = 0; i < morningQueue.length; i++) {
    const act = morningQueue[i];
    const mustStayBeforeLunch =
      act.positionRule === 'must_be_first' || act.positionRule === 'before_lunch';

    // Respect locked fixed start times or explicit Time of First Activity override
    if (act.isFixedTime && act.origStartMin !== undefined && act.origStartMin >= cursor) {
      cursor = act.origStartMin;
    } else if (
      i === 0 &&
      !hasExplicitFirstTime &&
      act.origStartMin !== undefined &&
      act.origStartMin > cursor
    ) {
      cursor = act.origStartMin;
    }

    // If this morning activity would push lunch out of [lunchWinStart .. lunchWinEnd], trim duration or push to afternoon
    if (cursor + act.durationMin + gap > lunchWinEnd) {
      const availableBeforeLatestLunch = lunchWinEnd - gap - cursor;
      if (mustStayBeforeLunch) {
        const safeDur = Math.max(30, availableBeforeLatestLunch);
        const clampedEnd = cursor + safeDur;
        packed.push({
          title: act.title,
          description: act.description,
          location: act.location,
          category: act.category,
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(clampedEnd),
          supplierId: act.supplierId,
          isLunch: false,
          positionRule: act.positionRule !== 'none' ? act.positionRule : undefined,
          included: act.included,
          costEstimate: act.costEstimate,
          internalNotes: act.internalNotes,
        });
        cursor = clampedEnd + gap;
      } else if (availableBeforeLatestLunch >= 60) {
        const trimmedEnd = cursor + availableBeforeLatestLunch;
        packed.push({
          title: act.title,
          description: act.description,
          location: act.location,
          category: act.category,
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(trimmedEnd),
          supplierId: act.supplierId,
          isLunch: false,
          positionRule: act.positionRule !== 'none' ? act.positionRule : undefined,
          included: act.included,
          costEstimate: act.costEstimate,
          internalNotes: act.internalNotes,
        });
        cursor = trimmedEnd + gap;
      } else {
        // Put flexible overflow item at start of afternoon (after middle items, before after_lunch/must_be_last)
        const insertAt = afternoonQueue.findIndex(
          (q) => q.positionRule === 'after_lunch' || q.positionRule === 'must_be_last'
        );
        if (insertAt >= 0) {
          afternoonQueue.splice(insertAt, 0, act);
        } else {
          afternoonQueue.unshift(act);
        }
      }
    } else {
      const end = cursor + act.durationMin;
      packed.push({
        title: act.title,
        description: act.description,
        location: act.location,
        category: act.category,
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(end),
        supplierId: act.supplierId,
        isLunch: false,
        positionRule: act.positionRule !== 'none' ? act.positionRule : undefined,
        included: act.included,
        costEstimate: act.costEstimate,
        internalNotes: act.internalNotes,
      });
      cursor = end + gap;
    }
  }

  // Ensure must_be_last stays strictly at the end of afternoonQueue
  afternoonQueue.sort((a, b) => {
    const rank = (r: TemplateActivityPositionRule) =>
      r === 'middle_of_day' ? 0 : r === 'none' ? 1 : r === 'after_lunch' ? 2 : 3;
    return rank(a.positionRule) - rank(b.positionRule);
  });

  // Schedule Lunch strictly starting within [lunchWinStart .. lunchWinEnd]
  // Only insert lunch if there are touring activities before 14:00 (not pure late afternoon arrival)
  const firstPackedStart = packed.length > 0 ? timeToMinutes(packed[0].startTime) : dayStartMin;
  const shouldIncludeLunch = firstPackedStart <= lunchWinEnd;

  if (shouldIncludeLunch) {
    const lunchStart = Math.max(lunchWinStart, Math.min(lunchWinEnd, cursor));
    const lunchEnd = lunchStart + lunchItem.durationMin;
    packed.push({
      title: lunchItem.title,
      description: lunchItem.description,
      location: lunchItem.location,
      category: 'Dining',
      startTime: minutesToTime(lunchStart),
      endTime: minutesToTime(lunchEnd),
      supplierId: lunchItem.supplierId,
      isLunch: true,
      included: lunchItem.included,
      costEstimate: lunchItem.costEstimate,
      internalNotes: lunchItem.internalNotes,
    });
    cursor = lunchEnd + gap;
  }

  // Schedule afternoon items cleanly respecting minGap, locked fixed start times & Time of Last Activity
  for (let i = 0; i < afternoonQueue.length; i++) {
    const act = afternoonQueue[i];
    const isFinalItem = i === afternoonQueue.length - 1;
    if (act.isFixedTime && act.origStartMin !== undefined && act.origStartMin >= cursor) {
      cursor = act.origStartMin;
    } else if (
      lastActivityTargetMin !== undefined &&
      isFinalItem &&
      (packed.length > 0 || afternoonQueue.length > 1 || !hasExplicitFirstTime)
    ) {
      cursor = Math.max(cursor, lastActivityTargetMin);
    } else if (
      !shouldIncludeLunch &&
      i === 0 &&
      !hasExplicitFirstTime &&
      act.origStartMin !== undefined &&
      act.origStartMin > cursor
    ) {
      cursor = act.origStartMin;
    }
    const start = cursor;
    const end = Math.min(23 * 60 + 45, start + act.durationMin);
    packed.push({
      title: act.title,
      description: act.description,
      location: act.location,
      category: act.category,
      startTime: minutesToTime(start),
      endTime: minutesToTime(end),
      supplierId: act.supplierId,
      isLunch: false,
      positionRule: act.positionRule !== 'none' ? act.positionRule : undefined,
      included: act.included,
      costEstimate: act.costEstimate,
      internalNotes: act.internalNotes,
    });
    cursor = end + gap;
  }

  // Fallback if all non-lunch activities landed in morningQueue and afternoonQueue is empty
  if (
    afternoonQueue.length === 0 &&
    lastActivityTargetMin !== undefined &&
    packed.length > 0 &&
    !packed[packed.length - 1].isLunch &&
    (packed.length > 1 || !hasExplicitFirstTime)
  ) {
    const lastIdx = packed.length - 1;
    const prevEndPlusGap =
      lastIdx > 0 ? timeToMinutes(packed[lastIdx - 1].endTime) + gap : dayStartMin;
    const currentDur = Math.max(
      30,
      timeToMinutes(packed[lastIdx].endTime) - timeToMinutes(packed[lastIdx].startTime)
    );
    const shiftedStart = Math.max(prevEndPlusGap, lastActivityTargetMin);
    const shiftedEnd = Math.min(23 * 60 + 45, shiftedStart + currentDur);
    packed[lastIdx] = {
      ...packed[lastIdx],
      startTime: minutesToTime(shiftedStart),
      endTime: minutesToTime(shiftedEnd),
    };
  }

  return packed;
}

export interface DayAuditReport {
  date: string;
  weekdayName: string;
  holidayName?: string | null;
  stayLocation?: string;
  weekdayViolation: string | null;
  holidayViolation: string | null;
  stayLocationViolation: string | null;
  positionViolation: string | null;
  pairingViolation: string | null;
  loneProviderClashes: string[];
  lunchWindowStatus: 'ok' | 'adjusted' | 'not_applicable';
  minGapViolations: number;
}

export function verifyAndRefineDesignedDays(params: {
  days: AiDesignedDay[];
  rules: AiSchedulingRules;
  dayTemplates: DayTemplate[];
  suppliers: Supplier[];
  itineraries: Itinerary[];
  supplierBookings: SupplierBooking[];
  defaultLocation: string;
  excludeTripId?: string;
}): {
  refinedDays: AiDesignedDay[];
  audits: DayAuditReport[];
  totalClashes: number;
  totalWeekdayViolations: number;
  totalHolidayViolations: number;
  totalStayViolations: number;
  totalPositionViolations: number;
  totalPairingViolations: number;
} {
  const {
    days,
    rules,
    dayTemplates,
    suppliers,
    itineraries,
    supplierBookings,
    defaultLocation,
    excludeTripId,
  } = params;

  const templateMap = new Map(dayTemplates.map((t) => [t.id, t]));
  const stayPlan =
    days.length > 0 && rules.stayCityPlan && rules.stayCityPlan.length > 0 && isValidIsoDate(days[0].date)
      ? computeStayPlan({
          startDate: days[0].date,
          daysCount: days.length,
          stayBlocks: rules.stayCityPlan,
        })
      : null;

  const audits: DayAuditReport[] = [];
  let totalClashes = 0;
  let totalWeekdayViolations = 0;
  let totalHolidayViolations = 0;
  let totalStayViolations = 0;
  let totalPositionViolations = 0;
  let totalPairingViolations = 0;

  // Index positions of template IDs present in final AI output to verify day pairing
  const dayPositionsByTemplateId = new Map<string, number[]>();
  days.forEach((d, dIdx) => {
    if (!d.sourceTemplateId) return;
    const list = dayPositionsByTemplateId.get(d.sourceTemplateId) || [];
    list.push(dIdx);
    dayPositionsByTemplateId.set(d.sourceTemplateId, list);
  });

  const refinedDays = days.map((day, idx) => {
    const sourceTpl = day.sourceTemplateId ? templateMap.get(day.sourceTemplateId) : undefined;
    const rawWithTemplateFlags = (day.activities || []).map((a) => {
      const tplAct = sourceTpl?.activities?.find(
        (ta) => ta.title.toLowerCase().trim() === (a.title || '').toLowerCase().trim()
      );
      const origSpanHours = (timeToMinutes(a.endTime) - timeToMinutes(a.startTime)) / 60;
      const useLockedStart = Boolean(tplAct?.isFixedTime && tplAct?.preferredStartTime);
      return {
        ...a,
        startTime: useLockedStart ? tplAct!.preferredStartTime! : a.startTime,
        endTime: useLockedStart ? undefined : a.endTime,
        preferredStartTime: tplAct?.preferredStartTime,
        isFixedTime: Boolean(tplAct?.isFixedTime),
        positionRule: tplAct?.positionRule || a.positionRule || 'none',
        durationHours: Math.max(
          0.5,
          origSpanHours > 0 ? origSpanHours : tplAct?.durationHours || 2
        ),
      };
    });

    const packedActivities = packActivitiesWithRules(
      rawWithTemplateFlags,
      rules,
      defaultLocation,
      sourceTpl
    );

    const wd = getWeekdayNumber(day.date);
    const weekdayName = WEEKDAY_NAMES[wd];
    const holidayName = getJewishOrIsraeliHoliday(day.date);
    const staySlot = stayPlan?.assignments[idx];
    const effectiveStayLocation = day.stayLocation || staySlot?.stayLocation;

    let weekdayViolation: string | null = null;
    let holidayViolation: string | null = null;
    let stayLocationViolation: string | null = null;
    let positionViolation: string | null = null;
    let pairingViolation: string | null = null;

    if (rules.enforceWeekdayRules) {
      if (
        sourceTpl &&
        sourceTpl.requiredWeekdays &&
        sourceTpl.requiredWeekdays.length > 0 &&
        !sourceTpl.requiredWeekdays.includes(wd)
      ) {
        const reqNames = sourceTpl.requiredWeekdays.map((d) => WEEKDAY_NAMES[d]).join(' or ');
        weekdayViolation = `Template "${sourceTpl.name}" MUST fall on ${reqNames} (scheduled on ${weekdayName})`;
        totalWeekdayViolations++;
      } else if (sourceTpl && (sourceTpl.disallowedWeekdays || []).includes(wd)) {
        weekdayViolation = `Template "${sourceTpl.name}" prohibits ${weekdayName}`;
        totalWeekdayViolations++;
      } else if ((rules.globalDisallowedWeekdays || []).includes(wd) && sourceTpl) {
        weekdayViolation = `Global rule excludes ${weekdayName} for structured templates`;
        totalWeekdayViolations++;
      }
    }

    if (
      holidayName &&
      sourceTpl &&
      (sourceTpl.excludeJewishIsraeliHolidays || rules.excludeJewishIsraeliHolidaysGlobally)
    ) {
      holidayViolation = `Template "${sourceTpl.name}" cannot fall on ${holidayName}`;
      totalHolidayViolations++;
    }

    if (rules.enforceStayLocationRules && sourceTpl?.requiredStayLocation && effectiveStayLocation) {
      if (!doesStayMatchRule(effectiveStayLocation, sourceTpl.requiredStayLocation)) {
        stayLocationViolation = `Template "${sourceTpl.name}" requires staying in ${sourceTpl.requiredStayLocation} (scheduled in ${effectiveStayLocation})`;
        totalStayViolations++;
      }
    }

    if (idx === 0 && sourceTpl?.mustNotBeFirstDay) {
      positionViolation = `Template "${sourceTpl.name}" must NOT be scheduled on Day 1 (First Day)`;
      totalPositionViolations++;
    }

    if (sourceTpl?.pairedTemplateId) {
      const partnerIndices = dayPositionsByTemplateId.get(sourceTpl.pairedTemplateId) || [];
      if (partnerIndices.length > 0) {
        const mode = sourceTpl.pairingMode || 'adjacent_either';
        const partnerName = templateMap.get(sourceTpl.pairedTemplateId)?.name || 'paired template';
        const ok = partnerIndices.some((pIdx) => {
          if (pIdx === idx) return false;
          if (mode === 'immediately_before') return pIdx === idx + 1;
          if (mode === 'immediately_after') return pIdx === idx - 1;
          return Math.abs(pIdx - idx) === 1;
        });
        if (!ok) {
          pairingViolation =
            mode === 'immediately_before'
              ? `Template "${sourceTpl.name}" must immediately precede "${partnerName}"`
              : mode === 'immediately_after'
              ? `Template "${sourceTpl.name}" must come right after "${partnerName}"`
              : `Template "${sourceTpl.name}" must be immediately adjacent to "${partnerName}"`;
          totalPairingViolations++;
        }
      }
    }

    const loneProviderClashes: string[] = [];
    const seenSupplierIds = new Set<string>();
    for (const act of packedActivities) {
      if (!act.supplierId || seenSupplierIds.has(act.supplierId)) continue;
      seenSupplierIds.add(act.supplierId);
      const check = checkSupplierBlockedForDates({
        supplierId: act.supplierId,
        startDate: day.date,
        endDate: day.date,
        mode: 'booking',
        suppliers,
        itineraries,
        supplierBookings,
        excludeTripId,
      });
      if (check.isBlocked && check.reason) {
        loneProviderClashes.push(check.reason);
        totalClashes++;
      }
    }

    // Check lunch & gaps post-packing
    const lunchAct = packedActivities.find((a) => isActivityLunch(a));
    const lunchWinStart = timeToMinutes(
      sourceTpl?.customLunchWindowStart || rules.lunchWindowStart,
      12 * 60 + 30
    );
    const lunchWinEnd = timeToMinutes(
      sourceTpl?.customLunchWindowEnd || rules.lunchWindowEnd,
      14 * 60
    );
    let lunchWindowStatus: DayAuditReport['lunchWindowStatus'] = 'not_applicable';
    if (rules.enforceLunchRule && !sourceTpl?.disableAutoLunch && lunchAct) {
      const ls = timeToMinutes(lunchAct.startTime);
      lunchWindowStatus = ls >= lunchWinStart && ls <= lunchWinEnd ? 'ok' : 'adjusted';
    }

    const effectiveMinGap =
      sourceTpl?.customMinGapMinutes !== undefined
        ? sourceTpl.customMinGapMinutes
        : rules.minGapMinutesBetweenActivities;
    let minGapViolations = 0;
    for (let i = 1; i < packedActivities.length; i++) {
      const prevEnd = timeToMinutes(packedActivities[i - 1].endTime);
      const currStart = timeToMinutes(packedActivities[i].startTime);
      if (currStart - prevEnd < effectiveMinGap) {
        minGapViolations++;
      }
    }

    audits.push({
      date: day.date,
      weekdayName,
      holidayName,
      stayLocation: effectiveStayLocation,
      weekdayViolation,
      holidayViolation,
      stayLocationViolation,
      positionViolation,
      pairingViolation,
      loneProviderClashes,
      lunchWindowStatus,
      minGapViolations,
    });

    return {
      ...day,
      dayNumber: idx + 1,
      weekdayName,
      stayLocation: effectiveStayLocation,
      recommendedHotelName: day.recommendedHotelName || staySlot?.preferredHotelName,
      activities: packedActivities,
    };
  });

  return {
    refinedDays,
    audits,
    totalClashes,
    totalWeekdayViolations,
    totalHolidayViolations,
    totalStayViolations,
    totalPositionViolations,
    totalPairingViolations,
  };
}
