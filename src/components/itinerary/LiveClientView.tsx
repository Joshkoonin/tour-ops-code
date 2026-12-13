import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Building,
  Phone,
  Mail,
  Share2,
  Printer,
  ArrowLeft,
  ShieldCheck,
  Compass,
  Radio,
  Utensils,
  KeyRound,
  LogOut,
  MessageSquare,
  Send,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  CheckCircle2,
  X,
  Plus,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GenerateClientLinkModal } from './GenerateClientLinkModal';
import {
  HotelInfo,
  ItineraryDay,
  ItineraryReviewComment,
  ItineraryReviewerConfig,
} from '../../types';
import {
  formatBannerDayDate,
  formatBannerDayTag,
  formatDayMealsLabel,
  formatLongDayDate,
  getCustomDayTitle,
  resolveDayMealsIncluded,
} from '../../utils/mealPlanUtils';
import {
  formatActivityTimeDisplay,
  sortActivitiesChronologically,
  sortDaysChronologically,
} from '../../utils/itinerarySortUtils';
import {
  ActiveReviewerSession,
  addItineraryReviewComment,
  deleteItineraryReviewComment,
  getItineraryReviewerConfig,
  loginAsItineraryReviewer,
  subscribeReviewCommentsForReviewer,
  subscribeReviewCommentsForStaff,
  toggleResolveReviewComment,
} from '../../firebase/reviewerService';

interface LiveClientViewProps {
  tripId?: string;
  onBackToConsole?: () => void;
}

