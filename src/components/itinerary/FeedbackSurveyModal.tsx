import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Building,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Lock,
  MessageSquare,
  QrCode,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  HotelInfo,
  Itinerary,
  ItineraryActivity,
  ItineraryFeedbackSurveyResponse,
} from '../../types';
import {
  AggregatedRatingStats,
  aggregateSurveyResults,
  buildLiveSurveyUrl,
  buildSurveyDefinition,
} from '../../utils/feedbackSurveyUtils';
import {
  deleteFeedbackSurveyResponse,
  subscribeFeedbackSurveyResponses,
} from '../../firebase/feedbackSurveyService';
import {
  sortActivitiesChronologically,
  sortDaysChronologically,
} from '../../utils/itinerarySortUtils';

interface FeedbackSurveyModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: Itinerary;
  hotels: HotelInfo[];
  onToggleActivityInSurvey: (
    dayId: string,
    activity: ItineraryActivity,
    include: boolean
  ) => void;
  onPreviewLiveSurvey: (tripId: string) => void;
}

const RatingSummaryRow: React.FC<{ stats: AggregatedRatingStats }> = ({ stats }) => {
  const pct = stats.count > 0 ? Math.min(100, (stats.average / 5) * 100) : 0;
  return (
    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold text-slate-900">{stats.label}</div>
          {stats.subtitle && (
            <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
              {stats.subtitle}
            </div>
          )}
        </div>
        <div className="text-right shrink-0">
          {stats.count > 0 ? (
            <>
              <div className="text-sm font-black text-slate-900 flex items-center justify-end gap-1">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>{stats.average.toFixed(2)}</span>
                <span className="text-[10px] font-semibold text-slate-400">/ 5</span>
              </div>
              <div className="text-[10px] text-slate-500">
                {stats.count} {stats.count === 1 ? 'rating' : 'ratings'}
              </div>
            </>
          ) : (
            <span className="text-[11px] text-slate-400 italic">No ratings yet</span>
          )}
        </div>
      </div>

      {stats.count > 0 && (
        <>
          <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                stats.average >= 4
                  ? 'bg-emerald-500'
                  : stats.average >= 3
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="grid grid-cols-5 gap-1 pt-0.5">
            {([1, 2, 3, 4, 5] as const).map((score) => (
              <div
                key={score}
                className="text-center px-1 py-0.5 rounded-lg bg-white border border-slate-200/80 text-[10px]"
              >
                <span className="font-bold text-slate-600">{score}★:</span>{' '}
                <span className="font-extrabold text-slate-900">
                  {stats.distribution[score] || 0}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export const FeedbackSurveyModal: React.FC<FeedbackSurveyModalProps> = ({
  isOpen,
  onClose,
  trip,
  hotels,
  onToggleActivityInSurvey,
  onPreviewLiveSurvey,
}) => {
  const [activeTab, setActiveTab] = useState<'setup' | 'results'>('setup');
  const [responses, setResponses] = useState<ItineraryFeedbackSurveyResponse[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [expandedResponseId, setExpandedResponseId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const surveyUrl = useMemo(() => buildLiveSurveyUrl(trip.id), [trip.id]);
  const surveyDef = useMemo(() => buildSurveyDefinition(trip, hotels), [trip, hotels]);
  const aggregated = useMemo(
    () => aggregateSurveyResults(responses, surveyDef),
    [responses, surveyDef]
  );

  // All activities across the itinerary chronologically so operators can also toggle them directly here
  const allItineraryActivities = useMemo(() => {
    const sortedDays = sortDaysChronologically(trip.days || []);
    const list: { dayId: string; dayNumber: number; date: string; activity: ItineraryActivity }[] = [];
    for (const day of sortedDays) {
      const sortedActs = sortActivitiesChronologically(day.activities || []);
      for (const act of sortedActs) {
        list.push({ dayId: day.id, dayNumber: day.dayNumber, date: day.date, activity: act });
      }
    }
    return list;
  }, [trip.days]);

  useEffect(() => {
    if (!isOpen || !trip?.id) return;
    const unsub = subscribeFeedbackSurveyResponses(trip.id, setResponses);
    return () => unsub();
  }, [isOpen, trip?.id]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'setup' || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, surveyUrl, {
      width: 148,
      margin: 1,
      color: { dark: '#14233C', light: '#FFFFFF' },
    }).catch(() => {});
  }, [isOpen, activeTab, surveyUrl]);

  if (!isOpen) return null;

  const displayTourName = trip.tourName?.trim() || trip.title;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(surveyUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleCopyInviteMessage = async () => {
    const msg = `We hope you enjoyed ${displayTourName}!\n\nPlease take a minute to share your anonymous feedback (rated 1–5):\n${surveyUrl}`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleExportCsv = () => {
    const headers = ['Response #', 'Submitted At', 'Category', 'Item', 'Rating (1-5)', 'Overall Comment'];
    const rows: string[][] = [];

    responses.forEach((res, idx) => {
      const respLabel = `Response #${responses.length - idx}`;
      const ts = new Date(res.submittedAt).toLocaleString();
      const comment = (res.overallComment || '').replace(/\r?\n/g, ' ');

      for (const a of res.activityRatings || []) {
        rows.push([
          respLabel,
          ts,
          'Activity',
          a.dayNumber ? `Day ${a.dayNumber} - ${a.label}` : a.label,
          String(a.rating),
          comment,
        ]);
      }
      if (res.guideRating !== undefined) {
        rows.push([
          respLabel,
          ts,
          'Guide',
          res.guideName || 'Your Guide',
          String(res.guideRating),
          comment,
        ]);
      }
      if (res.driverRating !== undefined) {
        rows.push([
          respLabel,
          ts,
          'Driver',
          res.driverName || 'Your Driver',
          String(res.driverRating),
          comment,
        ]);
      }
      for (const h of res.hotelRatings || []) {
        rows.push([respLabel, ts, 'Hotel', h.label, String(h.rating), comment]);
      }
    });

    const escapeCell = (c: string) => `"${c.replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${trip.code || trip.id}-feedback-survey-results.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteResponse = async (responseId: string) => {
    setDeletingId(responseId);
    try {
      await deleteFeedbackSurveyResponse(responseId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold">
                Tour Feedback Survey &amp; Results
              </h3>
              <p className="text-[11px] text-slate-400">
                {displayTourName} &bull; Anonymous 1&ndash;5 Guest Ratings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-3 pb-0 bg-slate-50 border-b border-slate-200 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('setup')}
            className={`px-4 py-2.5 text-xs font-extrabold rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'setup'
                ? 'border-amber-500 text-slate-900 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-amber-600" />
            <span>Survey Link &amp; Setup</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('results')}
            className={`px-4 py-2.5 text-xs font-extrabold rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'results'
                ? 'border-amber-500 text-slate-900 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Operator Results</span>
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
              {responses.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
          {activeTab === 'setup' ? (
            <>
              {/* Live Survey Link Card */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50 via-white to-slate-50 border-2 border-amber-300 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">
                      <Lock className="w-3 h-3" />
                      <span>Live Anonymous Survey Link</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Share this live link with tour guests after the trip. No login is
                      required, responses are completely anonymous, and results appear
                      immediately in the <strong>Operator Results</strong> tab.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        readOnly
                        value={surveyUrl}
                        onFocus={(e) => e.target.select()}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl text-slate-800 outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-amber-400 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPreviewLiveSurvey(trip.id);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Live Survey</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyInviteMessage}
                        className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedMessage ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Invite Copied!</span>
                          </>
                        ) : (
                          <>
                            <MessageSquare className="w-3.5 h-3.5 text-slate-600" />
                            <span>Copy Share Message</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* QR Code */}
                  <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col items-center shrink-0 self-start md:self-center">
                    <canvas ref={qrCanvasRef} className="rounded-lg" />
                    <span className="text-[10px] font-bold text-slate-500 mt-1.5 flex items-center gap-1">
                      <QrCode className="w-3 h-3 text-amber-600" />
                      Scan to Open Survey
                    </span>
                  </div>
                </div>
              </div>

              {/* Survey Structure Preview in Exact Order */}
              <div className="space-y-4">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Survey Questions Order (Rated 1 = Worst to 5 = Best)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tick activities below (or inside any activity form in the itinerary
                    builder) to include them in the survey.
                  </p>
                </div>

                {/* 1. Included Activities */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      1. Included Activities ({surveyDef.activities.length} selected)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Tick to include in tour feedback survey
                    </span>
                  </div>

                  {allItineraryActivities.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">
                      No activities added to this itinerary yet.
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
                      {allItineraryActivities.map(({ dayId, dayNumber, activity }) => {
                        const checked = Boolean(activity.includeInFeedbackSurvey);
                        return (
                          <label
                            key={activity.id}
                            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                              checked ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                onToggleActivityInSurvey(dayId, activity, e.target.checked)
                              }
                              className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 shrink-0"
                            />
                            <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-100/80 px-1.5 py-0.5 rounded shrink-0">
                              Day {dayNumber}
                            </span>
                            <span className="text-xs font-bold text-slate-900 flex-1 truncate">
                              {activity.title}
                            </span>
                            {checked && (
                              <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                                Included
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Your Guide & 3. Your Driver */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                      <Compass className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        2. Placed Below Activities
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        Your Guide{surveyDef.guideName ? ` — ${surveyDef.guideName}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-200 text-slate-800 flex items-center justify-center shrink-0">
                      <Car className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        3. Placed Below Guide
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        Your Driver{surveyDef.driverName ? ` — ${surveyDef.driverName}` : ''}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. Hotels Stayed At */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-amber-600" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      4. Hotels Stayed At ({surveyDef.hotels.length})
                    </span>
                  </div>
                  {surveyDef.hotels.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      No overnight hotels assigned to days on this itinerary yet. Once hotels
                      are added to days, each unique hotel automatically appears here.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {surveyDef.hotels.map((h) => (
                        <span
                          key={h.itemId}
                          className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
                        >
                          {h.hotelName}{' '}
                          {h.nightsLabel && (
                            <span className="text-[10px] font-semibold text-slate-400">
                              ({h.nightsLabel})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* TAB 2: OPERATOR RESULTS */
            <div className="space-y-6">
              {responses.length === 0 ? (
                <div className="p-10 rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50/70 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto">
                    <BarChart3 className="w-6 h-6 text-slate-400" />
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-800">
                    No Survey Responses Yet
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Once guests submit feedback using the live survey link, anonymous
                    1&ndash;5 ratings for activities, guide, driver, and hotels will appear
                    here automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('setup')}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-amber-400 text-xs font-bold cursor-pointer"
                  >
                    Get Live Survey Link
                  </button>
                </div>
              ) : (
                <>
                  {/* Top Summary KPIs */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                      <div className="p-3.5 rounded-2xl bg-slate-900 text-white">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Responses
                        </div>
                        <div className="text-2xl font-black mt-0.5">
                          {aggregated.totalResponses}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                          Overall Avg
                        </div>
                        <div className="text-2xl font-black text-slate-900 mt-0.5">
                          {aggregated.overallAverage > 0
                            ? aggregated.overallAverage.toFixed(2)
                            : '—'}
                          <span className="text-xs font-semibold text-slate-400"> / 5</span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Guide Avg
                        </div>
                        <div className="text-2xl font-black text-slate-900 mt-0.5">
                          {aggregated.guide.count > 0
                            ? aggregated.guide.average.toFixed(2)
                            : '—'}
                          <span className="text-xs font-semibold text-slate-400"> / 5</span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-white border border-slate-200">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Driver Avg
                        </div>
                        <div className="text-2xl font-black text-slate-900 mt-0.5">
                          {aggregated.driver.count > 0
                            ? aggregated.driver.average.toFixed(2)
                            : '—'}
                          <span className="text-xs font-semibold text-slate-400"> / 5</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 self-start cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  {/* Aggregated Breakdowns in Exact Order */}
                  {aggregated.activities.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Included Activities Ratings
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {aggregated.activities.map((item) => (
                          <RatingSummaryRow key={item.itemId} stats={item} />
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Your Guide &amp; Your Driver
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <RatingSummaryRow stats={aggregated.guide} />
                      <RatingSummaryRow stats={aggregated.driver} />
                    </div>
                  </div>

                  {aggregated.hotels.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Hotels Stayed At
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {aggregated.hotels.map((item) => (
                          <RatingSummaryRow key={item.itemId} stats={item} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Individual Anonymous Responses */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-200">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Individual Anonymous Submissions ({responses.length})
                    </h4>
                    <div className="space-y-2">
                      {responses.map((res, idx) => {
                        const isExpanded = expandedResponseId === res.id;
                        const respNumber = responses.length - idx;
                        return (
                          <div
                            key={res.id}
                            className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                          >
                            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/70">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedResponseId(isExpanded ? null : res.id)
                                }
                                className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                              >
                                <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 text-[10px] font-black">
                                  Anonymous #{respNumber}
                                </span>
                                <span className="text-xs text-slate-600 truncate">
                                  {new Date(res.submittedAt).toLocaleString()}
                                </span>
                                {res.overallComment && (
                                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full hidden sm:inline">
                                    Has Comment
                                  </span>
                                )}
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-slate-400 ml-auto shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400 ml-auto shrink-0" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === res.id}
                                onClick={() => handleDeleteResponse(res.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                title="Delete response"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="p-4 space-y-3 text-xs border-t border-slate-100">
                                {(res.activityRatings || []).length > 0 && (
                                  <div>
                                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                                      Activities
                                    </div>
                                    <div className="space-y-1">
                                      {res.activityRatings.map((a) => (
                                        <div
                                          key={a.itemId}
                                          className="flex items-center justify-between gap-2"
                                        >
                                          <span className="text-slate-700">
                                            {a.dayNumber ? `Day ${a.dayNumber}: ` : ''}
                                            {a.label}
                                          </span>
                                          <span className="font-extrabold text-slate-900">
                                            {a.rating} / 5
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {(res.guideRating !== undefined ||
                                  res.driverRating !== undefined) && (
                                  <div className="pt-2 border-t border-slate-100 space-y-1">
                                    {res.guideRating !== undefined && (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-slate-700 font-semibold">
                                          Your Guide
                                          {res.guideName ? ` (${res.guideName})` : ''}
                                        </span>
                                        <span className="font-extrabold text-slate-900">
                                          {res.guideRating} / 5
                                        </span>
                                      </div>
                                    )}
                                    {res.driverRating !== undefined && (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-slate-700 font-semibold">
                                          Your Driver
                                          {res.driverName ? ` (${res.driverName})` : ''}
                                        </span>
                                        <span className="font-extrabold text-slate-900">
                                          {res.driverRating} / 5
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {(res.hotelRatings || []).length > 0 && (
                                  <div className="pt-2 border-t border-slate-100">
                                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                                      Hotels
                                    </div>
                                    <div className="space-y-1">
                                      {res.hotelRatings.map((h) => (
                                        <div
                                          key={h.itemId}
                                          className="flex items-center justify-between gap-2"
                                        >
                                          <span className="text-slate-700">{h.label}</span>
                                          <span className="font-extrabold text-slate-900">
                                            {h.rating} / 5
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {res.overallComment && (
                                  <div className="pt-2 border-t border-slate-100">
                                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                                      Anonymous Comment
                                    </div>
                                    <p className="text-slate-700 whitespace-pre-line bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                                      {res.overallComment}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
