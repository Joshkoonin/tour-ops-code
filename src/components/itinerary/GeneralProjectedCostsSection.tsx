import React, { useState, useMemo } from 'react';
import {
  DollarSign,
  TrendingUp,
  Plus,
  Trash2,
  Edit2,
  Bus,
  UserCheck,
  Shield,
  Utensils,
  MapPin,
  Building,
  Info,
  CheckCircle2,
  AlertCircle,
  FileText,
  Lock,
  Layers,
  Sparkles,
  X,
  CreditCard,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Itinerary, GeneralProjectedCostItem, CurrencyCode, ItineraryActivity, TourCrewCostConfig } from '../../types';
import { getTourContractRevenue, calculateTourFixedAndUnitCosts } from '../../utils/financialCalculations';
import { CostBreakdownModal } from './CostBreakdownModal';
import { FreePlacesModal } from './FreePlacesModal';
import { checkSupplierBlockedForDates, formatShortBlockLabel } from '../../utils/guideAvailability';
import {
  calculateTourCrewCosts,
  getCurrencySymbol,
  hasAnyCrewCostConfigured,
  normalizeCrewCostConfig,
  syncCrewCostsIntoGeneralProjectedCosts,
} from '../../utils/crewCostUtils';
import { TourCrewCostsSetupSection } from './TourCrewCostsSetupSection';

interface GeneralProjectedCostsSectionProps {
  trip: Itinerary;
  onUpdateTrip: (updated: Itinerary) => void;
}

const CATEGORY_ICONS: Record<string, React.FC<{ className?: string }>> = {
  'Transport & Fleet': Bus,
  'Guide / Tour Director': UserCheck,
  'Accommodations': Building,
  'Security & VIP Handling': Shield,
  'Catering & Dining': Utensils,
  'Attractions & Permits': MapPin,
  'General Logistics': Layers,
  'Other': DollarSign,
};

const COMMON_PRESETS = [
  {
    title: 'Dedicated VIP 35-Seat Executive Coach & Driver (Full Tour)',
    category: 'Transport & Fleet' as const,
    estimatedAmount: 4800,
    notes: 'Includes unlimited tour mileage, fuel, driver hotel lodging and daily per-diem.',
  },
  {
    title: 'Master Tour Director / Certified Lead Guide Honorarium',
    category: 'Guide / Tour Director' as const,
    estimatedAmount: 3500,
    notes: 'Licensed senior expert guide for full itinerary duration with personal headset transmitter system.',
  },
  {
    title: 'VIP Airport Meet & Assist with Fast-Track Tarmac Chauffeur',
    category: 'Security & VIP Handling' as const,
    estimatedAmount: 1200,
    notes: 'Priority immigration clearance, passport VIP lounge access and luggage porterage for entire party.',
  },
  {
    title: 'National Parks & UNESCO Sites All-Access Permits & Passes',
    category: 'Attractions & Permits' as const,
    estimatedAmount: 950,
    notes: 'Pre-arranged priority admission credentials and private docent rights across all itinerary locations.',
  },
  {
    title: 'Dedicated Security Detail & First-Aid Certified Chaperone',
    category: 'Security & VIP Handling' as const,
    estimatedAmount: 2200,
    notes: '24/7 discrete security presence and communications radio coordination.',
  },
];

