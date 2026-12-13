import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  Building2,
  Calendar,
  Clock,
  Compass,
  Eye,
  EyeOff,
  FileText,
  Filter,
  HeartPulse,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Printer,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  StickyNote,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ActiveGuideSession,
  loginAsItineraryGuide,
  subscribeTripParticipantsForGuide,
  subscribeTripRoomingListsForGuide,
} from '../../firebase/guideService';
import { DayMealsIncluded, ItineraryPassport, ItineraryRoomingList } from '../../types';
import {
  formatBannerDayDate,
  formatBannerDayTag,
  getCustomDayTitle,
} from '../../utils/mealPlanUtils';
import {
  formatActivityTimeDisplay,
  sortActivitiesChronologically,
  sortDaysChronologically,
} from '../../utils/itinerarySortUtils';

interface LiveGuideViewProps {
  tripId?: string;
  onBackToConsole?: () => void;
}

type GuideParticipantFilter =
  | 'all'
  | 'dietary'
  | 'medical'
  | 'religious'
  | 'insurance'
  | 'passport'
  | 'notes';

const hasText = (val?: string) => Boolean(val && val.trim().length > 0);

const formatMealsLabel = (meals?: DayMealsIncluded): string | null => {
  switch (meals) {
    case 'breakfast':
      return 'Breakfast Included';
    case 'breakfast_and_dinner':
      return 'Breakfast & Dinner Included';
    case 'all_meals':
      return 'All Meals Included (B/L/D)';
    case 'no_meals':
    default:
      return null;
  }
};

const formatLongDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month, day));
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

const formatLongDateRange = (start?: string, end?: string): string => {
  const s = formatLongDate(start);
  const e = formatLongDate(end);
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
};

