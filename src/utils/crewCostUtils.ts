import { CurrencyCode, GeneralProjectedCostItem, TourCrewCostConfig } from '../types';

export const CREW_COST_ITEM_IDS = {
  guideDaily: 'gpc-crew-guide-daily',
  driverDaily: 'gpc-crew-driver-daily',
  guideRoom: 'gpc-crew-guide-room',
  driverRoom: 'gpc-crew-driver-room',
} as const;

const CREW_COST_ID_SET = new Set<string>(Object.values(CREW_COST_ITEM_IDS));

export const DEFAULT_CREW_COST_CONFIG: TourCrewCostConfig = {
  guideDailyCost: 0,
  daysWithoutGuide: 0,
  driverDailyCost: 0,
  daysWithoutDriver: 0,
  guideRoomNights: 0,
  guideRoomNightlyCost: 0,
  driverRoomNights: 0,
  driverRoomNightlyCost: 0,
};

export interface CalculatedTourCrewCosts {
  totalTourDays: number;
  guideDailyCost: number;
  daysWithoutGuide: number;
  guideBillableDays: number;
  guideTotalCost: number;
  driverDailyCost: number;
  daysWithoutDriver: number;
  driverBillableDays: number;
  driverTotalCost: number;
  guideRoomNights: number;
  guideRoomNightlyCost: number;
  guideRoomTotalCost: number;
  driverRoomNights: number;
  driverRoomNightlyCost: number;
  driverRoomTotalCost: number;
  totalDailyCrewCost: number;
  totalCrewRoomsCost: number;
  totalCrewGlobalCost: number;
}

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  ILS: '₪',
  JPY: '¥',
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'CHF ',
};

export function getCurrencySymbol(currency: CurrencyCode): string {
  return CURRENCY_SYMBOLS[currency] || '$';
}