export const GeneralProjectedCostsSection: React.FC<GeneralProjectedCostsSectionProps> = ({
  trip,
  onUpdateTrip,
}) => {
  const { hasFullFinancialView, suppliers, hotels, itineraries, supplierBookings, convertCurrency, formatMoney } = useApp();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isFreePlacesModalOpen, setIsFreePlacesModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [isBreakdownModalOpen, setIsBreakdownModalOpen] = useState(false);
  const [breakdownData, setBreakdownData] = useState<{title: string, type: 'activity' | 'general', data: any[]}>({title: '', type: 'activity', data: []});
  const [activeTab, setActiveTab] = useState<'global' | 'perPerson' | 'totalPerPerson' | 'totalGroupPerPerson'>('global');
  const [isCrewCostsEditorOpen, setIsCrewCostsEditorOpen] = useState(false);
  const [draftCrewConfig, setDraftCrewConfig] = useState<TourCrewCostConfig>(() =>
    normalizeCrewCostConfig(trip.crewCostConfig)
  );

  const tourCosts = useMemo(() => {
    return calculateTourFixedAndUnitCosts(trip, hotels, convertCurrency, trip.currency);
  }, [trip, hotels, convertCurrency]);

  const savedCrewCalc = useMemo(
    () => calculateTourCrewCosts(trip.crewCostConfig, trip.days?.length || 0),
    [trip.crewCostConfig, trip.days?.length]
  );

  const handleOpenCrewCostsEditor = () => {
    setDraftCrewConfig(normalizeCrewCostConfig(trip.crewCostConfig));
    setIsCrewCostsEditorOpen((prev) => !prev);
  };

  const handleSaveCrewCosts = () => {
    const normalized = normalizeCrewCostConfig(draftCrewConfig);
    const syncedList = syncCrewCostsIntoGeneralProjectedCosts(
      trip.generalProjectedCosts,
      normalized,
      {
        totalTourDays: trip.days?.length || 0,
        currency: trip.currency || 'USD',
        guideSupplierId: trip.guideSupplierId,
        guideName: trip.guideName,
        driverName: trip.driverName,
      }
    );
    onUpdateTrip({
      ...trip,
      crewCostConfig: hasAnyCrewCostConfigured(normalized) ? normalized : undefined,
      generalProjectedCosts: syncedList,
      lastUpdated: new Date().toISOString(),
    });
    setIsCrewCostsEditorOpen(false);
  };

  // Form State
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GeneralProjectedCostItem['category']>('Transport & Fleet');
  const [supplierId, setSupplierId] = useState('');
  const [estimatedAmount, setEstimatedAmount] = useState<number>(1500);
  const [currency, setCurrency] = useState<CurrencyCode>(trip.currency || 'USD');
  const [costBasis, setCostBasis] = useState<'global' | 'perPerson'>('global');
  const [assignedDays, setAssignedDays] = useState<number>(trip.days?.length || 1);
  const [notes, setNotes] = useState('');
  const [supplierClashError, setSupplierClashError] = useState<string | null>(null);

  const selectedSupplierBlock = useMemo(() => {
    if (!supplierId) return null;
    const res = checkSupplierBlockedForDates({
      supplierId,
      startDate: trip.startDate,
      endDate: trip.endDate,
      mode: 'booking',
      suppliers,
      itineraries,
      supplierBookings,
      excludeTripId: trip.id,
    });
    return res.isBlocked ? res : null;
  }, [supplierId, trip.startDate, trip.endDate, suppliers, itineraries, supplierBookings, trip.id]);

  // If user lacks financial permissions, show restricted notice or nothing
  if (!hasFullFinancialView) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-500 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-400" />
          <span>Projected Financial Cost Projections &amp; Margin Estimation are restricted to <strong>Full Financial View</strong> staff.</span>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-200 px-2 py-0.5 rounded text-slate-700">
          Restricted View
        </span>
      </div>
    );
  }

  const generalCosts: GeneralProjectedCostItem[] = trip.generalProjectedCosts || [];

  // Projected Costs broken down by total group cost
  const partySize = trip.partySize || 1;
  const totalProjectedCostsUSD = tourCosts.totalFixedCost + (tourCosts.totalPerPersonCost * partySize);
  
  // Re-define for KPI strip (keep compatible with existing UI)
  const totalActivityCostsUSD = tourCosts.globalActivityCosts + (tourCosts.perPersonActivityCosts * partySize);
  const totalGeneralCostsUSD = tourCosts.generalFixedCosts + (tourCosts.generalPerPersonCosts * partySize);
  const totalHotelCostsUSD = (tourCosts.hotelPerPersonCosts * partySize);
  
  const specificItemsTotalUSD = totalActivityCostsUSD;
  const generalCostsTotalUSD = totalGeneralCostsUSD;

  // Tour contract / quoted price in USD
  const tourContractPriceUSD = convertCurrency(getTourContractRevenue(trip), trip.currency || 'USD', 'USD');

  // Projected Gross Profit & Margin
  const projectedGrossProfitUSD = tourContractPriceUSD - totalProjectedCostsUSD;
  const projectedGrossMarginPercent = tourContractPriceUSD > 0
    ? Math.round((projectedGrossProfitUSD / tourContractPriceUSD) * 1000) / 10
    : 0;

  const handleOpenAddModal = (preset?: typeof COMMON_PRESETS[0]) => {
    if (preset) {
      setTitle(preset.title);
      setCategory(preset.category);
      setEstimatedAmount(preset.estimatedAmount);
      setNotes(preset.notes);
    } else {
      setTitle('');
      setCategory('Transport & Fleet');
      setEstimatedAmount(2500);
      setNotes('');
    }
    setSupplierId('');
    setSupplierClashError(null);
    setCurrency(trip.currency || 'USD');
    setAssignedDays(trip.days?.length || 1);
    setEditingItemId(null);
    setIsAddModalOpen(true);
  };


  const handleOpenEditModal = (item: GeneralProjectedCostItem) => {
    setEditingItemId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setSupplierId(item.supplierId || '');
    setSupplierClashError(null);
    setEstimatedAmount(item.estimatedAmount || 0);
    setCurrency(item.currency);
    setCostBasis(item.costBasis || 'global');
    setAssignedDays(item.assignedDays || trip.days?.length || 1);
    setNotes(item.notes || '');
    setIsAddModalOpen(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || estimatedAmount <= 0) return;

    if (selectedSupplierBlock?.isBlocked) {
      setSupplierClashError(
        selectedSupplierBlock.reason ||
          'This guide or lone provider is already committed on overlapping tour dates.'
      );
      return;
    }
    setSupplierClashError(null);

    let updatedList: GeneralProjectedCostItem[];

    if (editingItemId) {
      updatedList = generalCosts.map((item) =>
        item.id === editingItemId
          ? {
              ...item,
              title: title.trim(),
              category,
              supplierId: supplierId || undefined,
              estimatedAmount: Number(estimatedAmount),
              costEstimate: Number(estimatedAmount),
              currency,
              costBasis,
              assignedDays: Number(assignedDays) || undefined,
              notes: notes.trim() || undefined,
            }
          : item
      );
    } else {
      const newItem: GeneralProjectedCostItem = {
        id: `gpc-${Date.now()}`,
        title: title.trim(),
        category,
        supplierId: supplierId || undefined,
        estimatedAmount: Number(estimatedAmount),
        currency,
        costBasis,
        assignedDays: Number(assignedDays) || undefined,
        notes: notes.trim() || undefined,
        createdAt: new Date().toISOString().split('T')[0],
        costEstimate: Number(estimatedAmount),
      };
      updatedList = [...generalCosts, newItem];
    }

    onUpdateTrip({
      ...trip,
      generalProjectedCosts: updatedList,
      lastUpdated: new Date().toISOString(),
    });

    setIsAddModalOpen(false);
    setEditingItemId(null);
  };

  const handleDeleteItem = (id: string) => {
    const updatedList = generalCosts.filter((item) => item.id !== id);
    onUpdateTrip({
      ...trip,
      generalProjectedCosts: updatedList,
      lastUpdated: new Date().toISOString(),
    });
  };

  return (
    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6 animate-fade-in">
      {/* Top Header & Overview */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-700 flex items-center justify-center font-black">
            <TrendingUp className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900">
                Proposed Itinerary Quotation
              </span>
              <span className="text-xs text-slate-400 font-medium">
                Full Financial View Access
              </span>
            </div>
            <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
              Projected Tour Profit &amp; General Projected Costs
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleOpenAddModal()}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 text-amber-400" />
          <span>Add General Projected Cost</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          className={`pb-3 px-1 text-xs font-bold border-b-2 transition-colors ${activeTab === 'global' ? 'border-amber-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('global')}
        >
          Global Costs
        </button>
        <button
          className={`pb-3 px-1 text-xs font-bold border-b-2 transition-colors ${activeTab === 'perPerson' ? 'border-amber-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('perPerson')}
        >
          Per-Person Costs
        </button>
        <button
          className={`pb-3 px-1 text-xs font-bold border-b-2 transition-colors ${activeTab === 'totalPerPerson' ? 'border-amber-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('totalPerPerson')}
        >
          Total Per-Person
        </button>
        <button
          className={`pb-3 px-1 text-xs font-bold border-b-2 transition-colors ${activeTab === 'totalGroupPerPerson' ? 'border-amber-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('totalGroupPerPerson')}
        >
          Total Group Per-Person
        </button>
      </div>

      {/* Free Places & Guide/Driver Global Costs Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900">Partner Free Places</h4>
              <p className="text-[11px] text-slate-500">
                {trip.freePlaces?.count || 0} places allocated to {trip.freePlaces?.agencyName || 'partner agency'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFreePlacesModalOpen(true)}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-lg shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            {trip.freePlaces ? 'Edit Allocation' : 'Add Free Place'}
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900">Guide &amp; Driver Daily + Room Global Costs</h4>
              <p className="text-[11px] text-slate-500">
                {savedCrewCalc.totalCrewGlobalCost > 0
                  ? `Daily: ${getCurrencySymbol(trip.currency || 'USD')}${savedCrewCalc.totalDailyCrewCost.toLocaleString()} · Rooms: ${getCurrencySymbol(trip.currency || 'USD')}${savedCrewCalc.totalCrewRoomsCost.toLocaleString()} · Total: ${getCurrencySymbol(trip.currency || 'USD')}${savedCrewCalc.totalCrewGlobalCost.toLocaleString()} ${trip.currency || 'USD'}`
                  : 'Configure guide & driver daily fees, non-service days, and hotel room nights'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenCrewCostsEditor}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs rounded-lg shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            {isCrewCostsEditorOpen ? 'Close' : savedCrewCalc.totalCrewGlobalCost > 0 ? 'Edit Crew Costs' : 'Set Crew Costs'}
          </button>
        </div>
      </div>

      {isCrewCostsEditorOpen && (
        <div className="space-y-3 p-4 bg-white border-2 border-amber-300 rounded-2xl shadow-xs">
          <TourCrewCostsSetupSection
            value={draftCrewConfig}
            onChange={setDraftCrewConfig}
            totalTourDays={trip.days?.length || 1}
            currency={trip.currency || 'USD'}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCrewCostsEditorOpen(false)}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCrewCosts}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save &amp; Sync to Global Costs</span>
            </button>
          </div>
        </div>
      )}

      {/* Isolation Notice Banner */}
      <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <span className="font-bold">Quotation Planning Only &bull; Isolated from Actual Ledger:</span>
          <p className="text-[11px] text-amber-900/90 leading-relaxed">
            These projected item and general costs (bus, guide, permits) are stored solely for this proposed itinerary to allow full financial view members to quote and calculate projected profit. They <strong>do NOT affect actual agency business expenses, profit margin %, or the executive dashboard</strong> until the tour is confirmed and supplier invoices are officially added.
          </p>
        </div>
      </div>

      {/* Projected Financial KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-7 gap-3">
        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Client Package Price
          </span>
          <div className="text-lg font-black text-slate-900 mt-1">
            {formatMoney(tourContractPriceUSD, 'USD')}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            {trip.totalClientPrice.toLocaleString()} {trip.currency}
          </span>
        </div>

        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Per-Person
          </span>
          <div className="text-lg font-black text-slate-900 mt-1">
            {formatMoney(tourCosts.totalPerPersonCost, 'USD')}
          </div>
        </div>

        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Total Group Per-Person
          </span>
          <div className="text-lg font-black text-slate-900 mt-1">
            {formatMoney(tourCosts.totalPerPersonCost * partySize, 'USD')}
          </div>
        </div>

        <div 
          className="p-4 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer hover:border-amber-400 transition-colors"
          onClick={() => {
            const activitiesWithCost = trip.days.flatMap(d => d.activities).filter(a => (a.ourCost ?? a.costEstimate ?? 0) > 0);
            setBreakdownData({ title: 'Activity Costs Breakdown', type: 'activity', data: activitiesWithCost });
            setIsBreakdownModalOpen(true);
          }}
        >
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Activity Costs (Our Cost)
          </span>
          <div className="text-lg font-black text-slate-900 mt-1">
            {formatMoney(specificItemsTotalUSD, 'USD')}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            Sum of activity our costs
          </span>
        </div>

        <div 
          className="p-4 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer hover:border-amber-400 transition-colors"
          onClick={() => {
            setBreakdownData({ title: 'General Projected Costs Breakdown', type: 'general', data: generalCosts });
            setIsBreakdownModalOpen(true);
          }}
        >
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            General Tour Costs
          </span>
          <div className="text-lg font-black text-slate-900 mt-1">
            {formatMoney(generalCostsTotalUSD, 'USD')}
          </div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">
            {generalCosts.length} items (Bus, Guide, etc.)
          </span>
        </div>

        <CostBreakdownModal 
          isOpen={isBreakdownModalOpen} 
          onClose={() => setIsBreakdownModalOpen(false)} 
          title={breakdownData.title}
          type={breakdownData.type}
          data={breakdownData.data}
          trip={trip}
          convertCurrency={(a, f, t) => convertCurrency(a, f as CurrencyCode, t as CurrencyCode)}
          formatMoney={(a, c) => formatMoney(a, c as CurrencyCode)}
        />

        <div className={`p-4 rounded-2xl border ${trip.status === 'completed and reconciled' ? 'bg-indigo-50 border-indigo-200' : 'bg-emerald-50 border-emerald-200'}`}>
          <span className={`text-[10px] font-bold uppercase tracking-wider block ${trip.status === 'completed and reconciled' ? 'text-indigo-900' : 'text-emerald-800'}`}>
            {trip.status === 'completed and reconciled' ? 'Actual Reconciled Profit (P&L)' : 'Projected Gross Profit'}
          </span>
          <div className={`text-lg font-black mt-1 ${trip.status === 'completed and reconciled' ? 'text-indigo-700' : 'text-emerald-700'}`}>
            {projectedGrossProfitUSD >= 0 ? '+' : ''}{formatMoney(projectedGrossProfitUSD, 'USD')}
          </div>
          <span className={`text-[10px] font-semibold mt-0.5 block ${trip.status === 'completed and reconciled' ? 'text-indigo-900' : 'text-emerald-800'}`}>
            {trip.status === 'completed and reconciled' ? 'Reconciled & applied to actual P&L' : 'Quoted price - Projected costs'}
          </span>
        </div>

        <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
            Projected Margin %
          </span>
          <div className="text-lg font-black text-amber-400 mt-1">
            {projectedGrossMarginPercent}%
          </div>
          <span className="text-[10px] text-slate-300 mt-0.5 block">
            Target &gt; 35% margin
          </span>
        </div>
      </div>

      {/* Cost Items Table */}
      <div className="space-y-3">
        {/* ... (rest of the table rendering) ... */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Item &amp; Details</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Cost</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(activeTab === 'global' ? tourCosts.fixedBreakdown : tourCosts.unitBreakdown).map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="font-bold text-slate-900 text-xs">{item.title}</div>
                    {item.details && <div className="text-[10px] text-slate-500">{item.details}</div>}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      {item.category}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                    {formatMoney(item.amount, item.currency)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    {/* Only show actions for general costs items if applicable, otherwise keep empty */}
                    {item.id.startsWith('gpc-') && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const originalItem = generalCosts.find(g => g.id === item.id);
                            if (originalItem) handleOpenEditModal(originalItem);
                          }}
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {editingItemId ? 'Edit General Projected Cost' : 'Add General Projected Cost'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tour-wide projection for {trip.title} (Bus, Guide, Logistics)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Item Description / Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dedicated 35-Seat Executive Coach (5 Days)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="Transport & Fleet">🚌 Transport &amp; Fleet</option>
                    <option value="Guide / Tour Director">👤 Guide / Tour Director</option>
                    <option value="Accommodations">🏨 Accommodations</option>
                    <option value="Security & VIP Handling">🛡️ Security &amp; VIP Handling</option>
                    <option value="Catering & Dining">🍽️ Catering &amp; Dining</option>
                    <option value="Attractions & Permits">🎟️ Attractions &amp; Permits</option>
                    <option value="General Logistics">📦 General Logistics</option>
                    <option value="Other">💼 Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Assigned Supplier (Optional)
                  </label>
                  <select
                    value={supplierId}
                    onChange={(e) => {
                      setSupplierId(e.target.value);
                      setSupplierClashError(null);
                    }}
                    className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="">-- No Direct Supplier --</option>
                    {suppliers.map((s) => {
                      const block = checkSupplierBlockedForDates({
                        supplierId: s.id,
                        startDate: trip.startDate,
                        endDate: trip.endDate,
                        mode: 'booking',
                        suppliers,
                        itineraries,
                        supplierBookings,
                        excludeTripId: trip.id,
                      });
                      const isBlocked = block.isBlocked;
                      return (
                        <option key={s.id} value={s.id} disabled={isBlocked && supplierId !== s.id}>
                          {isBlocked ? `🔒 ${s.name} — ${formatShortBlockLabel(block)}` : `${s.name} (${s.category})`}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {(selectedSupplierBlock || supplierClashError) && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{supplierClashError || selectedSupplierBlock?.reason}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Estimated Projected Cost *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    value={estimatedAmount}
                    onChange={(e) => setEstimatedAmount(e.target.value === '' ? 0 : Number(e.target.value))}
                    className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="ILS">ILS (₪)</option>
                    <option value="CHF">CHF (Fr)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Cost Basis
                </label>
                <div className="flex gap-4 mt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                    <input
                      type="radio"
                      checked={costBasis === 'global'}
                      onChange={() => setCostBasis('global')}
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    Global Cost (Total)
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                    <input
                      type="radio"
                      checked={costBasis === 'perPerson'}
                      onChange={() => setCostBasis('perPerson')}
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    Per Person Cost
                  </label>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Operational Notes &amp; Specifications
                </label>
                <textarea
                  rows={2}
                  placeholder="Special stipulations, vehicle size, driver overtime provisions, etc..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(selectedSupplierBlock?.isBlocked)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-400" />
                  <span>{editingItemId ? 'Update Projected Cost' : 'Save Projected Cost'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <FreePlacesModal
        isOpen={isFreePlacesModalOpen}
        onClose={() => setIsFreePlacesModalOpen(false)}
        trip={trip}
        onSave={(freePlaces) => {
          onUpdateTrip({ ...trip, freePlaces, lastUpdated: new Date().toISOString() });
          setIsFreePlacesModalOpen(false);
        }}
      />
    </div>
  );
};