const sanitizeTelHref = (phone: string): string => {
  const cleaned = phone.replace(/[^+\d]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
};

const buildSafeMapsUrl = (address: string): string => {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
};

const getPassportValidity = (expiryDateStr?: string) => {
  if (!expiryDateStr) {
    return { label: 'No Expiry Recorded', color: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  const expiry = new Date(expiryDateStr);
  const now = new Date();
  const sixMonths = new Date();
  sixMonths.setMonth(now.getMonth() + 6);
  if (expiry < now) {
    return { label: 'Expired', color: 'bg-red-100 text-red-800 border-red-200' };
  }
  if (expiry < sixMonths) {
    return { label: 'Expires < 6 Months', color: 'bg-amber-100 text-amber-900 border-amber-300' };
  }
  return { label: 'Valid (> 6 Months)', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
};

export const LiveGuideView: React.FC<LiveGuideViewProps> = ({ tripId, onBackToConsole }) => {
  const { itineraries, hotels, suppliers, staff, companyLogo, currentUser, isDataLoaded } = useApp();

  const urlParams = new URLSearchParams(window.location.search);
  const resolvedTripId = tripId || urlParams.get('trip') || '';

  const trip = useMemo(() => {
    if (!isDataLoaded || !resolvedTripId) return null;
    return itineraries.find((t) => t.id === resolvedTripId) || null;
  }, [isDataLoaded, itineraries, resolvedTripId]);

  // Guide session is held strictly in React memory (never localStorage/sessionStorage)
  const [guideSession, setGuideSession] = useState<ActiveGuideSession | null>(null);
  const [isStaffPreviewMode, setIsStaffPreviewMode] = useState(false);

  // Login form state
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Portal navigation & filter state
  const [activeTab, setActiveTab] = useState<'itinerary' | 'participants'>('itinerary');
  const [selectedDayId, setSelectedDayId] = useState<'all' | string>('all');
  const [participantSearch, setParticipantSearch] = useState('');
  const [participantFilter, setParticipantFilter] = useState<GuideParticipantFilter>('all');

  // Trip-scoped Participant Information & Rooming Lists (subscribed ONLY once authenticated)
  const [participants, setParticipants] = useState<ItineraryPassport[]>([]);
  const [roomingLists, setRoomingLists] = useState<ItineraryRoomingList[]>([]);

  const isAuthenticated = Boolean(
    trip &&
      ((guideSession && guideSession.tripId === trip.id) || (isStaffPreviewMode && currentUser))
  );

  // Reset guide session if trip changes
  useEffect(() => {
    setGuideSession(null);
    setIsStaffPreviewMode(false);
    setParticipants([]);
    setRoomingLists([]);
    setSelectedDayId('all');
  }, [resolvedTripId]);

  // Subscribe ONLY to this specific trip's participants & rooming lists AFTER authentication
  useEffect(() => {
    if (!isAuthenticated || !trip?.id) {
      setParticipants([]);
      setRoomingLists([]);
      return;
    }

    const unsubParticipants = subscribeTripParticipantsForGuide(trip.id, (items) => {
      setParticipants(items);
    });
    const unsubRooming = subscribeTripRoomingListsForGuide(trip.id, (items) => {
      setRoomingLists(items);
    });

    return () => {
      unsubParticipants();
      unsubRooming();
    };
  }, [isAuthenticated, trip?.id]);

  const handleGuideLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip) return;
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const result = await loginAsItineraryGuide({
        tripId: trip.id,
        email: emailInput,
        password: passwordInput,
        guideSalt: trip.guideSalt,
      });
      if (!result.success) {
        setLoginError(result.error);
        return;
      }
      setGuideSession(result.session);
      setIsStaffPreviewMode(false);
      setPasswordInput('');
    } catch (err: any) {
      setLoginError(err?.message || 'Unable to sign in. Please verify your guide credentials.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOutGuide = () => {
    setGuideSession(null);
    setIsStaffPreviewMode(false);
    setParticipants([]);
    setRoomingLists([]);
    setEmailInput('');
    setPasswordInput('');
    setLoginError(null);
  };

  // Dedicated operations coordinator contact (non-pricing)
  const assignedCoordinator = useMemo(() => {
    if (!trip?.leadStaffId) return staff[0] || null;
    return staff.find((s) => s.id === trip.leadStaffId) || staff[0] || null;
  }, [trip, staff]);

  // Participant counts & filtering
  const participantCounts = useMemo(
    () => ({
      all: participants.length,
      dietary: participants.filter((p) => hasText(p.dietaryRequirements)).length,
      medical: participants.filter((p) => hasText(p.allergiesMedical)).length,
      religious: participants.filter((p) => hasText(p.religiousObservance)).length,
      insurance: participants.filter((p) => hasText(p.insurancePolicyNumber)).length,
      passport: participants.filter((p) => hasText(p.passportNumber)).length,
      notes: participants.filter((p) => hasText(p.notes)).length,
    }),
    [participants]
  );

  const filteredParticipants = useMemo(() => {
    let list = participants;
    switch (participantFilter) {
      case 'dietary':
        list = list.filter((p) => hasText(p.dietaryRequirements));
        break;
      case 'medical':
        list = list.filter((p) => hasText(p.allergiesMedical));
        break;
      case 'religious':
        list = list.filter((p) => hasText(p.religiousObservance));
        break;
      case 'insurance':
        list = list.filter((p) => hasText(p.insurancePolicyNumber));
        break;
      case 'passport':
        list = list.filter((p) => hasText(p.passportNumber));
        break;
      case 'notes':
        list = list.filter((p) => hasText(p.notes));
        break;
      default:
        break;
    }

    if (!participantSearch.trim()) return list;
    const q = participantSearch.toLowerCase();
    return list.filter(
      (p) =>
        p.participantName.toLowerCase().includes(q) ||
        (p.nationality || '').toLowerCase().includes(q) ||
        (p.passportNumber || '').toLowerCase().includes(q) ||
        (p.insurancePolicyNumber || '').toLowerCase().includes(q) ||
        (p.dietaryRequirements || '').toLowerCase().includes(q) ||
        (p.religiousObservance || '').toLowerCase().includes(q) ||
        (p.allergiesMedical || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
    );
  }, [participants, participantFilter, participantSearch]);

  // Loading state while Firestore initializes
  if (!isDataLoaded) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-400/30 text-teal-300 flex items-center justify-center mx-auto animate-pulse">
            <Compass className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-200">Loading Tour Guide Portal...</p>
        </div>
      </div>
    );
  }

  // Invalid / missing trip link
  if (!trip) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-white">Tour Not Found</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            This guide link does not match an active itinerary. Please check the URL with your tour operations coordinator.
          </p>
          {currentUser && onBackToConsole && (
            <button
              type="button"
              onClick={onBackToConsole}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Staff Console</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // LOGIN GATE — Strictly protects all tour schedule, participant info, and rooming lists until verified
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="px-7 py-6 bg-slate-900 text-white space-y-3">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/40 text-teal-300 text-[11px] font-extrabold uppercase tracking-wider">
                <Compass className="w-3.5 h-3.5" />
                <span>Tour Guide Portal</span>
              </div>
              <span className="font-mono text-xs font-bold text-amber-300 bg-slate-800 px-2.5 py-0.5 rounded-lg">
                {trip.code}
              </span>
            </div>

            <div>
              <h1 className="text-xl font-extrabold tracking-tight leading-snug">{trip.title}</h1>
              <p className="text-xs text-slate-400 mt-1">
                Sign in with the guide credentials issued by your tour operator to access this trip&apos;s live schedule, venue contacts, participant information, and hotel rooming lists.
              </p>
            </div>
          </div>

          <div className="p-7 space-y-5">
            {!trip.hasGuideAccess ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Guide Login Not Enabled Yet</span>
                </div>
                <p className="leading-relaxed">
                  Guide credentials have not been issued for this tour yet. Please ask your operations coordinator to set up Guide Access for <strong>{trip.code}</strong>.
                </p>
              </div>
            ) : (
              <form onSubmit={handleGuideLogin} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5 mb-1">
                    <Mail className="w-3.5 h-3.5 text-teal-600" />
                    <span>Guide Email Address</span>
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    placeholder="guide@example.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-500 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5 mb-1">
                    <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                    <span>Guide Password</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Enter your assigned password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      autoComplete="current-password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl font-mono focus:bg-white focus:border-teal-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-extrabold text-sm rounded-xl shadow-md transition-colors cursor-pointer"
                >
                  {isLoggingIn ? 'Verifying Credentials...' : 'Sign In as Tour Guide'}
                </button>
              </form>
            )}

            {/* Staff Preview Shortcut — Only visible to already logged-in staff */}
            {currentUser && (
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsStaffPreviewMode(true)}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Preview Guide View (Staff)
                </button>
                {onBackToConsole && (
                  <button
                    type="button"
                    onClick={onBackToConsole}
                    className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Console</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // AUTHENTICATED GUIDE PORTAL (STRICTLY SCOPED TO THIS TRIP — ZERO PRICING ANYWHERE)
  const sortedDays = sortDaysChronologically(trip.days);
  const visibleDays =
    selectedDayId === 'all' ? sortedDays : sortedDays.filter((d) => d.id === selectedDayId);

  const filterChips: {
    id: GuideParticipantFilter;
    label: string;
    count: number;
    activeClass: string;
  }[] = [
    {
      id: 'all',
      label: 'All Participants',
      count: participantCounts.all,
      activeClass: 'bg-slate-900 text-white border-slate-900',
    },
    {
      id: 'dietary',
      label: 'Dietary Requirements',
      count: participantCounts.dietary,
      activeClass: 'bg-amber-500 text-slate-950 border-amber-600',
    },
    {
      id: 'medical',
      label: 'Allergies & Medical',
      count: participantCounts.medical,
      activeClass: 'bg-rose-600 text-white border-rose-700',
    },
    {
      id: 'religious',
      label: 'Shabbat & Religious',
      count: participantCounts.religious,
      activeClass: 'bg-indigo-600 text-white border-indigo-700',
    },
    {
      id: 'insurance',
      label: 'Insurance Policy',
      count: participantCounts.insurance,
      activeClass: 'bg-sky-600 text-white border-sky-700',
    },
    {
      id: 'passport',
      label: 'Passport Recorded',
      count: participantCounts.passport,
      activeClass: 'bg-emerald-600 text-white border-emerald-700',
    },
    {
      id: 'notes',
      label: 'Other Notes',
      count: participantCounts.notes,
      activeClass: 'bg-slate-700 text-white border-slate-800',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800 print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {(trip.logoUrl || companyLogo) && (
              <img
                src={trip.logoUrl || companyLogo}
                alt="Tour logo"
                className="w-9 h-9 rounded-xl object-cover bg-white/10 border border-slate-700 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-teal-500/20 border border-teal-400/40 text-teal-300 text-[10px] font-extrabold uppercase tracking-wider">
                  Tour Guide Portal
                </span>
                <span className="font-mono text-xs font-bold text-amber-300">{trip.code}</span>
              </div>
              <div className="text-sm font-extrabold truncate">{trip.title}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStaffPreviewMode && currentUser ? (
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold">
                Staff Preview ({currentUser.name})
              </span>
            ) : (
              guideSession && (
                <span className="px-2.5 py-1 rounded-lg bg-teal-500/20 border border-teal-400/30 text-teal-200 text-[11px] font-bold flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{guideSession.guideName || guideSession.guideEmail}</span>
                </span>
              )
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            {currentUser && onBackToConsole && (
              <button
                type="button"
                onClick={onBackToConsole}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Staff Console</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSignOutGuide}
              className="px-3 py-1.5 bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tour Overview Banner (Strictly Operational — Zero Pricing) */}
      <section className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-300">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatLongDateRange(trip.startDate, trip.endDate)}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{trip.title}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  <span>{trip.destination}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {trip.partySize} Guests ({participants.length} Participant Profiles Listed)
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>{trip.days.length} Tour Days</span>
                </span>
              </div>
            </div>

            {assignedCoordinator && (
              <div className="px-4 py-3 bg-slate-800/90 border border-slate-700 rounded-2xl text-xs space-y-1 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                  Operations Support Contact
                </div>
                <div className="font-bold text-white">
                  {assignedCoordinator.name} &bull;{' '}
                  <span className="font-normal text-slate-300">{assignedCoordinator.role}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                  {assignedCoordinator.phone && (
                    <a
                      href={sanitizeTelHref(assignedCoordinator.phone)}
                      className="inline-flex items-center gap-1 text-teal-300 hover:underline font-semibold"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{assignedCoordinator.phone}</span>
                    </a>
                  )}
                  {assignedCoordinator.email && (
                    <a
                      href={`mailto:${assignedCoordinator.email}`}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                    >
                      <Mail className="w-3 h-3" />
                      <span>{assignedCoordinator.email}</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Primary Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 print:hidden">
            <button
              type="button"
              onClick={() => setActiveTab('itinerary')}
              className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'itinerary'
                  ? 'bg-teal-500 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Daily Itinerary &amp; Venue Contacts ({trip.days.length} Days)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('participants')}
              className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'participants'
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>
                Participant Information &amp; Rooming Lists ({participants.length} Guests
                {roomingLists.length > 0 ? ` • ${roomingLists.length} Hotels` : ''})
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === 'itinerary' ? (
          <div className="space-y-6">
            {/* Editorial Itinerary Heading & Description Above Day 1 */}
            {(trip.itineraryDescription?.trim() || trip.overview?.trim()) && (
              <div className="bg-[#FAF8F3] rounded-3xl border border-stone-200/90 px-6 py-7 text-center">
                <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#B58932]">
                  DAY BY DAY
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold font-serif-display text-[#14233C] tracking-tight mt-1.5">
                  The Itinerary
                </h2>
                <p className="text-slate-600 text-sm leading-relaxed max-w-3xl mx-auto mt-2.5 whitespace-pre-line">
                  {trip.itineraryDescription?.trim() || trip.overview?.trim()}
                </p>
              </div>
            )}

            {/* Day Selector Pills */}
            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => setSelectedDayId('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  selectedDayId === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All {trip.days.length} Days
              </button>
              {sortedDays.map((day) => (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => setSelectedDayId(day.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    selectedDayId === day.id
                      ? 'bg-teal-600 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Day {day.dayNumber}
                </button>
              ))}
            </div>

            {/* Days List */}
            {visibleDays.map((day) => {
              const dayHotel = day.hotelId ? hotels.find((h) => h.id === day.hotelId) : undefined;
              const sortedActivities = sortActivitiesChronologically(day.activities);
              const bannerTag = formatBannerDayTag(day.dayNumber, day.bannerLabel);
              const bannerDate = formatBannerDayDate(day.date);
              const showBannerOverlay = day.showBannerOverlay !== false;
              const customDayTitle = getCustomDayTitle(day.title);

              return (
                <div
                  key={day.id}
                  className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden"
                >
                  {/* Day Header — Small Photo Banner when configured, respecting overlay choice */}
                  {day.bannerImage?.trim() && showBannerOverlay ? (
                    <div className="relative h-44 sm:h-52 w-full bg-slate-900 overflow-hidden">
                      <img
                        src={day.bannerImage.trim()}
                        alt={customDayTitle || `Day ${day.dayNumber}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/35 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="px-3 py-0.5 rounded-full bg-[#B58932] text-white text-[10px] font-bold uppercase tracking-[0.15em]">
                              {bannerTag}
                            </span>
                            {bannerDate && (
                              <span className="text-white/95 font-serif-display italic text-xs tracking-[0.12em] uppercase">
                                {bannerDate}
                              </span>
                            )}
                          </div>
                          {customDayTitle && (
                            <h2 className="text-2xl font-extrabold font-serif-display text-white mt-1.5 drop-shadow-sm">
                              {customDayTitle}
                            </h2>
                          )}
                          {day.summary && (
                            <p className="text-xs text-slate-200 mt-1 leading-relaxed max-w-2xl">
                              {day.summary}
                            </p>
                          )}
                        </div>

                        {formatMealsLabel(day.mealsIncluded) && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs border border-white/20 text-amber-300 text-[11px] font-bold flex items-center gap-1">
                              <Utensils className="w-3 h-3" />
                              <span>{formatMealsLabel(day.mealsIncluded)}</span>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {day.bannerImage?.trim() && (
                        <div className="w-full bg-slate-900 overflow-hidden">
                          <img
                            src={day.bannerImage.trim()}
                            alt={customDayTitle || `Day ${day.dayNumber}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-auto max-h-60 object-cover block"
                          />
                        </div>
                      )}
                      <div className="px-6 py-4 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-teal-500 text-slate-950 font-black text-xs">
                              Day {day.dayNumber}
                            </span>
                            <span className="text-xs font-semibold text-amber-300">
                              {formatLongDate(day.date)}
                            </span>
                          </div>
                          {customDayTitle && (
                            <h2 className="text-lg font-extrabold mt-1">{customDayTitle}</h2>
                          )}
                          {day.summary && (
                            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{day.summary}</p>
                          )}
                        </div>

                        {formatMealsLabel(day.mealsIncluded) && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-amber-300 text-[11px] font-bold flex items-center gap-1">
                              <Utensils className="w-3 h-3" />
                              <span>{formatMealsLabel(day.mealsIncluded)}</span>
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Day Activities */}
                  <div className="p-6 space-y-4">
                    {sortedActivities.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-4 text-center">
                        No scheduled activities listed for this day.
                      </p>
                    ) : (
                      sortedActivities.map((act) => {
                        const supplier = act.supplierId
                          ? suppliers.find((s) => s.id === act.supplierId)
                          : undefined;
                        const hasGuideVenueDetails =
                          hasText(act.address) ||
                          hasText(act.contactPhone) ||
                          hasText(act.otherNotes);

                        return (
                          <div
                            key={act.id}
                            className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-amber-300 font-mono text-xs font-bold flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    <span>
                                      {formatActivityTimeDisplay(act)}
                                    </span>
                                  </span>
                                  {act.isOptional && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
                                      Optional
                                    </span>
                                  )}
                                </div>
                                <h3 className="text-base font-extrabold text-slate-900">
                                  {act.title}
                                </h3>
                                {hasText(act.location) && (
                                  <div className="text-xs text-slate-500 font-medium flex items-center gap-1">
                                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{act.location}</span>
                                  </div>
                                )}
                              </div>

                              {/* Linked Supplier Contact Info (No Pricing) */}
                              {supplier && (
                                <div className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs space-y-0.5 shrink-0">
                                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                    Vendor / Partner
                                  </div>
                                  <div className="font-bold text-slate-900">{supplier.name}</div>
                                  {supplier.phone && (
                                    <a
                                      href={sanitizeTelHref(supplier.phone)}
                                      className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"
                                    >
                                      <Phone className="w-3 h-3" />
                                      <span>{supplier.phone}</span>
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>

                            {hasText(act.description) && (
                              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                                {act.description}
                              </p>
                            )}

                            {/* Highlighted Address, Contact Phone & Other Notes entered by operator */}
                            {hasGuideVenueDetails && (
                              <div className="p-3.5 bg-teal-50/80 border border-teal-200 rounded-xl space-y-2">
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-teal-800 flex items-center gap-1">
                                  <Navigation className="w-3 h-3" />
                                  <span>Venue Address, Contact &amp; Guide Notes</span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                                  {hasText(act.address) && (
                                    <div className="flex items-start gap-2 bg-white p-2.5 rounded-lg border border-teal-100">
                                      <MapPin className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                                      <div className="min-w-0">
                                        <div className="text-[10px] font-bold uppercase text-slate-400">
                                          Address
                                        </div>
                                        <a
                                          href={buildSafeMapsUrl(act.address!)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="font-bold text-slate-900 hover:text-teal-700 hover:underline break-words"
                                        >
                                          {act.address}
                                        </a>
                                      </div>
                                    </div>
                                  )}

                                  {hasText(act.contactPhone) && (
                                    <div className="flex items-start gap-2 bg-white p-2.5 rounded-lg border border-teal-100">
                                      <Phone className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                                      <div className="min-w-0">
                                        <div className="text-[10px] font-bold uppercase text-slate-400">
                                          Contact Phone
                                        </div>
                                        <a
                                          href={sanitizeTelHref(act.contactPhone!)}
                                          className="font-mono font-extrabold text-teal-800 hover:underline"
                                        >
                                          {act.contactPhone}
                                        </a>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {hasText(act.otherNotes) && (
                                  <div className="flex items-start gap-2 bg-white p-2.5 rounded-lg border border-teal-100 text-xs">
                                    <StickyNote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-bold uppercase text-slate-400">
                                        Other Notes
                                      </div>
                                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed font-medium">
                                        {act.otherNotes}
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}

                    {/* Nightly Hotel Contact Info (ZERO Pricing) */}
                    {(dayHotel || hasText(day.hotelName)) && (
                      <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                              Overnight Hotel
                            </div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {dayHotel?.name || day.hotelName}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-0.5">
                              {dayHotel?.checkInTime && (
                                <span>Check-in: {dayHotel.checkInTime}</span>
                              )}
                              {dayHotel?.checkOutTime && (
                                <span>Check-out: {dayHotel.checkOutTime}</span>
                              )}
                              {dayHotel?.boardBasis && <span>Board: {dayHotel.boardBasis}</span>}
                            </div>
                          </div>
                        </div>

                        {dayHotel?.contactPhone && (
                          <a
                            href={sanitizeTelHref(dayHotel.contactPhone)}
                            className="px-3.5 py-2 bg-white hover:bg-indigo-100 border border-indigo-200 rounded-xl text-xs font-bold text-indigo-900 flex items-center gap-1.5 shrink-0"
                          >
                            <Phone className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{dayHotel.contactPhone}</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* TAB 2: FULL PARTICIPANT INFORMATION & HOTEL ROOMING LISTS */
          <div className="space-y-6">
            {/* Participant Information Section */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    Participant Information Roster
                  </h2>
                  <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                    {filteredParticipants.length} of {participants.length}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search name, dietary, medical, Shabbat, insurance, passport..."
                    value={participantSearch}
                    onChange={(e) => setParticipantSearch(e.target.value)}
                    className="pl-8 pr-8 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-teal-500 outline-none w-full sm:w-80"
                  />
                  {participantSearch && (
                    <button
                      type="button"
                      onClick={() => setParticipantSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {filterChips.map((chip) => {
                  const active = participantFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setParticipantFilter(chip.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? chip.activeClass + ' shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-extrabold ${
                          active
                            ? 'bg-white/20 text-current'
                            : 'bg-white text-slate-600 border border-slate-200'
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {filteredParticipants.length === 0 ? (
                <div className="py-10 text-center border-2 border-dashed border-slate-200 rounded-2xl space-y-2">
                  <Users className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    {participants.length === 0
                      ? 'No participant profiles have been entered for this tour yet.'
                      : 'No participants match your current filter or search.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {filteredParticipants.map((p, idx) => {
                    const validity = getPassportValidity(p.dateOfExpiry);
                    return (
                      <div key={p.id} className="p-4 sm:p-5 bg-white space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-slate-900 text-amber-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-extrabold text-slate-900">
                            {p.participantName}
                          </h3>
                          {hasText(p.nationality) && (
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-lg text-[11px] font-semibold">
                              {p.nationality}
                            </span>
                          )}
                        </div>

                        <div className="pl-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {/* Passport */}
                          {hasText(p.passportNumber) && (
                            <div className="p-2.5 rounded-xl border bg-emerald-50/50 border-emerald-200 text-xs space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3" />
                                  Passport
                                </span>
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold border ${validity.color}`}
                                >
                                  {validity.label}
                                </span>
                              </div>
                              <div className="font-mono font-extrabold text-slate-900">
                                {p.passportNumber}
                              </div>
                              {(p.dateOfIssue || p.dateOfExpiry) && (
                                <div className="text-[11px] text-slate-600 font-mono">
                                  {p.dateOfIssue ? `Iss: ${p.dateOfIssue}` : ''}
                                  {p.dateOfIssue && p.dateOfExpiry ? ' • ' : ''}
                                  {p.dateOfExpiry ? `Exp: ${p.dateOfExpiry}` : ''}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Insurance Policy Number */}
                          {hasText(p.insurancePolicyNumber) && (
                            <div className="p-2.5 rounded-xl border bg-sky-50/70 border-sky-200 text-xs">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-800 flex items-center gap-1 mb-1">
                                <Shield className="w-3 h-3" />
                                Insurance Policy #
                              </div>
                              <div className="font-mono font-extrabold text-sky-950 break-all">
                                {p.insurancePolicyNumber}
                              </div>
                            </div>
                          )}

                          {/* Dietary Requirements */}
                          {hasText(p.dietaryRequirements) && (
                            <div className="p-2.5 rounded-xl border bg-amber-50/80 border-amber-200 text-xs">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-1 mb-1">
                                <Utensils className="w-3 h-3" />
                                Dietary Requirements
                              </div>
                              <div className="text-slate-900 font-semibold whitespace-pre-wrap">
                                {p.dietaryRequirements}
                              </div>
                            </div>
                          )}

                          {/* Allergies & Medical */}
                          {hasText(p.allergiesMedical) && (
                            <div className="p-2.5 rounded-xl border bg-rose-50/80 border-rose-200 text-xs">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-800 flex items-center gap-1 mb-1">
                                <HeartPulse className="w-3 h-3" />
                                Allergies &amp; Medical
                              </div>
                              <div className="text-rose-950 font-semibold whitespace-pre-wrap">
                                {p.allergiesMedical}
                              </div>
                            </div>
                          )}

                          {/* Shabbat & Religious */}
                          {hasText(p.religiousObservance) && (
                            <div className="p-2.5 rounded-xl border bg-indigo-50/80 border-indigo-200 text-xs">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1 mb-1">
                                <Sparkles className="w-3 h-3" />
                                Shabbat &amp; Religious Observance
                              </div>
                              <div className="text-indigo-950 font-semibold whitespace-pre-wrap">
                                {p.religiousObservance}
                              </div>
                            </div>
                          )}

                          {/* Other Notes */}
                          {hasText(p.notes) && (
                            <div className="p-2.5 rounded-xl border bg-slate-50 border-slate-200 text-xs">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
                                <FileText className="w-3 h-3" />
                                Other Notes
                              </div>
                              <div className="text-slate-800 font-medium whitespace-pre-wrap">
                                {p.notes}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Hotel Rooming Lists Section */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <h2 className="text-base font-extrabold text-slate-900">Hotel Rooming Lists</h2>
                  <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
                    {roomingLists.length} {roomingLists.length === 1 ? 'Hotel' : 'Hotels'}
                  </span>
                </div>
              </div>

              {roomingLists.length === 0 ? (
                <div className="py-8 text-center border-2 border-dashed border-slate-200 rounded-2xl text-xs text-slate-500">
                  No hotel rooming lists have been uploaded for this tour yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {roomingLists.map((rl) => (
                    <div
                      key={rl.id}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50/40"
                    >
                      <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900">{rl.hotelName}</h3>
                            {(rl.checkIn || rl.checkOut) && (
                              <div className="text-[11px] text-slate-500">
                                {formatLongDate(rl.checkIn) || 'TBD'} &mdash;{' '}
                                {formatLongDate(rl.checkOut) || 'TBD'}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-bold">
                          {rl.rooms.length} {rl.rooms.length === 1 ? 'Room' : 'Rooms'}
                        </span>
                      </div>

                      {hasText(rl.notes) && (
                        <div className="px-5 py-2.5 bg-indigo-50/50 border-b border-indigo-100 text-xs text-indigo-950">
                          <span className="font-extrabold uppercase text-[10px] tracking-wider text-indigo-700 mr-2">
                            Hotel Notes:
                          </span>
                          <span className="whitespace-pre-wrap">{rl.notes}</span>
                        </div>
                      )}

                      <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {rl.rooms.map((room) => (
                          <div
                            key={room.id}
                            className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                                <BedDouble className="w-3.5 h-3.5 text-indigo-600" />
                                {room.roomLabel}
                              </span>
                              {room.roomType && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                                  {room.roomType}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {room.occupantNames.length > 0 ? (
                                room.occupantNames.map((guest, gIdx) => (
                                  <span
                                    key={`${room.id}-g-${gIdx}`}
                                    className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-xs font-semibold"
                                  >
                                    {guest}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  No guests assigned
                                </span>
                              )}
                            </div>

                            {hasText(room.notes) && (
                              <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                {room.notes}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