function toSafeNonNegative(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

function roundCurrency(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function normalizeCrewCostConfig(
  config?: Partial<TourCrewCostConfig> | null
): TourCrewCostConfig {
  return {
    guideDailyCost: toSafeNonNegative(config?.guideDailyCost),
    daysWithoutGuide: Math.floor(toSafeNonNegative(config?.daysWithoutGuide)),
    driverDailyCost: toSafeNonNegative(config?.driverDailyCost),
    daysWithoutDriver: Math.floor(toSafeNonNegative(config?.daysWithoutDriver)),
    guideRoomNights: Math.floor(toSafeNonNegative(config?.guideRoomNights)),
    guideRoomNightlyCost: toSafeNonNegative(config?.guideRoomNightlyCost),
    driverRoomNights: Math.floor(toSafeNonNegative(config?.driverRoomNights)),
    driverRoomNightlyCost: toSafeNonNegative(config?.driverRoomNightlyCost),
  };
}

export function calculateTourCrewCosts(
  config: Partial<TourCrewCostConfig> | undefined | null,
  totalTourDays: number
): CalculatedTourCrewCosts {
  const safeDays = Math.max(0, Math.floor(toSafeNonNegative(totalTourDays)));
  const norm = normalizeCrewCostConfig(config);

  const clampedDaysWithoutGuide = Math.min(safeDays, norm.daysWithoutGuide);
  const guideBillableDays = Math.max(0, safeDays - clampedDaysWithoutGuide);
  const guideTotalCost = roundCurrency(guideBillableDays * norm.guideDailyCost);

  const clampedDaysWithoutDriver = Math.min(safeDays, norm.daysWithoutDriver);
  const driverBillableDays = Math.max(0, safeDays - clampedDaysWithoutDriver);
  const driverTotalCost = roundCurrency(driverBillableDays * norm.driverDailyCost);

  const guideRoomTotalCost = roundCurrency(norm.guideRoomNights * norm.guideRoomNightlyCost);
  const driverRoomTotalCost = roundCurrency(norm.driverRoomNights * norm.driverRoomNightlyCost);

  const totalDailyCrewCost = roundCurrency(guideTotalCost + driverTotalCost);
  const totalCrewRoomsCost = roundCurrency(guideRoomTotalCost + driverRoomTotalCost);
  const totalCrewGlobalCost = roundCurrency(totalDailyCrewCost + totalCrewRoomsCost);

  return {
    totalTourDays: safeDays,
    guideDailyCost: norm.guideDailyCost,
    daysWithoutGuide: clampedDaysWithoutGuide,
    guideBillableDays,
    guideTotalCost,
    driverDailyCost: norm.driverDailyCost,
    daysWithoutDriver: clampedDaysWithoutDriver,
    driverBillableDays,
    driverTotalCost,
    guideRoomNights: norm.guideRoomNights,
    guideRoomNightlyCost: norm.guideRoomNightlyCost,
    guideRoomTotalCost,
    driverRoomNights: norm.driverRoomNights,
    driverRoomNightlyCost: norm.driverRoomNightlyCost,
    driverRoomTotalCost,
    totalDailyCrewCost,
    totalCrewRoomsCost,
    totalCrewGlobalCost,
  };
}

export function hasAnyCrewCostConfigured(config?: Partial<TourCrewCostConfig> | null): boolean {
  if (!config) return false;
  const norm = normalizeCrewCostConfig(config);
  return (
    norm.guideDailyCost > 0 ||
    norm.daysWithoutGuide > 0 ||
    norm.driverDailyCost > 0 ||
    norm.daysWithoutDriver > 0 ||
    norm.guideRoomNights > 0 ||
    norm.guideRoomNightlyCost > 0 ||
    norm.driverRoomNights > 0 ||
    norm.driverRoomNightlyCost > 0
  );
}

export function isAutoCrewCostItem(itemId: string): boolean {
  return CREW_COST_ID_SET.has(itemId);
}

export interface SyncCrewCostsParams {
  totalTourDays: number;
  currency: CurrencyCode;
  guideSupplierId?: string;
  guideName?: string;
  driverName?: string;
}

/**
 * Generates or updates the deterministic global projected cost entries for guide daily fees,
 * driver daily fees, guide hotel rooms, and driver hotel rooms, while preserving all other
 * manually added general projected cost items.
 */
export function syncCrewCostsIntoGeneralProjectedCosts(
  existingItems: GeneralProjectedCostItem[] | undefined,
  config: Partial<TourCrewCostConfig> | undefined | null,
  params: SyncCrewCostsParams
): GeneralProjectedCostItem[] {
  const preservedManualItems = (existingItems || []).filter((item) => !CREW_COST_ID_SET.has(item.id));
  const calc = calculateTourCrewCosts(config, params.totalTourDays);
  const sym = getCurrencySymbol(params.currency);
  const createdAt = new Date().toISOString().split('T')[0];

  const crewItems: GeneralProjectedCostItem[] = [];

  if (calc.guideTotalCost > 0) {
    const labelName = params.guideName?.trim() ? ` — ${params.guideName.trim()}` : '';
    const withoutText =
      calc.daysWithoutGuide > 0
        ? ` (${calc.totalTourDays} tour days − ${calc.daysWithoutGuide} without guide)`
        : ` (all ${calc.totalTourDays} tour days)`;
    crewItems.push({
      id: CREW_COST_ITEM_IDS.guideDaily,
      title: `Tour Guide Daily Cost${labelName} (${calc.guideBillableDays} ${calc.guideBillableDays === 1 ? 'day' : 'days'})`,
      category: 'Guide / Tour Director',
      costEstimate: calc.guideTotalCost,
      estimatedAmount: calc.guideTotalCost,
      assignedDays: calc.guideBillableDays,
      currency: params.currency,
      supplierId: params.guideSupplierId || undefined,
      costBasis: 'global',
      notes: `${calc.guideBillableDays} billable ${calc.guideBillableDays === 1 ? 'day' : 'days'}${withoutText} × ${sym}${calc.guideDailyCost.toLocaleString()}/day`,
      createdAt,
    });
  }

  if (calc.driverTotalCost > 0) {
    const labelName = params.driverName?.trim() ? ` — ${params.driverName.trim()}` : '';
    const withoutText =
      calc.daysWithoutDriver > 0
        ? ` (${calc.totalTourDays} tour days − ${calc.daysWithoutDriver} without driver)`
        : ` (all ${calc.totalTourDays} tour days)`;
    crewItems.push({
      id: CREW_COST_ITEM_IDS.driverDaily,
      title: `Driver Daily Cost${labelName} (${calc.driverBillableDays} ${calc.driverBillableDays === 1 ? 'day' : 'days'})`,
      category: 'Transport & Fleet',
      costEstimate: calc.driverTotalCost,
      estimatedAmount: calc.driverTotalCost,
      assignedDays: calc.driverBillableDays,
      currency: params.currency,
      costBasis: 'global',
      notes: `${calc.driverBillableDays} billable ${calc.driverBillableDays === 1 ? 'day' : 'days'}${withoutText} × ${sym}${calc.driverDailyCost.toLocaleString()}/day`,
      createdAt,
    });
  }

  if (calc.guideRoomTotalCost > 0) {
    crewItems.push({
      id: CREW_COST_ITEM_IDS.guideRoom,
      title: `Guide Hotel Room with Group (${calc.guideRoomNights} ${calc.guideRoomNights === 1 ? 'night' : 'nights'})`,
      category: 'Accommodations',
      costEstimate: calc.guideRoomTotalCost,
      estimatedAmount: calc.guideRoomTotalCost,
      assignedDays: calc.guideRoomNights,
      currency: params.currency,
      costBasis: 'global',
      notes: `${calc.guideRoomNights} ${calc.guideRoomNights === 1 ? 'night' : 'nights'} with group × ${sym}${calc.guideRoomNightlyCost.toLocaleString()}/night`,
      createdAt,
    });
  }

  if (calc.driverRoomTotalCost > 0) {
    crewItems.push({
      id: CREW_COST_ITEM_IDS.driverRoom,
      title: `Driver Hotel Room with Group (${calc.driverRoomNights} ${calc.driverRoomNights === 1 ? 'night' : 'nights'})`,
      category: 'Accommodations',
      costEstimate: calc.driverRoomTotalCost,
      estimatedAmount: calc.driverRoomTotalCost,
      assignedDays: calc.driverRoomNights,
      currency: params.currency,
      costBasis: 'global',
      notes: `${calc.driverRoomNights} ${calc.driverRoomNights === 1 ? 'night' : 'nights'} with group × ${sym}${calc.driverRoomNightlyCost.toLocaleString()}/night`,
      createdAt,
    });
  }

  return [...crewItems, ...preservedManualItems];
}