export const LiveClientView: React.FC<LiveClientViewProps> = ({ tripId, onBackToConsole }) => {
  const {
    itineraries,
    hotels,
    staff,
    clientPortalTripId,
    lastLiveSyncTime,
    companyLogo,
    currentUser,
    isDataLoaded,
  } = useApp();

  const urlParams = new URLSearchParams(window.location.search);
  const requestedTripId = tripId || clientPortalTripId || urlParams.get('trip') || '';
  const trip = useMemo(() => {
    if (!isDataLoaded) return undefined;
    if (requestedTripId) {
      return itineraries.find((t) => t.id === requestedTripId);
    }
    return itineraries[0];
  }, [isDataLoaded, requestedTripId, itineraries]);

  const sortedDays = useMemo(
    () => sortDaysChronologically(trip?.days),
    [trip?.days]
  );

  const [activeDayIndex, setActiveDayIndex] = useState<number>(0);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [showSyncToast, setShowSyncToast] = useState(false);

  // Reviewer session held strictly in React memory (never localStorage/sessionStorage)
  const [reviewerSession, setReviewerSession] = useState<ActiveReviewerSession | null>(null);
  const [isReviewerLoginOpen, setIsReviewerLoginOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [isLoggingInReviewer, setIsLoggingInReviewer] = useState(false);
  const [reviewerLoginError, setReviewerLoginError] = useState<string | null>(null);

  // Staff-side reviewer config (loaded ONLY when logged-in staff views live link)
  const [staffReviewerConfig, setStaffReviewerConfig] = useState<ItineraryReviewerConfig | null>(null);

  // Private review comments (loaded ONLY when logged in as designated reviewer OR logged-in staff)
  const [reviewComments, setReviewComments] = useState<ItineraryReviewComment[]>([]);
  const [generalCommentDraft, setGeneralCommentDraft] = useState('');
  const [isPostingGeneral, setIsPostingGeneral] = useState(false);
  const [generalCommentError, setGeneralCommentError] = useState<string | null>(null);

  const [openActivityComposerId, setOpenActivityComposerId] = useState<string | null>(null);
  const [activityCommentDrafts, setActivityCommentDrafts] = useState<Record<string, string>>({});
  const [postingActivityId, setPostingActivityId] = useState<string | null>(null);
  const [activityCommentErrors, setActivityCommentErrors] = useState<Record<string, string>>({});

  const isLoggedInStaff = Boolean(currentUser);
  const isActiveReviewer = Boolean(reviewerSession && trip && reviewerSession.tripId === trip.id);
  const canSeeReviewerComments = isActiveReviewer || isLoggedInStaff;

  // Clear reviewer session if user navigates to a different trip
  useEffect(() => {
    if (reviewerSession && trip?.id && reviewerSession.tripId !== trip.id) {
      setReviewerSession(null);
    }
  }, [trip?.id, reviewerSession]);

  // Check URL query params for initial day jump (e.g. ?day=3)
  useEffect(() => {
    const dayParam = urlParams.get('day');
    if (dayParam && !isNaN(Number(dayParam)) && sortedDays.length > 0) {
      const idx = Math.max(0, Math.min(Number(dayParam) - 1, sortedDays.length - 1));
      setActiveDayIndex(idx);
      const targetDayNum = sortedDays[idx]?.dayNumber;
      if (targetDayNum) {
        setTimeout(() => {
          document.getElementById(`live-day-${targetDayNum}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 120);
      }
    }
  }, [trip?.id, sortedDays]);

  // Trigger brief visual pulse when an external live sync occurs
  useEffect(() => {
    setShowSyncToast(true);
    const timer = setTimeout(() => setShowSyncToast(false), 3500);
    return () => clearTimeout(timer);
  }, [lastLiveSyncTime]);

  // Subscribe to private reviewer comments ONLY for authenticated reviewer or logged-in staff
  useEffect(() => {
    if (!trip?.id || !canSeeReviewerComments) {
      setReviewComments([]);
      setStaffReviewerConfig(null);
      return;
    }

    let unsub: (() => void) | undefined;
    let active = true;

    if (isActiveReviewer && reviewerSession) {
      unsub = subscribeReviewCommentsForReviewer(
        trip.id,
        reviewerSession.commentKey,
        (items) => {
          if (active) setReviewComments(items);
        }
      );
    } else if (isLoggedInStaff) {
      unsub = subscribeReviewCommentsForStaff(trip.id, (items) => {
        if (active) setReviewComments(items);
      });
      getItineraryReviewerConfig(trip.id).then((cfg) => {
        if (active) setStaffReviewerConfig(cfg);
      });
    }

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [trip?.id, canSeeReviewerComments, isActiveReviewer, isLoggedInStaff, reviewerSession]);

  const generalComments = useMemo(
    () => reviewComments.filter((c) => c.scope === 'general'),
    [reviewComments]
  );

  const commentsByActivityId = useMemo(() => {
    const map: Record<string, ItineraryReviewComment[]> = {};
    for (const c of reviewComments) {
      if (c.scope === 'activity' && c.activityId) {
        if (!map[c.activityId]) map[c.activityId] = [];
        map[c.activityId].push(c);
      }
    }
    return map;
  }, [reviewComments]);

  const commentCountByDayId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of reviewComments) {
      if (c.scope === 'activity' && c.dayId) {
        map[c.dayId] = (map[c.dayId] || 0) + 1;
      }
    }
    return map;
  }, [reviewComments]);

  const activeCommentKey =
    (isActiveReviewer ? reviewerSession?.commentKey : undefined) ||
    staffReviewerConfig?.commentKey ||
    reviewComments[0]?.commentKey ||
    '';

  const canPostComment = Boolean(
    isActiveReviewer || (isLoggedInStaff && activeCommentKey)
  );

  const handleReviewerLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip) return;
    setReviewerLoginError(null);
    setIsLoggingInReviewer(true);

    try {
      const res = await loginAsItineraryReviewer({
        tripId: trip.id,
        email: loginEmail,
        password: loginPassword,
        reviewerSalt: trip.reviewerSalt,
      });

      if (!res.success) {
        setReviewerLoginError(res.error);
        return;
      }

      setReviewerSession(res.session);
      setLoginPassword('');
      setIsReviewerLoginOpen(false);
    } finally {
      setIsLoggingInReviewer(false);
    }
  };

  const handlePostGeneralComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip || !generalCommentDraft.trim() || !canPostComment || !activeCommentKey) return;
    setGeneralCommentError(null);
    setIsPostingGeneral(true);

    try {
      await addItineraryReviewComment({
        tripId: trip.id,
        scope: 'general',
        authorType: isActiveReviewer ? 'reviewer' : 'staff',
        authorEmail: isActiveReviewer
          ? reviewerSession!.email
          : currentUser?.email || 'staff@tourops360.com',
        authorName: isActiveReviewer
          ? reviewerSession!.email
          : currentUser?.name || 'Staff Member',
        content: generalCommentDraft,
        commentKey: activeCommentKey,
      });
      setGeneralCommentDraft('');
    } catch (err: any) {
      setGeneralCommentError(err?.message || 'Could not post comment. Please try again.');
    } finally {
      setIsPostingGeneral(false);
    }
  };

  const handlePostActivityComment = async (
    dayId: string,
    dayNumber: number,
    activityId: string,
    activityTitle: string
  ) => {
    if (!trip || !canPostComment || !activeCommentKey) return;
    const text = (activityCommentDrafts[activityId] || '').trim();
    if (!text) return;

    setActivityCommentErrors((prev) => ({ ...prev, [activityId]: '' }));
    setPostingActivityId(activityId);

    try {
      await addItineraryReviewComment({
        tripId: trip.id,
        scope: 'activity',
        dayId,
        dayNumber,
        activityId,
        activityTitle,
        authorType: isActiveReviewer ? 'reviewer' : 'staff',
        authorEmail: isActiveReviewer
          ? reviewerSession!.email
          : currentUser?.email || 'staff@tourops360.com',
        authorName: isActiveReviewer
          ? reviewerSession!.email
          : currentUser?.name || 'Staff Member',
        content: text,
        commentKey: activeCommentKey,
      });
      setActivityCommentDrafts((prev) => ({ ...prev, [activityId]: '' }));
    } catch (err: any) {
      setActivityCommentErrors((prev) => ({
        ...prev,
        [activityId]: err?.message || 'Could not post comment. Please try again.',
      }));
    } finally {
      setPostingActivityId(null);
    }
  };

  const canDeleteComment = (comment: ItineraryReviewComment): boolean => {
    if (isLoggedInStaff) return true;
    if (
      isActiveReviewer &&
      comment.authorType === 'reviewer' &&
      comment.authorEmail.toLowerCase() === reviewerSession!.email.toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  if (!isDataLoaded) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] text-slate-900 flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center mx-auto shadow-md">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-800 tracking-tight">
              Loading your itinerary...
            </p>
            <p className="text-xs text-slate-500">
              Retrieving the latest schedule and details
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] text-slate-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-amber-200/70 rounded-3xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">Itinerary Not Found</h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {requestedTripId
              ? 'This live link does not match an active itinerary. Please check the link or contact your tour coordinator.'
              : 'No itinerary is currently available.'}
          </p>
          {onBackToConsole && isLoggedInStaff && (
            <button
              onClick={onBackToConsole}
              className="mt-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Operator Console</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const leadStaff = staff.find((s) => s.id === trip.leadStaffId) || staff[0];

  const resolveDayHotel = (day: ItineraryDay): HotelInfo | null => {
    const foundHotel = day.hotelId ? hotels.find((h) => h.id === day.hotelId) : null;
    if (foundHotel) return foundHotel;
    if (!day.hotelName) return null;
    return {
      id: day.hotelId || `hotel-client-${day.id}`,
      name: day.hotelName,
      city: '',
      country: '',
      address: '',
      starRating: 5,
      imageUrl:
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
      galleryUrls: [
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
      ],
      description: '',
      roomType: 'Deluxe Suite',
      boardBasis: 'Bed & Breakfast',
      amenities: ['Concierge Service', 'Luxury Suite', 'Breakfast Included'],
      checkInTime: '15:00',
      checkOutTime: '11:00',
      contactPhone: '+972 2-555-0100',
      pricePerNight: 450,
      currency: trip.currency,
    };
  };

  const handleJumpToDay = (idx: number, dayNumber: number) => {
    setActiveDayIndex(idx);
    document.getElementById(`live-day-${dayNumber}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const trimmedItineraryDesc = trip.itineraryDescription?.trim() || '';
  const trimmedOverview = trip.overview?.trim() || '';
  const itineraryIntroText = trimmedItineraryDesc || trimmedOverview;
  const hasSeparateOverviewCard =
    Boolean(trimmedItineraryDesc) &&
    Boolean(trimmedOverview) &&
    trimmedOverview !== trimmedItineraryDesc;

  const handlePrint = () => {
    window.print();
  };

  const formattedSyncTime = new Date(lastLiveSyncTime).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-slate-900 font-sans pb-20">
      {/* Top Floating Client Header Bar (Hidden in Print) */}
      <div className="no-print bg-slate-950 text-white sticky top-0 z-40 px-4 sm:px-6 py-3 border-b border-slate-800 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Top-Left Corner: Login as Reviewer Button */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isActiveReviewer ? (
              <div className="flex items-center gap-2 bg-indigo-600/25 border border-indigo-400/40 px-3 py-1 rounded-lg">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="text-xs font-bold text-indigo-100 max-w-[180px] truncate">
                  Reviewer: {reviewerSession?.email}
                </span>
                <button
                  type="button"
                  onClick={() => setReviewerSession(null)}
                  className="ml-1 flex items-center gap-1 text-[11px] font-bold text-indigo-200 hover:text-white bg-indigo-500/30 hover:bg-indigo-500/50 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                  title="Sign out of reviewer mode"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Log out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setReviewerLoginError(null);
                  setIsReviewerLoginOpen(true);
                }}
                className="flex items-center space-x-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1.5 rounded-lg transition-colors shadow-xs cursor-pointer"
                title="Sign in with your designated reviewer email and password to add private comments"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Login as Reviewer</span>
              </button>
            )}

            {onBackToConsole && isLoggedInStaff && (
              <button
                onClick={onBackToConsole}
                className="flex items-center space-x-1.5 text-xs text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Operator Console</span>
              </button>
            )}

            {isLoggedInStaff && !isActiveReviewer && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-bold text-indigo-200 bg-indigo-950/80 border border-indigo-500/40 px-2.5 py-1 rounded-full">
                <Lock className="w-3 h-3 text-indigo-300" />
                <span>Staff View &bull; Private Comments Visible</span>
              </span>
            )}

            {companyLogo && (
              <div className="h-8 max-w-[130px] px-2 py-0.5 bg-white/10 rounded-lg flex items-center justify-center border border-white/20">
                <img src={companyLogo} alt="Company Logo" className="max-h-7 max-w-[110px] object-contain" />
              </div>
            )}

            <div className="hidden lg:flex items-center space-x-2 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-emerald-400 font-bold uppercase tracking-wider text-[11px]">
                Live Client Portal
              </span>
              <span className="text-slate-600">|</span>
              <div className="flex items-center space-x-1.5 text-slate-300 text-xs bg-slate-900 px-2.5 py-0.5 rounded-full border border-slate-800">
                <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                <span>Live Sync Active</span>
                <span className="text-slate-500 font-mono text-[10px]">({formattedSyncTime})</span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {isLoggedInStaff && (
              <button
                onClick={() => setIsShareModalOpen(true)}
                className="flex items-center space-x-1.5 text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-lg transition-colors shadow-xs cursor-pointer"
                title="Generate and copy live share link"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Live Link</span>
              </button>
            )}
            <button
              onClick={handlePrint}
              className="flex items-center space-x-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real-time Sync Toast Notification */}
      {showSyncToast && (
        <div className="no-print bg-emerald-600 text-white px-4 py-2 text-center text-xs font-bold tracking-wide flex items-center justify-center space-x-2 shadow-md animate-fadeIn">
          <span className="w-2 h-2 rounded-full bg-white animate-ping" />
          <span>Itinerary Updated Live: Concierge modifications synchronized across your session.</span>
        </div>
      )}

      {/* Main Hero Banner — Expands naturally so the entire banner is visible without cropping */}
      {(() => {
        const showHeroTitleAndDates = trip.showHeroTitleAndDates !== false;
        return (
          <div className="relative w-full bg-slate-950 text-white overflow-hidden">
            <img
              src={
                trip.heroImage?.trim() ||
                'https://images.unsplash.com/photo-1544971587-b842c27f8e14?w=1200&auto=format&fit=crop&q=80'
              }
              alt={trip.title}
              referrerPolicy="no-referrer"
              className="w-full h-auto block"
            />

            {showHeroTitleAndDates && (
              <>
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent pointer-events-none" />
                <div className="absolute bottom-5 sm:bottom-8 left-0 right-0 max-w-6xl mx-auto px-6 sm:px-8">
                  <h1 className="text-2xl sm:text-5xl font-extrabold font-serif-display tracking-tight text-white max-w-3xl leading-tight drop-shadow-md">
                    {trip.title}
                  </h1>

                  <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-100 mt-3 drop-shadow-xs">
                    <div className="flex items-center space-x-2">
                      <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        {formatLongDayDate(trip.startDate)} &mdash; {formatLongDayDate(trip.endDate)} ({trip.days.length} Days)
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Custom Logo Placed on this Itinerary */}
            {trip.logoUrl && (
              <div className="absolute top-4 right-4 sm:top-6 sm:right-8 h-12 max-w-[160px] px-3 py-1 bg-white/95 backdrop-blur-md rounded-2xl shadow-xl flex items-center justify-center border border-white/50">
                <img
                  src={trip.logoUrl}
                  alt="Particular Itinerary Logo"
                  className="max-h-10 max-w-[140px] object-contain"
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* PRIVATE GENERAL REVIEWER COMMENTS AT TOP (Strictly hidden from non-reviewer live-link visitors & print) */}
      {canSeeReviewerComments && (
        <div className="no-print max-w-6xl mx-auto px-4 sm:px-8 mt-6">
          <div className="bg-indigo-50/90 border border-indigo-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200/80">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold text-indigo-950 uppercase tracking-wider">
                      General Itinerary Comments
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-900 text-indigo-100">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Private &mdash; Visible Only to Reviewer &amp; Logged-in Staff</span>
                    </span>
                  </div>
                  <p className="text-xs text-indigo-800/80 mt-0.5">
                    Leave overall notes on pacing, hotels, dates, or logistics here, or comment directly on individual itinerary items below.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-indigo-700 bg-white px-3 py-1 rounded-full border border-indigo-200">
                {generalComments.length} {generalComments.length === 1 ? 'comment' : 'comments'}
              </span>
            </div>

            {generalComments.length > 0 ? (
              <div className="space-y-2.5">
                {generalComments.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3.5 rounded-2xl border transition-all ${
                      c.resolved
                        ? 'bg-white/60 border-slate-200 opacity-75'
                        : c.authorType === 'staff'
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-white border-indigo-200 shadow-2xs'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            c.authorType === 'staff'
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-indigo-600 text-white'
                          }`}
                        >
                          {c.authorType === 'staff' ? 'Staff' : 'Reviewer'}
                        </span>
                        <span className="text-xs font-bold text-slate-900">{c.authorName}</span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(c.createdAt).toLocaleString()}
                        </span>
                        {c.resolved && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Resolved</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isLoggedInStaff && (
                          <button
                            type="button"
                            onClick={() => toggleResolveReviewComment(c.id, !c.resolved)}
                            className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                          >
                            {c.resolved ? 'Reopen' : 'Mark Resolved'}
                          </button>
                        )}
                        {canDeleteComment(c) && (
                          <button
                            type="button"
                            onClick={() => deleteItineraryReviewComment(c.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {c.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-indigo-800/70 italic">
                No general comments yet.
              </p>
            )}

            {canPostComment ? (
              <form onSubmit={handlePostGeneralComment} className="space-y-2">
                <textarea
                  rows={2}
                  maxLength={3000}
                  value={generalCommentDraft}
                  onChange={(e) => setGeneralCommentDraft(e.target.value)}
                  placeholder={
                    isActiveReviewer
                      ? 'Add a general comment or feedback about this itinerary...'
                      : 'Add a staff reply visible to the reviewer and staff...'
                  }
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-indigo-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl outline-none text-slate-800"
                />
                {generalCommentError && (
                  <p className="text-xs font-semibold text-red-700">{generalCommentError}</p>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isPostingGeneral || !generalCommentDraft.trim()}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isPostingGeneral ? 'Posting...' : 'Post General Comment'}</span>
                  </button>
                </div>
              </form>
            ) : (
              isLoggedInStaff && (
                <p className="text-[11px] text-indigo-700 bg-white/80 border border-indigo-200 rounded-xl px-3 py-2">
                  No reviewer is currently assigned to this itinerary. Assign a reviewer in the Itinerary Builder to allow reviewer logins and threaded replies.
                </p>
              )
            )}
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-8 mt-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Editorial Intro + Full Vertical Day-by-Day Itinerary (2 cols) */}
        <div className="lg:col-span-2 space-y-8">
          {/* Dedicated Crew & Distinct Overview (only if distinct from the Day 1 intro or crew assigned) */}
          {(hasSeparateOverviewCard || trip.guideName || trip.driverName) && (
            <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/80">
              {hasSeparateOverviewCard && (
                <>
                  <h2 className="text-xl font-bold font-serif-display text-[#14233C] mb-3">
                    Journey Overview
                  </h2>
                  <p className="text-slate-700 text-sm leading-relaxed whitespace-pre-line">
                    {trip.overview}
                  </p>
                </>
              )}

              {(trip.guideName || trip.driverName) && (
                <div className={hasSeparateOverviewCard ? 'mt-6 pt-6 border-t border-slate-100' : ''}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                    Dedicated Private Escort &amp; Operations Crew
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {trip.guideName && (
                      <div className="flex items-center gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                        <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shrink-0 shadow-xs">
                          <Compass className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                            Dedicated Private Tour Guide
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                            {trip.guideName}
                          </div>
                        </div>
                      </div>
                    )}

                    {trip.driverName && (
                      <div className="flex items-center gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                        <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-400 font-black flex items-center justify-center shrink-0 shadow-xs">
                          <Building className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                            Dedicated Executive Chauffeur
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                            {trip.driverName}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Editorial Itinerary Heading & Description Above Day 1 */}
          <div className="text-center max-w-3xl mx-auto pt-3 pb-1 px-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#B58932]">
              DAY BY DAY
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-serif-display text-[#14233C] tracking-tight mt-2">
              The Itinerary
            </h2>
            {itineraryIntroText && (
              <p className="text-slate-600 text-sm sm:text-[15px] leading-relaxed mt-3.5 whitespace-pre-line">
                {itineraryIntroText}
              </p>
            )}
          </div>

          {/* Quick-Jump Day Navigator (Scrolls Smoothly to Each Day) */}
          {sortedDays.length > 1 && (
            <div className="no-print flex space-x-2 overflow-x-auto pb-2 scrollbar-thin">
              {sortedDays.map((day, idx) => {
                const isActive = activeDayIndex === idx;
                const dayCommentCount = canSeeReviewerComments ? commentCountByDayId[day.id] || 0 : 0;
                const navCustomTitle = getCustomDayTitle(day.title);
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => handleJumpToDay(idx, day.dayNumber)}
                    className={`px-4 py-2.5 rounded-2xl text-left shrink-0 transition-all border cursor-pointer ${
                      isActive
                        ? 'bg-[#14233C] text-white border-[#14233C] shadow-md ring-2 ring-[#B58932]/30'
                        : 'bg-white text-slate-700 border-stone-200 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#D4A44C]">
                        Day {day.dayNumber}
                      </div>
                      {dayCommentCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-indigo-500 text-white text-[9px] font-extrabold flex items-center gap-0.5">
                          <MessageSquare className="w-2.5 h-2.5" />
                          {dayCommentCount}
                        </span>
                      )}
                    </div>
                    {navCustomTitle && (
                      <div className="text-xs font-bold truncate max-w-[150px]">{navCustomTitle}</div>
                    )}
                    <div className={`text-[10px] mt-0.5 ${isActive ? 'text-slate-300' : 'text-slate-400'}`}>
                      {formatLongDayDate(day.date)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* All Days Rendered Vertically with Photo Banners Between Each Day */}
          <div className="space-y-10">
            {sortedDays.map((day) => {
              const sortedActivities = sortActivitiesChronologically(day.activities);
              const dayHotel = resolveDayHotel(day);
              const resolvedMeals = resolveDayMealsIncluded(day, trip.mealPlan);
              const mealsLabel = formatDayMealsLabel(resolvedMeals);
              const bannerTag = formatBannerDayTag(day.dayNumber, day.bannerLabel);
              const bannerDate = formatBannerDayDate(day.date);
              const showBannerOverlay = day.showBannerOverlay !== false;
              const customDayTitle = getCustomDayTitle(day.title);

              return (
                <section
                  key={day.id}
                  id={`live-day-${day.dayNumber}`}
                  className="scroll-mt-24 space-y-4"
                >
                  {/* Small Photo Banner Above/Between Days (when configured) */}
                  {day.bannerImage?.trim() &&
                    (showBannerOverlay ? (
                      <div className="relative h-44 sm:h-52 md:h-56 w-full rounded-2xl overflow-hidden bg-slate-900 shadow-md">
                        <img
                          src={day.bannerImage.trim()}
                          alt={customDayTitle || `Day ${day.dayNumber}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-center"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent" />
                        <div className="absolute bottom-5 left-5 right-5 sm:bottom-6 sm:left-7 sm:right-7">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="px-3.5 py-0.5 rounded-full bg-[#B58932] text-white text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.15em] shadow-xs">
                              {bannerTag}
                            </span>
                            {bannerDate && (
                              <span className="text-white/95 font-serif-display italic text-xs sm:text-sm tracking-[0.12em] uppercase drop-shadow-xs">
                                {bannerDate}
                              </span>
                            )}
                          </div>
                          {customDayTitle && (
                            <h3 className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-serif-display text-white tracking-tight drop-shadow-sm">
                              {customDayTitle}
                            </h3>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="relative w-full rounded-2xl overflow-hidden bg-slate-900 shadow-md">
                        <img
                          src={day.bannerImage.trim()}
                          alt={customDayTitle || `Day ${day.dayNumber}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-auto block"
                        />
                      </div>
                    ))}

                  {/* Day Schedule Card */}
                  <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/80 space-y-6">
                    {/* Clean Editorial Header when no custom photo banner is set */}
                    {!day.bannerImage?.trim() && (
                      <div className="pb-4 border-b border-stone-100 space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="px-3 py-0.5 rounded-full bg-[#B58932] text-white text-[10px] font-bold uppercase tracking-[0.15em]">
                            {bannerTag}
                          </span>
                          {bannerDate && (
                            <span className="text-slate-500 font-serif-display italic text-xs tracking-[0.1em] uppercase">
                              {bannerDate}
                            </span>
                          )}
                        </div>
                        {customDayTitle && (
                          <h3 className="text-2xl font-bold font-serif-display text-[#14233C]">
                            {customDayTitle}
                          </h3>
                        )}
                      </div>
                    )}

                    {/* Day's Activities Timeline (Client-safe only — zero operator notes or guide-only contact fields) */}
                    <div className="space-y-4">
                      {sortedActivities.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-2">
                          Schedule details for this day will be updated shortly.
                        </p>
                      ) : (
                        <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-stone-200">
                          {sortedActivities.map((act) => {
                            const itemComments = canSeeReviewerComments
                              ? commentsByActivityId[act.id] || []
                              : [];
                            const isComposerOpen =
                              openActivityComposerId === act.id || itemComments.length > 0;
                            const draftValue = activityCommentDrafts[act.id] || '';
                            const itemError = activityCommentErrors[act.id] || '';

                            return (
                              <div key={act.id} className="relative group">
                                {/* Timeline dot */}
                                <div className="absolute -left-[27px] top-1.5 w-3.5 h-3.5 rounded-full bg-[#B58932] ring-4 ring-white shadow-xs" />

                                <div className="bg-[#FAF8F3]/75 hover:bg-amber-50/40 rounded-2xl p-4 border border-stone-200/80 transition-colors">
                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                    <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5" />
                                      {formatActivityTimeDisplay(act)}
                                    </span>
                                    {act.isOptional && (
                                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 bg-amber-100/90 border border-amber-300/80 px-2.5 py-0.5 rounded-full">
                                        Optional Activity
                                      </span>
                                    )}
                                  </div>

                                  <h5 className="text-base font-bold text-[#14233C]">{act.title}</h5>
                                  {act.description && (
                                    <p className="text-xs text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
                                      {act.description}
                                    </p>
                                  )}

                                  {(act.location?.trim() || (act.included && !act.isOptional)) && (
                                    <div className="flex items-center space-x-1.5 text-xs text-slate-500 mt-3 pt-3 border-t border-stone-200/60">
                                      {act.location?.trim() && (
                                        <>
                                          <MapPin className="w-3.5 h-3.5 text-[#B58932] shrink-0" />
                                          <span>{act.location.trim()}</span>
                                        </>
                                      )}
                                      {act.included && !act.isOptional && (
                                        <span className="ml-auto text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                                          Included in Tour
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {/* PRIVATE PER-ITEM REVIEWER COMMENTS (Strictly hidden from non-reviewer live-link visitors & print) */}
                                  {canSeeReviewerComments && (
                                    <div className="no-print mt-3 pt-3 border-t border-indigo-200/70 space-y-2.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-900">
                                          <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                                          <span>
                                            Private Comments ({itemComments.length})
                                          </span>
                                          <span className="text-[10px] font-semibold text-indigo-600/80 hidden sm:inline">
                                            &bull; Reviewer &amp; Staff Only
                                          </span>
                                        </div>
                                        {canPostComment && !isComposerOpen && (
                                          <button
                                            type="button"
                                            onClick={() => setOpenActivityComposerId(act.id)}
                                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                          >
                                            <Plus className="w-3 h-3" />
                                            <span>Add Comment</span>
                                          </button>
                                        )}
                                      </div>

                                      {itemComments.length > 0 && (
                                        <div className="space-y-2">
                                          {itemComments.map((c) => (
                                            <div
                                              key={c.id}
                                              className={`p-3 rounded-xl border text-xs ${
                                                c.resolved
                                                  ? 'bg-white/70 border-slate-200 opacity-75'
                                                  : c.authorType === 'staff'
                                                  ? 'bg-amber-50/90 border-amber-200'
                                                  : 'bg-indigo-50/80 border-indigo-200'
                                              }`}
                                            >
                                              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span
                                                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                                                      c.authorType === 'staff'
                                                        ? 'bg-amber-200 text-amber-950'
                                                        : 'bg-indigo-600 text-white'
                                                    }`}
                                                  >
                                                    {c.authorType === 'staff' ? 'Staff' : 'Reviewer'}
                                                  </span>
                                                  <span className="font-bold text-slate-900">
                                                    {c.authorName}
                                                  </span>
                                                  <span className="text-[10px] text-slate-400">
                                                    {new Date(c.createdAt).toLocaleString()}
                                                  </span>
                                                  {c.resolved && (
                                                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                                                      Resolved
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="flex items-center gap-1">
                                                  {isLoggedInStaff && (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        toggleResolveReviewComment(c.id, !c.resolved)
                                                      }
                                                      className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                                                    >
                                                      {c.resolved ? 'Reopen' : 'Resolve'}
                                                    </button>
                                                  )}
                                                  {canDeleteComment(c) && (
                                                    <button
                                                      type="button"
                                                      onClick={() => deleteItineraryReviewComment(c.id)}
                                                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                                      title="Delete comment"
                                                    >
                                                      <Trash2 className="w-3 h-3" />
                                                    </button>
                                                  )}
                                                </div>
                                              </div>
                                              <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                                                {c.content}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {canPostComment && isComposerOpen && (
                                        <div className="space-y-1.5">
                                          <div className="flex gap-2">
                                            <input
                                              type="text"
                                              maxLength={3000}
                                              value={draftValue}
                                              onChange={(e) =>
                                                setActivityCommentDrafts((prev) => ({
                                                  ...prev,
                                                  [act.id]: e.target.value,
                                                }))
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter' && !e.shiftKey) {
                                                  e.preventDefault();
                                                  handlePostActivityComment(
                                                    day.id,
                                                    day.dayNumber,
                                                    act.id,
                                                    act.title
                                                  );
                                                }
                                              }}
                                              placeholder={`Add a private comment on "${act.title}"...`}
                                              className="flex-1 px-3 py-1.5 text-xs bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl outline-none text-slate-800"
                                            />
                                            <button
                                              type="button"
                                              disabled={
                                                postingActivityId === act.id || !draftValue.trim()
                                              }
                                              onClick={() =>
                                                handlePostActivityComment(
                                                  day.id,
                                                  day.dayNumber,
                                                  act.id,
                                                  act.title
                                                )
                                              }
                                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center gap-1 shrink-0 cursor-pointer"
                                            >
                                              <Send className="w-3 h-3" />
                                              <span>
                                                {postingActivityId === act.id ? 'Posting...' : 'Post'}
                                              </span>
                                            </button>
                                          </div>
                                          {itemError && (
                                            <p className="text-[11px] font-semibold text-red-700">
                                              {itemError}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Overnight & Meals Included */}
                    {(dayHotel || !trip.hideMealsOnLiveLink) && (
                      <div className="pt-5 border-t border-stone-100">
                        <div
                          className={`grid grid-cols-1 ${
                            dayHotel && !trip.hideMealsOnLiveLink ? 'sm:grid-cols-2' : ''
                          } gap-3`}
                        >
                          {dayHotel && (
                            <div className="p-4 bg-[#14233C] text-white rounded-2xl border border-slate-800 flex items-center gap-3.5">
                              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
                                <Building className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4A44C]">
                                  Overnight
                                </div>
                                <div className="text-base font-bold font-serif-display text-white mt-0.5 truncate">
                                  {dayHotel.name}
                                </div>
                              </div>
                            </div>
                          )}

                          {!trip.hideMealsOnLiveLink && (
                            <div className="p-4 bg-[#FAF8F3] text-slate-900 rounded-2xl border border-stone-200 flex items-center gap-3.5">
                              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                                <Utensils className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                  Meals Included
                                </div>
                                <div className="text-base font-bold text-slate-900 mt-0.5">
                                  {mealsLabel}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* Right Column: Concierge Support (1 col) */}
        {leadStaff && (
          <div className="space-y-6">
            {/* Tour Director & 24/7 VIP Concierge Card */}
            <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>Dedicated Tour Director &amp; Concierge</span>
              </h3>

              <div className="flex items-center space-x-3 mb-4">
                {leadStaff.avatar && leadStaff.avatar.trim() ? (
                  <img
                    src={leadStaff.avatar}
                    alt={leadStaff.name}
                    className="w-14 h-14 rounded-2xl object-cover ring-2 ring-amber-500/20"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-500 text-slate-950 font-black text-lg flex items-center justify-center uppercase shadow-sm">
                    {leadStaff.name ? leadStaff.name.split(' ').map((n) => n[0]).join('').slice(0, 2) : 'TD'}
                  </div>
                )}
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{leadStaff.name}</h4>
                  <div className="text-xs text-slate-500">{leadStaff.role}</div>
                  <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
                    Assigned 24/7 to your party
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
                <div className="flex items-center space-x-2 text-slate-700">
                  <Phone className="w-3.5 h-3.5 text-amber-600" />
                  <span className="font-medium">{leadStaff.phone}</span>
                </div>
                <div className="flex items-center space-x-2 text-slate-700">
                  <Mail className="w-3.5 h-3.5 text-amber-600" />
                  <span className="font-medium">{leadStaff.email}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Reviewer Login Modal */}
      {isReviewerLoginOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsReviewerLoginOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 bg-slate-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Login as Reviewer</h3>
                  <p className="text-[11px] text-slate-400">
                    Sign in to add private comments on this itinerary
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReviewerLoginOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReviewerLoginSubmit} className="p-6 space-y-4">
              {!trip.hasReviewer && !trip.reviewerSalt ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600">
                  No reviewer has been assigned to this itinerary yet. Please contact the tour operator if you need reviewer access.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Reviewer Email Address
                    </label>
                    <input
                      type="email"
                      required
                      autoFocus
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="Enter your designated email"
                      className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white rounded-xl outline-none text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Reviewer Password
                    </label>
                    <div className="relative">
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your reviewer password"
                        className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-slate-50 border border-slate-300 focus:border-indigo-500 focus:bg-white rounded-xl outline-none font-mono text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {reviewerLoginError && (
                    <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                      {reviewerLoginError}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Lock className="w-3 h-3 text-indigo-600" />
                      <span>Private to you &amp; staff</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsReviewerLoginOpen(false)}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isLoggingInReviewer}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold rounded-xl shadow-xs cursor-pointer"
                      >
                        {isLoggingInReviewer ? 'Verifying...' : 'Log In as Reviewer'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Share / Generate Live Client Link Modal (Staff Only) */}
      {isLoggedInStaff && (
        <GenerateClientLinkModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          tripId={trip.id}
        />
      )}
    </div>
  );
};
