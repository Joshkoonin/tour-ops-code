import React, { useMemo, useState } from 'react';
import {
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Search,
  Edit3,
  Trash2,
  Copy,
  Bell,
  Calendar,
  Ticket,
  User,
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
  FileText,
  ArrowRight,
  ExternalLink,
  Filter,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  FlightLegDetails,
  FlightPaymentStatus,
  ItineraryFlight,
} from '../../types';

const PAYMENT_STATUS_OPTIONS: FlightPaymentStatus[] = [
  'Pending',
  'Partially Paid',
  'Paid',
  'Not Required',
  'Overdue',
];

const REMINDER_OFFSETS = [14, 7, 3, 1] as const;

function subtractDaysIso(isoDate: string, days: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  if (Number.isNaN(dt.getTime())) return null;
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatShortDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatMonthDay(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function getDaysUntil(isoDate?: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

function cleanLeg(leg: FlightLegDetails): FlightLegDetails | undefined {
  const cleaned: FlightLegDetails = {};
  if (leg.airline?.trim()) cleaned.airline = leg.airline.trim();
  if (leg.flightNumber?.trim()) cleaned.flightNumber = leg.flightNumber.trim();
  if (leg.departureAirport?.trim()) cleaned.departureAirport = leg.departureAirport.trim();
  if (leg.arrivalAirport?.trim()) cleaned.arrivalAirport = leg.arrivalAirport.trim();
  if (leg.departureDate?.trim()) cleaned.departureDate = leg.departureDate.trim();
  if (leg.departureTime?.trim()) cleaned.departureTime = leg.departureTime.trim();
  if (leg.arrivalDate?.trim()) cleaned.arrivalDate = leg.arrivalDate.trim();
  if (leg.arrivalTime?.trim()) cleaned.arrivalTime = leg.arrivalTime.trim();
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function paymentStatusBadgeClass(status?: FlightPaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Partially Paid':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Overdue':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Not Required':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

interface FlightFormState {
  tripId: string;
  groupLabel: string;
  bookingReference: string;
  ticketsPurchased: string;
  arrivalFlight: FlightLegDetails;
  departureFlight: FlightLegDetails;
  depositPaymentDeadline: string;
  depositDeadlineAssigneeId: string;
  depositPaymentStatus: FlightPaymentStatus | '';
  lastDayToReduceNumbers: string;
  reduceNumbersAssigneeId: string;
  lastDayToPayBalance: string;
  payBalanceAssigneeId: string;
  balancePaymentStatus: FlightPaymentStatus | '';
  lastDayToSubmitNames: string;
  submitNamesAssigneeId: string;
  notes: string;
}

const emptyLeg = (): FlightLegDetails => ({
  airline: '',
  flightNumber: '',
  departureAirport: '',
  arrivalAirport: '',
  departureDate: '',
  departureTime: '',
  arrivalDate: '',
  arrivalTime: '',
});

const emptyForm = (defaultTripId: string): FlightFormState => ({
  tripId: defaultTripId,
  groupLabel: '',
  bookingReference: '',
  ticketsPurchased: '',
  arrivalFlight: emptyLeg(),
  departureFlight: emptyLeg(),
  depositPaymentDeadline: '',
  depositDeadlineAssigneeId: '',
  depositPaymentStatus: '',
  lastDayToReduceNumbers: '',
  reduceNumbersAssigneeId: '',
  lastDayToPayBalance: '',
  payBalanceAssigneeId: '',
  balancePaymentStatus: '',
  lastDayToSubmitNames: '',
  submitNamesAssigneeId: '',
  notes: '',
});

export const FlightsManager: React.FC = () => {
  const {
    flights,
    addFlight,
    updateFlight,
    deleteFlight,
    itineraries,
    staff,
    currentUser,
    tasks,
    setActiveView,
  } = useApp();

  const [selectedTripFilter, setSelectedTripFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'UPCOMING_DEADLINES' | 'DEPOSIT_PENDING' | 'BALANCE_PENDING'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFlight, setEditingFlight] = useState<ItineraryFlight | null>(null);
  const [form, setForm] = useState<FlightFormState>(() =>
    emptyForm(itineraries[0]?.id || '')
  );
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const defaultAssigneeId = useMemo(() => {
    if (currentUser?.id) return currentUser.id;
    return staff[0]?.id || '';
  }, [currentUser, staff]);

  const tripById = useMemo(() => {
    return new Map(itineraries.map((it) => [it.id, it]));
  }, [itineraries]);

  const staffById = useMemo(() => {
    return new Map(staff.map((s) => [s.id, s]));
  }, [staff]);

  const getDefaultAssigneeForTrip = (tripId: string): string => {
    const trip = tripById.get(tripId);
    if (trip?.leadStaffId && staffById.has(trip.leadStaffId)) {
      return trip.leadStaffId;
    }
    return defaultAssigneeId;
  };

  const openCreateModal = (preselectedTripId?: string) => {
    const targetTripId =
      preselectedTripId && preselectedTripId !== 'ALL'
        ? preselectedTripId
        : selectedTripFilter !== 'ALL'
        ? selectedTripFilter
        : itineraries[0]?.id || '';
    setEditingFlight(null);
    setForm(emptyForm(targetTripId));
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (flight: ItineraryFlight) => {
    setEditingFlight(flight);
    setForm({
      tripId: flight.tripId,
      groupLabel: flight.groupLabel || '',
      bookingReference: flight.bookingReference || '',
      ticketsPurchased:
        flight.ticketsPurchased !== undefined ? String(flight.ticketsPurchased) : '',
      arrivalFlight: {
        ...emptyLeg(),
        ...(flight.arrivalFlight || {}),
      },
      departureFlight: {
        ...emptyLeg(),
        ...(flight.departureFlight || {}),
      },
      depositPaymentDeadline: flight.depositPaymentDeadline || '',
      depositDeadlineAssigneeId: flight.depositDeadlineAssigneeId || '',
      depositPaymentStatus: flight.depositPaymentStatus || '',
      lastDayToReduceNumbers: flight.lastDayToReduceNumbers || '',
      reduceNumbersAssigneeId: flight.reduceNumbersAssigneeId || '',
      lastDayToPayBalance: flight.lastDayToPayBalance || '',
      payBalanceAssigneeId: flight.payBalanceAssigneeId || '',
      balancePaymentStatus: flight.balancePaymentStatus || '',
      lastDayToSubmitNames: flight.lastDayToSubmitNames || '',
      submitNamesAssigneeId: flight.submitNamesAssigneeId || '',
      notes: flight.notes || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleDuplicateFlight = async (flight: ItineraryFlight) => {
    const now = new Date().toISOString();
    const copyId = `flight-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const duplicated: ItineraryFlight = {
      ...flight,
      id: copyId,
      groupLabel: flight.groupLabel ? `${flight.groupLabel} (Copy)` : 'Flight Group (Copy)',
      createdAt: now,
      updatedAt: now,
    };
    await addFlight(duplicated);
    showToast('Flight group duplicated with synced reminders.');
  };

  const handleDeleteFlight = async (id: string) => {
    await deleteFlight(id);
    setDeleteConfirmId(null);
    showToast('Flight group and its scheduled reminders were removed.');
  };

  const handleDeadlineDateChange = (
    dateField:
      | 'depositPaymentDeadline'
      | 'lastDayToReduceNumbers'
      | 'lastDayToPayBalance'
      | 'lastDayToSubmitNames',
    assigneeField:
      | 'depositDeadlineAssigneeId'
      | 'reduceNumbersAssigneeId'
      | 'payBalanceAssigneeId'
      | 'submitNamesAssigneeId',
    value: string
  ) => {
    setForm((prev) => ({
      ...prev,
      [dateField]: value,
      [assigneeField]:
        value && !prev[assigneeField]
          ? getDefaultAssigneeForTrip(prev.tripId)
          : prev[assigneeField],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.tripId) {
      setFormError('Please select a tour for this flight group.');
      return;
    }

    let parsedTickets: number | undefined = undefined;
    if (form.ticketsPurchased.trim() !== '') {
      const n = Number(form.ticketsPurchased);
      if (!Number.isFinite(n) || n < 0 || n > 10000) {
        setFormError('Number of tickets purchased must be a valid number between 0 and 10,000.');
        return;
      }
      parsedTickets = Math.round(n);
    }

    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const flightRecord: ItineraryFlight = {
        id:
          editingFlight?.id ||
          `flight-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tripId: form.tripId,
        groupLabel: form.groupLabel.trim() || undefined,
        bookingReference: form.bookingReference.trim() || undefined,
        arrivalFlight: cleanLeg(form.arrivalFlight),
        departureFlight: cleanLeg(form.departureFlight),
        ticketsPurchased: parsedTickets,
        depositPaymentDeadline: form.depositPaymentDeadline || undefined,
        depositDeadlineAssigneeId:
          form.depositPaymentDeadline && form.depositDeadlineAssigneeId
            ? form.depositDeadlineAssigneeId
            : form.depositDeadlineAssigneeId || undefined,
        depositPaymentStatus: form.depositPaymentStatus || undefined,
        lastDayToReduceNumbers: form.lastDayToReduceNumbers || undefined,
        reduceNumbersAssigneeId:
          form.lastDayToReduceNumbers && form.reduceNumbersAssigneeId
            ? form.reduceNumbersAssigneeId
            : form.reduceNumbersAssigneeId || undefined,
        lastDayToPayBalance: form.lastDayToPayBalance || undefined,
        payBalanceAssigneeId:
          form.lastDayToPayBalance && form.payBalanceAssigneeId
            ? form.payBalanceAssigneeId
            : form.payBalanceAssigneeId || undefined,
        balancePaymentStatus: form.balancePaymentStatus || undefined,
        lastDayToSubmitNames: form.lastDayToSubmitNames || undefined,
        submitNamesAssigneeId:
          form.lastDayToSubmitNames && form.submitNamesAssigneeId
            ? form.submitNamesAssigneeId
            : form.submitNamesAssigneeId || undefined,
        notes: form.notes.trim() || undefined,
        createdAt: editingFlight?.createdAt || now,
        updatedAt: now,
      };

      if (editingFlight) {
        await updateFlight(flightRecord);
        showToast('Flight group updated & staff deadline reminders synced.');
      } else {
        await addFlight(flightRecord);
        showToast('Flight group saved & staff deadline reminders scheduled.');
      }
      setIsModalOpen(false);
      setEditingFlight(null);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save flight group. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // Compute active deadline summaries for filtering & KPI cards
  const getFlightDeadlines = (f: ItineraryFlight) => {
    const items = [
      {
        key: 'deposit',
        label: 'Deposit Payment Deadline',
        shortLabel: 'Deposit Due',
        date: f.depositPaymentDeadline,
        assigneeId: f.depositDeadlineAssigneeId,
        paymentStatus: f.depositPaymentStatus,
        isSettled:
          f.depositPaymentStatus === 'Paid' || f.depositPaymentStatus === 'Not Required',
      },
      {
        key: 'reduce',
        label: 'Last Day to Reduce Numbers',
        shortLabel: 'Reduce Numbers',
        date: f.lastDayToReduceNumbers,
        assigneeId: f.reduceNumbersAssigneeId,
        paymentStatus: undefined,
        isSettled: false,
      },
      {
        key: 'balance',
        label: 'Last Day to Pay Balance',
        shortLabel: 'Pay Balance',
        date: f.lastDayToPayBalance,
        assigneeId: f.payBalanceAssigneeId,
        paymentStatus: f.balancePaymentStatus,
        isSettled:
          f.balancePaymentStatus === 'Paid' || f.balancePaymentStatus === 'Not Required',
      },
      {
        key: 'names',
        label: 'Last Day to Submit Names',
        shortLabel: 'Submit Names',
        date: f.lastDayToSubmitNames,
        assigneeId: f.submitNamesAssigneeId,
        paymentStatus: undefined,
        isSettled: false,
      },
    ];
    return items;
  };

  const filteredFlights = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return flights
      .filter((f) => {
        if (selectedTripFilter !== 'ALL' && f.tripId !== selectedTripFilter) {
          return false;
        }
        if (statusFilter === 'DEPOSIT_PENDING') {
          const isPending =
            f.depositPaymentStatus === 'Pending' ||
            f.depositPaymentStatus === 'Overdue' ||
            f.depositPaymentStatus === 'Partially Paid' ||
            (Boolean(f.depositPaymentDeadline) &&
              f.depositPaymentStatus !== 'Paid' &&
              f.depositPaymentStatus !== 'Not Required');
          if (!isPending) return false;
        } else if (statusFilter === 'BALANCE_PENDING') {
          const isPending =
            f.balancePaymentStatus === 'Pending' ||
            f.balancePaymentStatus === 'Overdue' ||
            f.balancePaymentStatus === 'Partially Paid' ||
            (Boolean(f.lastDayToPayBalance) &&
              f.balancePaymentStatus !== 'Paid' &&
              f.balancePaymentStatus !== 'Not Required');
          if (!isPending) return false;
        } else if (statusFilter === 'UPCOMING_DEADLINES') {
          const deadlines = getFlightDeadlines(f);
          const hasUpcoming = deadlines.some((d) => {
            if (!d.date || d.isSettled) return false;
            const days = getDaysUntil(d.date);
            return days !== null && days <= 14;
          });
          if (!hasUpcoming) return false;
        }

        if (q) {
          const trip = tripById.get(f.tripId);
          const haystack = [
            f.groupLabel,
            f.bookingReference,
            f.notes,
            trip?.code,
            trip?.title,
            trip?.tourName,
            trip?.destination,
            f.arrivalFlight?.airline,
            f.arrivalFlight?.flightNumber,
            f.arrivalFlight?.departureAirport,
            f.arrivalFlight?.arrivalAirport,
            f.departureFlight?.airline,
            f.departureFlight?.flightNumber,
            f.departureFlight?.departureAirport,
            f.departureFlight?.arrivalAirport,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const tripA = tripById.get(a.tripId)?.startDate || '9999-12-31';
        const tripB = tripById.get(b.tripId)?.startDate || '9999-12-31';
        if (tripA !== tripB) return tripA.localeCompare(tripB);
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
  }, [flights, selectedTripFilter, statusFilter, searchQuery, tripById]);

  // Group filtered flights by tour
  const groupedByTrip = useMemo(() => {
    const groups = new Map<string, ItineraryFlight[]>();
    for (const fl of filteredFlights) {
      const list = groups.get(fl.tripId) || [];
      list.push(fl);
      groups.set(fl.tripId, list);
    }
    return Array.from(groups.entries());
  }, [filteredFlights]);

  // KPI metrics
  const kpis = useMemo(() => {
    const scope =
      selectedTripFilter === 'ALL'
        ? flights
        : flights.filter((f) => f.tripId === selectedTripFilter);
    const totalGroups = scope.length;
    const totalTickets = scope.reduce((sum, f) => sum + (f.ticketsPurchased || 0), 0);
    let upcomingDeadlines = 0;
    let openPaymentCount = 0;
    for (const f of scope) {
      const dls = getFlightDeadlines(f);
      for (const d of dls) {
        if (!d.date || d.isSettled) continue;
        const days = getDaysUntil(d.date);
        if (days !== null && days <= 14) upcomingDeadlines += 1;
      }
      if (
        f.depositPaymentStatus === 'Pending' ||
        f.depositPaymentStatus === 'Overdue' ||
        f.depositPaymentStatus === 'Partially Paid' ||
        f.balancePaymentStatus === 'Pending' ||
        f.balancePaymentStatus === 'Overdue' ||
        f.balancePaymentStatus === 'Partially Paid'
      ) {
        openPaymentCount += 1;
      }
    }
    const activeRemindersCount = tasks.filter(
      (t) =>
        t.status !== 'Completed' &&
        (Boolean(t.linkedFlightId) || t.id.startsWith('flight-rem-')) &&
        (selectedTripFilter === 'ALL' || t.tripId === selectedTripFilter)
    ).length;
    return { totalGroups, totalTickets, upcomingDeadlines, openPaymentCount, activeRemindersCount };
  }, [flights, tasks, selectedTripFilter]);

  const flightCountByTrip = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of flights) {
      counts.set(f.tripId, (counts.get(f.tripId) || 0) + 1);
    }
    return counts;
  }, [flights]);

  const renderReminderPreview = (
    dateValue: string,
    assigneeId: string,
    isSettled?: boolean
  ) => {
    if (!dateValue) return null;
    if (isSettled) {
      return (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Payment marked settled — automatic reminders paused.</span>
        </div>
      );
    }
    if (!assigneeId) {
      return (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Select a staff member to activate the 14, 7, 3, and 1 day reminders.</span>
        </div>
      );
    }
    const assignee = staffById.get(assigneeId);
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] bg-indigo-50/80 border border-indigo-200 rounded-lg px-2.5 py-1.5 text-indigo-900">
        <Bell className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
        <span className="font-bold">Auto-reminders for {assignee?.name || 'Staff'}:</span>
        {REMINDER_OFFSETS.map((days) => {
          const remDate = subtractDaysIso(dateValue, days);
          return (
            <span
              key={days}
              className="px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800 font-semibold"
            >
              {days}d ({formatMonthDay(remDate || undefined)})
            </span>
          );
        })}
      </div>
    );
  };

  const renderLegBox = (
    title: string,
    icon: React.ReactNode,
    leg: FlightLegDetails | undefined,
    accent: 'sky' | 'amber'
  ) => {
    const hasAny =
      leg &&
      Boolean(
        leg.airline ||
          leg.flightNumber ||
          leg.departureAirport ||
          leg.arrivalAirport ||
          leg.departureDate ||
          leg.departureTime ||
          leg.arrivalDate ||
          leg.arrivalTime
      );
    const borderClass =
      accent === 'sky' ? 'border-sky-200/80 bg-sky-50/40' : 'border-amber-200/80 bg-amber-50/40';
    const badgeClass =
      accent === 'sky' ? 'bg-sky-100 text-sky-900' : 'bg-amber-100 text-amber-900';

    return (
      <div className={`rounded-xl border p-3.5 ${borderClass}`}>
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-800">
            {icon}
            <span>{title}</span>
          </div>
          {(leg?.flightNumber || leg?.airline) && (
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${badgeClass}`}>
              {[leg?.airline, leg?.flightNumber].filter(Boolean).join(' • ')}
            </span>
          )}
        </div>

        {!hasAny ? (
          <div className="text-xs text-slate-400 italic py-2">
            No {title.toLowerCase()} entered yet
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            {(leg?.departureAirport || leg?.arrivalAirport) && (
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <span>{leg?.departureAirport || 'TBD'}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{leg?.arrivalAirport || 'TBD'}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/70">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Departure
                </div>
                <div className="font-semibold text-slate-800">
                  {leg?.departureDate ? formatShortDate(leg.departureDate) : ''}
                  {leg?.departureDate && leg?.departureTime ? ' • ' : ''}
                  {leg?.departureTime || (!leg?.departureDate ? '—' : '')}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Arrival
                </div>
                <div className="font-semibold text-slate-800">
                  {leg?.arrivalDate ? formatShortDate(leg.arrivalDate) : ''}
                  {leg?.arrivalDate && leg?.arrivalTime ? ' • ' : ''}
                  {leg?.arrivalTime || (!leg?.arrivalDate ? '—' : '')}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2.5 text-xs font-bold animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-sm">
              <Plane className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Group Flights &amp; Ticketing Deadlines
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Track multiple flight groups per tour, payment statuses, and automatic 14, 7, 3 &amp; 1-day staff deadline reminders.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveView('tasks')}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
          >
            <Bell className="w-4 h-4 text-indigo-600" />
            <span>Flight Reminders ({kpis.activeRemindersCount})</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            disabled={itineraries.length === 0}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-2 transition-all shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>Add Flight Group</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Flight Groups</span>
            <Plane className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{kpis.totalGroups}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Across {selectedTripFilter === 'ALL' ? `${groupedByTrip.length} tours` : 'selected tour'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Tickets Purchased</span>
            <Ticket className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{kpis.totalTickets}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Total seats recorded</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Deadlines ≤ 14 Days</span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div
            className={`text-2xl font-black mt-1 ${
              kpis.upcomingDeadlines > 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {kpis.upcomingDeadlines}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Upcoming or overdue milestones</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Active Auto-Reminders</span>
            <Bell className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-700 mt-1">
            {kpis.activeRemindersCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">14d · 7d · 3d · 1d alerts scheduled</div>
        </div>
      </div>

      {/* Filters & Tour Selector Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by tour, group label, flight #, airport, airline, or PNR..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedTripFilter}
              onChange={(e) => setSelectedTripFilter(e.target.value)}
              className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-hidden focus:border-amber-500 max-w-[260px]"
            >
              <option value="ALL">All Tours ({flights.length} flights)</option>
              {itineraries.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {trip.code} — {trip.tourName || trip.title} ({flightCountByTrip.get(trip.id) || 0})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center bg-slate-100 rounded-xl p-1 gap-1">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'UPCOMING_DEADLINES', label: 'Due ≤ 14d' },
                { id: 'DEPOSIT_PENDING', label: 'Deposit Open' },
                { id: 'BALANCE_PENDING', label: 'Balance Open' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Flights List (Grouped by Tour) */}
      {groupedByTrip.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Plane className="w-7 h-7" />
          </div>
          <h3 className="text-base font-extrabold text-slate-900">
            {flights.length === 0
              ? 'No group flights recorded yet'
              : 'No flight groups match your current filters'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {flights.length === 0
              ? 'Add arrival and departure flights, ticket counts, deposit/balance payment deadlines, name submission cutoffs, and reduction deadlines — with automatic staff reminders 14, 7, 3, and 1 day before each cutoff.'
              : 'Try switching tours, clearing the search query, or viewing all flight statuses.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add First Flight Group</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByTrip.map(([tripId, tripFlights]) => {
            const trip = tripById.get(tripId);
            const tourTickets = tripFlights.reduce(
              (sum, f) => sum + (f.ticketsPurchased || 0),
              0
            );

            return (
              <section
                key={tripId}
                className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden"
              >
                {/* Tour Group Header */}
                <div className="px-5 py-4 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 font-mono text-[11px] font-black">
                        {trip?.code || tripId}
                      </span>
                      <h2 className="text-base font-extrabold truncate">
                        {trip?.tourName || trip?.title || 'Unknown Tour'}
                      </h2>
                    </div>
                    <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-3">
                      {trip?.startDate && trip?.endDate && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" />
                          {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
                        </span>
                      )}
                      <span>
                        {tripFlights.length} flight group{tripFlights.length === 1 ? '' : 's'}
                      </span>
                      {tourTickets > 0 && <span>{tourTickets} tickets purchased</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCreateModal(tripId)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Add Another Flight to Tour</span>
                  </button>
                </div>

                {/* Flight Cards inside Tour */}
                <div className="divide-y divide-slate-200">
                  {tripFlights.map((flight, idx) => {
                    const deadlines = getFlightDeadlines(flight);
                    const enteredDeadlines = deadlines.filter(
                      (d) => Boolean(d.date) || Boolean(d.paymentStatus)
                    );

                    return (
                      <div key={flight.id} className="p-5 space-y-4">
                        {/* Flight Row Top Bar */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-black text-slate-900">
                              {flight.groupLabel || `Flight Group #${idx + 1}`}
                            </h3>
                            {flight.bookingReference && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[11px] font-bold">
                                Ref: {flight.bookingReference}
                              </span>
                            )}
                            {flight.ticketsPurchased !== undefined && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                                <Ticket className="w-3 h-3 text-amber-600" />
                                {flight.ticketsPurchased} ticket
                                {flight.ticketsPurchased === 1 ? '' : 's'}
                              </span>
                            )}
                            {flight.depositPaymentStatus && (
                              <span
                                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${paymentStatusBadgeClass(
                                  flight.depositPaymentStatus
                                )}`}
                              >
                                Deposit: {flight.depositPaymentStatus}
                              </span>
                            )}
                            {flight.balancePaymentStatus && (
                              <span
                                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${paymentStatusBadgeClass(
                                  flight.balancePaymentStatus
                                )}`}
                              >
                                Balance: {flight.balancePaymentStatus}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditModal(flight)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateFlight(flight)}
                              title="Duplicate flight group"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {deleteConfirmId === flight.id ? (
                              <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFlight(flight.id)}
                                  className="text-[11px] font-black text-rose-700 hover:underline cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <span className="text-rose-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(flight.id)}
                                title="Delete flight group"
                                className="p-1.5 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Arrival & Departure Flight Details */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {renderLegBox(
                            'Arrival Flight',
                            <PlaneLanding className="w-4 h-4 text-sky-600" />,
                            flight.arrivalFlight,
                            'sky'
                          )}
                          {renderLegBox(
                            'Departure Flight',
                            <PlaneTakeoff className="w-4 h-4 text-amber-600" />,
                            flight.departureFlight,
                            'amber'
                          )}
                        </div>

                        {/* Deadlines & Automated Reminders Strip */}
                        {enteredDeadlines.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                            {enteredDeadlines.map((dl) => {
                              const daysLeft = getDaysUntil(dl.date);
                              const assignee = dl.assigneeId
                                ? staffById.get(dl.assigneeId)
                                : undefined;
                              const isOverdue =
                                !dl.isSettled && daysLeft !== null && daysLeft < 0;
                              const isUrgent =
                                !dl.isSettled &&
                                daysLeft !== null &&
                                daysLeft >= 0 &&
                                daysLeft <= 7;

                              return (
                                <div
                                  key={dl.key}
                                  className={`rounded-xl border p-3 space-y-1.5 ${
                                    dl.isSettled
                                      ? 'bg-emerald-50/40 border-emerald-200'
                                      : isOverdue
                                      ? 'bg-rose-50/60 border-rose-300'
                                      : isUrgent
                                      ? 'bg-amber-50/60 border-amber-300'
                                      : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                      {dl.shortLabel}
                                    </span>
                                    {dl.paymentStatus && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${paymentStatusBadgeClass(
                                          dl.paymentStatus
                                        )}`}
                                      >
                                        {dl.paymentStatus}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-xs font-black text-slate-900">
                                      {dl.date ? formatShortDate(dl.date) : 'No date set'}
                                    </span>
                                    {dl.date && !dl.isSettled && daysLeft !== null && (
                                      <span
                                        className={`text-[10px] font-extrabold ${
                                          isOverdue
                                            ? 'text-rose-700'
                                            : isUrgent
                                            ? 'text-amber-700'
                                            : 'text-slate-500'
                                        }`}
                                      >
                                        {daysLeft < 0
                                          ? `${Math.abs(daysLeft)}d overdue`
                                          : daysLeft === 0
                                          ? 'Due today'
                                          : `In ${daysLeft}d`}
                                      </span>
                                    )}
                                  </div>

                                  {dl.date && (
                                    <div className="pt-1 border-t border-slate-200/70 flex items-center justify-between gap-1 text-[11px]">
                                      <span className="flex items-center gap-1 text-slate-600 truncate">
                                        <User className="w-3 h-3 text-slate-400 shrink-0" />
                                        <span className="truncate font-semibold">
                                          {assignee ? assignee.name : 'Unassigned'}
                                        </span>
                                      </span>
                                      {assignee && !dl.isSettled && (
                                        <span
                                          title="Automatic reminders scheduled 14, 7, 3, and 1 day before deadline"
                                          className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded shrink-0"
                                        >
                                          <Bell className="w-2.5 h-2.5" />
                                          14·7·3·1d
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {flight.notes && (
                          <div className="flex items-start gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                            <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <p className="whitespace-pre-wrap">{flight.notes}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Wide Add / Edit Flight Group Modal with Sticky Header & Sticky Footer */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => !isSaving && setIsModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Sticky Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center">
                  <Plane className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black">
                    {editingFlight ? 'Edit Flight Group' : 'Add Flight Group'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    All flight, ticket, payment, and deadline fields are optional. You can add multiple flight groups per tour.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Section 1: Tour & Ticket Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Tour / Itinerary *
                  </label>
                  <select
                    value={form.tripId}
                    onChange={(e) => setForm({ ...form, tripId: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                  >
                    <option value="">Select a tour...</option>
                    {itineraries.map((trip) => (
                      <option key={trip.id} value={trip.id}>
                        {trip.code} — {trip.tourName || trip.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Group / Flight Label <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={form.groupLabel}
                    onChange={(e) => setForm({ ...form, groupLabel: e.target.value })}
                    placeholder="e.g. Main Group (JFK)"
                    maxLength={200}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                      Tickets Purchased
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={form.ticketsPurchased}
                      onChange={(e) => setForm({ ...form, ticketsPurchased: e.target.value })}
                      placeholder="e.g. 42"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                      Ref / PNR
                    </label>
                    <input
                      type="text"
                      value={form.bookingReference}
                      onChange={(e) => setForm({ ...form, bookingReference: e.target.value })}
                      placeholder="e.g. LY84K2"
                      maxLength={100}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Arrival & Departure Flights Side-by-Side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Arrival Flight */}
                <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-sky-900">
                    <PlaneLanding className="w-4 h-4 text-sky-600" />
                    <span>Arrival Flight Details (Optional)</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Flight Number
                      </label>
                      <input
                        type="text"
                        value={form.arrivalFlight.flightNumber || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: { ...form.arrivalFlight, flightNumber: e.target.value },
                          })
                        }
                        placeholder="e.g. LY 002"
                        maxLength={40}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Airline
                      </label>
                      <input
                        type="text"
                        value={form.arrivalFlight.airline || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: { ...form.arrivalFlight, airline: e.target.value },
                          })
                        }
                        placeholder="e.g. El Al"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Airport
                      </label>
                      <input
                        type="text"
                        value={form.arrivalFlight.departureAirport || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: {
                              ...form.arrivalFlight,
                              departureAirport: e.target.value,
                            },
                          })
                        }
                        placeholder="e.g. JFK — New York"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Airport
                      </label>
                      <input
                        type="text"
                        value={form.arrivalFlight.arrivalAirport || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: {
                              ...form.arrivalFlight,
                              arrivalAirport: e.target.value,
                            },
                          })
                        }
                        placeholder="e.g. TLV — Tel Aviv"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Date
                      </label>
                      <input
                        type="date"
                        value={form.arrivalFlight.departureDate || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: {
                              ...form.arrivalFlight,
                              departureDate: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Time
                      </label>
                      <input
                        type="time"
                        value={form.arrivalFlight.departureTime || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: {
                              ...form.arrivalFlight,
                              departureTime: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Date
                      </label>
                      <input
                        type="date"
                        value={form.arrivalFlight.arrivalDate || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: { ...form.arrivalFlight, arrivalDate: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Time
                      </label>
                      <input
                        type="time"
                        value={form.arrivalFlight.arrivalTime || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            arrivalFlight: { ...form.arrivalFlight, arrivalTime: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-sky-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Departure Flight */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-900">
                    <PlaneTakeoff className="w-4 h-4 text-amber-600" />
                    <span>Departure Flight Details (Optional)</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Flight Number
                      </label>
                      <input
                        type="text"
                        value={form.departureFlight.flightNumber || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              flightNumber: e.target.value,
                            },
                          })
                        }
                        placeholder="e.g. LY 001"
                        maxLength={40}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Airline
                      </label>
                      <input
                        type="text"
                        value={form.departureFlight.airline || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: { ...form.departureFlight, airline: e.target.value },
                          })
                        }
                        placeholder="e.g. El Al"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Airport
                      </label>
                      <input
                        type="text"
                        value={form.departureFlight.departureAirport || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              departureAirport: e.target.value,
                            },
                          })
                        }
                        placeholder="e.g. TLV — Tel Aviv"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Airport
                      </label>
                      <input
                        type="text"
                        value={form.departureFlight.arrivalAirport || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              arrivalAirport: e.target.value,
                            },
                          })
                        }
                        placeholder="e.g. JFK — New York"
                        maxLength={120}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Date
                      </label>
                      <input
                        type="date"
                        value={form.departureFlight.departureDate || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              departureDate: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Departure Time
                      </label>
                      <input
                        type="time"
                        value={form.departureFlight.departureTime || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              departureTime: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Date
                      </label>
                      <input
                        type="date"
                        value={form.departureFlight.arrivalDate || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              arrivalDate: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Arrival Time
                      </label>
                      <input
                        type="time"
                        value={form.departureFlight.arrivalTime || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            departureFlight: {
                              ...form.departureFlight,
                              arrivalTime: e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Payment Statuses, Deadlines & Automatic Staff Reminders */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                      <Bell className="w-4 h-4 text-indigo-600" />
                      <span>Payment Statuses, Cutoffs &amp; Automated Staff Reminders (All Optional)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Entering any deadline and assigning a staff member automatically schedules 4 reminders: 14 days, 7 days, 3 days, and 1 day before the cutoff.
                    </p>
                  </div>
                </div>

                <div className="space-y-3.5">
                  {/* 1. Deposit Payment Deadline & Status */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Deposit Payment Deadline
                        </label>
                        <input
                          type="date"
                          value={form.depositPaymentDeadline}
                          onChange={(e) =>
                            handleDeadlineDateChange(
                              'depositPaymentDeadline',
                              'depositDeadlineAssigneeId',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Assign Deposit Reminders To
                        </label>
                        <select
                          value={form.depositDeadlineAssigneeId}
                          onChange={(e) =>
                            setForm({ ...form, depositDeadlineAssigneeId: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Select staff member —</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.role})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Deposit Payment Status
                        </label>
                        <select
                          value={form.depositPaymentStatus}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              depositPaymentStatus: e.target.value as FlightPaymentStatus | '',
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Not Set —</option>
                          {PAYMENT_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {renderReminderPreview(
                      form.depositPaymentDeadline,
                      form.depositDeadlineAssigneeId,
                      form.depositPaymentStatus === 'Paid' ||
                        form.depositPaymentStatus === 'Not Required'
                    )}
                  </div>

                  {/* 2. Last Day to Reduce Numbers */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Last Day to Reduce Numbers
                        </label>
                        <input
                          type="date"
                          value={form.lastDayToReduceNumbers}
                          onChange={(e) =>
                            handleDeadlineDateChange(
                              'lastDayToReduceNumbers',
                              'reduceNumbersAssigneeId',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Assign Reduce-Numbers Reminders To
                        </label>
                        <select
                          value={form.reduceNumbersAssigneeId}
                          onChange={(e) =>
                            setForm({ ...form, reduceNumbersAssigneeId: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Select staff member —</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.role})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {renderReminderPreview(
                      form.lastDayToReduceNumbers,
                      form.reduceNumbersAssigneeId
                    )}
                  </div>

                  {/* 3. Last Day to Pay Balance & Status */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Last Day to Pay Balance
                        </label>
                        <input
                          type="date"
                          value={form.lastDayToPayBalance}
                          onChange={(e) =>
                            handleDeadlineDateChange(
                              'lastDayToPayBalance',
                              'payBalanceAssigneeId',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Assign Balance Reminders To
                        </label>
                        <select
                          value={form.payBalanceAssigneeId}
                          onChange={(e) =>
                            setForm({ ...form, payBalanceAssigneeId: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Select staff member —</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.role})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Balance Payment Status
                        </label>
                        <select
                          value={form.balancePaymentStatus}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              balancePaymentStatus: e.target.value as FlightPaymentStatus | '',
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Not Set —</option>
                          {PAYMENT_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {renderReminderPreview(
                      form.lastDayToPayBalance,
                      form.payBalanceAssigneeId,
                      form.balancePaymentStatus === 'Paid' ||
                        form.balancePaymentStatus === 'Not Required'
                    )}
                  </div>

                  {/* 4. Last Day to Submit Names */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Last Day to Submit Names
                        </label>
                        <input
                          type="date"
                          value={form.lastDayToSubmitNames}
                          onChange={(e) =>
                            handleDeadlineDateChange(
                              'lastDayToSubmitNames',
                              'submitNamesAssigneeId',
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Assign Submit-Names Reminders To
                        </label>
                        <select
                          value={form.submitNamesAssigneeId}
                          onChange={(e) =>
                            setForm({ ...form, submitNamesAssigneeId: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">— Select staff member —</option>
                          {staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.role})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {renderReminderPreview(
                      form.lastDayToSubmitNames,
                      form.submitNamesAssigneeId
                    )}
                  </div>
                </div>
              </div>

              {/* Section 4: Additional Notes */}
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                  Airline Contract / Flight Notes <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional ticketing terms, airline contact, baggage allowance, or staged seat reduction milestones..."
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-amber-500"
                />
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] text-slate-500 hidden sm:block">
                Reminders automatically sync to Staff Tasks &amp; Announcements.
              </div>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => !isSaving && setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer shadow-sm"
                >
                  {isSaving
                    ? 'Saving...'
                    : editingFlight
                    ? 'Save Flight Changes'
                    : 'Save Flight Group'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
