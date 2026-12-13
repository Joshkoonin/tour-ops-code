import { DayMealsIncluded, ItineraryDay, ItineraryMealPlan } from '../types';

export const ITINERARY_MEAL_PLAN_OPTIONS: {
  value: ItineraryMealPlan;
  label: string;
  shortLabel: string;
}[] = [
  {
    value: 'no_meals_provided',
    label: 'No meals provided',
    shortLabel: 'No Meals',
  },
  {
    value: 'breakfast_daily',
    label: 'Breakfast daily',
    shortLabel: 'Breakfast Daily',
  },
  {
    value: 'breakfast_and_dinner_daily',
    label: 'Breakfast and dinner daily',
    shortLabel: 'Breakfast & Dinner Daily',
  },
  {
    value: 'all_meals_daily',
    label: 'All meals included',
    shortLabel: 'All Meals Included',
  },
];

export const DAY_MEALS_INCLUDED_OPTIONS: {
  value: DayMealsIncluded;
  label: string;
}[] = [
  { value: 'no_meals', label: 'No Meals' },
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'breakfast_and_dinner', label: 'Breakfast & Dinner' },
  { value: 'all_meals', label: 'All Meals Included' },
];

export function mapItineraryMealPlanToDayMeals(
  mealPlan?: ItineraryMealPlan
): DayMealsIncluded {
  switch (mealPlan) {
    case 'breakfast_daily':
      return 'breakfast';
    case 'breakfast_and_dinner_daily':
      return 'breakfast_and_dinner';
    case 'all_meals_daily':
      return 'all_meals';
    case 'no_meals_provided':
    default:
      return 'no_meals';
  }
}

export function resolveDayMealsIncluded(
  day?: Pick<ItineraryDay, 'mealsIncluded'> | null,
  tripMealPlan?: ItineraryMealPlan
): DayMealsIncluded {
  if (day?.mealsIncluded) {
    return day.mealsIncluded;
  }
  return mapItineraryMealPlanToDayMeals(tripMealPlan);
}

export function formatDayMealsLabel(meals: DayMealsIncluded): string {
  switch (meals) {
    case 'breakfast':
      return 'Breakfast';
    case 'breakfast_and_dinner':
      return 'Breakfast & Dinner';
    case 'all_meals':
      return 'All Meals Included';
    case 'no_meals':
    default:
      return 'No Meals';
  }
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Formats an ISO calendar date string (YYYY-MM-DD) in UTC without timezone shifting
 * into long-form with weekday, e.g. "Sunday 16 May 2027".
 */
export function formatLongDayDate(dateStr?: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, monthIndex, day));

  if (
    !Number.isFinite(utcDate.getTime()) ||
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== monthIndex ||
    utcDate.getUTCDate() !== day
  ) {
    return dateStr;
  }

  const weekday = WEEKDAY_NAMES[utcDate.getUTCDay()];
  const month = MONTH_NAMES[monthIndex];
  return `${weekday} ${day} ${month} ${year}`;
}

/**
 * Formats an ISO calendar date string (YYYY-MM-DD) in UTC for day photo banners,
 * e.g. "SATURDAY · 5 DECEMBER".
 */
export function formatBannerDayDate(dateStr?: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr.toUpperCase();

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, monthIndex, day));

  if (
    !Number.isFinite(utcDate.getTime()) ||
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== monthIndex ||
    utcDate.getUTCDate() !== day
  ) {
    return dateStr.toUpperCase();
  }

  const weekday = WEEKDAY_NAMES[utcDate.getUTCDay()].toUpperCase();
  const month = MONTH_NAMES[monthIndex].toUpperCase();
  return `${weekday} · ${day} ${month}`;
}

/**
 * Formats the gold pill badge for a day banner, e.g. "DAY 01",
 * or returns a custom label if specified (e.g. "ARRIVAL").
 */
export function formatBannerDayTag(dayNumber: number, customLabel?: string): string {
  if (customLabel?.trim()) return customLabel.trim();
  return `DAY ${String(dayNumber).padStart(2, '0')}`;
}

/**
 * Returns the day's custom title only if the user explicitly set one.
 * Treats empty values and auto-generated placeholders like "Day 1" / "Day 02" as unset.
 */
export function getCustomDayTitle(title?: string): string {
  const trimmed = (title || '').trim();
  if (!trimmed) return '';
  if (/^day\s*0*\d+$/i.test(trimmed)) return '';
  return trimmed;
}

