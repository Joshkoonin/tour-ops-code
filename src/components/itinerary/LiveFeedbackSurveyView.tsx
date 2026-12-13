import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Star,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { buildSurveyDefinition } from '../../utils/feedbackSurveyUtils';
import { submitFeedbackSurveyResponse } from '../../firebase/feedbackSurveyService';
import { formatLongDayDate } from '../../utils/mealPlanUtils';
import { SurveyRatedItem } from '../../types';

interface LiveFeedbackSurveyViewProps {
  tripId?: string;
  onBackToConsole?: () => void;
}

const RATING_SCALE: { value: number; label: string }[] = [
  { value: 1, label: 'Worst' },
  { value: 2, label: 'Fair' },
  { value: 3, label: 'Good' },
  { value: 4, label: 'Very Good' },
  { value: 5, label: 'Best' },
];

const RatingPicker: React.FC<{
  value?: number;
  onChange: (rating: number) => void;
  ariaLabel: string;
}> = ({ value, onChange, ariaLabel }) => {
  return (
    <div className="space-y-1.5" role="radiogroup" aria-label={ariaLabel}>
      <div className="grid grid-cols-5 gap-2">
        {RATING_SCALE.map((opt) => {
          const isSelected = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(opt.value)}
              className={`py-2.5 px-1.5 rounded-xl border-2 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                isSelected
                  ? 'bg-[#14233C] border-[#B58932] text-white shadow-sm ring-2 ring-[#B58932]/30'
                  : 'bg-white border-stone-200 text-slate-700 hover:border-amber-400 hover:bg-amber-50/40'
              }`}
            >
              <span className="text-base font-extrabold leading-none">{opt.value}</span>
              <span
                className={`text-[10px] font-semibold leading-tight hidden sm:inline ${
                  isSelected ? 'text-[#E7C374]' : 'text-slate-400'
                }`}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 px-0.5 sm:hidden">
        <span>1 = Worst</span>
        <span>5 = Best</span>
      </div>
    </div>
  );
};

export const LiveFeedbackSurveyView: React.FC<LiveFeedbackSurveyViewProps> = ({
  tripId,
  onBackToConsole,
}) => {
  const { itineraries, hotels, companyLogo, currentUser, isDataLoaded } = useApp();

  const urlParams = new URLSearchParams(window.location.search);
  const urlTripId = urlParams.get('trip');
  const effectiveTripId = (tripId || urlTripId || '').trim();

  const trip = useMemo(() => {
    if (!effectiveTripId) return undefined;
    return itineraries.find((t) => t.id === effectiveTripId);
  }, [itineraries, effectiveTripId]);

  const surveyDef = useMemo(() => {
    if (!trip) return null;
    return buildSurveyDefinition(trip, hotels);
  }, [trip, hotels]);

  const [activityRatings, setActivityRatings] = useState<Record<string, number>>({});
  const [guideRating, setGuideRating] = useState<number | undefined>(undefined);
  const [driverRating, setDriverRating] = useState<number | undefined>(undefined);
  const [hotelRatings, setHotelRatings] = useState<Record<string, number>>({});
  const [overallComment, setOverallComment] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Wait for Firestore data before rendering so a wrong default tour never flashes
  if (!isDataLoaded) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-stone-200 shadow-sm px-8 py-10 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
            <Loader2 className="w-6 h-6 text-[#B58932] animate-spin" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold font-serif-display text-[#14233C]">
              Loading Tour Feedback Survey
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Preparing your anonymous tour evaluation form…
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!trip || !surveyDef) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-stone-200 shadow-sm px-8 py-10 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6 text-rose-600" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold font-serif-display text-[#14233C]">
              Survey Not Found
            </h1>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              This tour feedback survey link is invalid or the itinerary is no longer available.
            </p>
          </div>
          {currentUser && onBackToConsole && (
            <button
              type="button"
              onClick={onBackToConsole}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Console</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const totalRateableItems =
    surveyDef.activities.length + 2 + surveyDef.hotels.length;
  const completedRatingsCount =
    Object.keys(activityRatings).length +
    (guideRating !== undefined ? 1 : 0) +
    (driverRating !== undefined ? 1 : 0) +
    Object.keys(hotelRatings).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (completedRatingsCount === 0) {
      setSubmitError('Please select at least one rating from 1 to 5 before submitting.');
      return;
    }

    const formattedActivities: SurveyRatedItem[] = surveyDef.activities
      .filter((a) => activityRatings[a.itemId] !== undefined)
      .map((a) => ({
        itemId: a.itemId,
        label: a.title,
        dayNumber: a.dayNumber,
        rating: activityRatings[a.itemId],
      }));

    const formattedHotels: SurveyRatedItem[] = surveyDef.hotels
      .filter((h) => hotelRatings[h.itemId] !== undefined)
      .map((h) => ({
        itemId: h.itemId,
        label: h.hotelName,
        rating: hotelRatings[h.itemId],
      }));

    setIsSubmitting(true);
    try {
      await submitFeedbackSurveyResponse({
        tripId: trip.id,
        activityRatings: formattedActivities,
        guideRating,
        guideName: surveyDef.guideName || undefined,
        driverRating,
        driverName: surveyDef.driverName || undefined,
        hotelRatings: formattedHotels,
        overallComment: overallComment.trim() || undefined,
      });
      setIsSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setSubmitError(
        err?.message || 'Unable to submit your survey right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayTourName = trip.tourName?.trim() || trip.title;
  const displayLogo = trip.logoUrl?.trim() || companyLogo?.trim();

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white rounded-3xl border border-stone-200 shadow-lg p-8 sm:p-10 max-w-lg w-full text-center space-y-5">
          {displayLogo && (
            <img
              src={displayLogo}
              alt="Tour Logo"
              className="h-12 object-contain mx-auto"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9 text-emerald-600" />
          </div>
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B58932]">
              Feedback Received
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-serif-display text-[#14233C]">
              Thank You for Your Feedback
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your anonymous survey for <strong>{displayTourName}</strong> has been
              recorded. We truly appreciate your time and insights.
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-stone-200 text-xs text-slate-500 flex items-center justify-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#B58932] shrink-0" />
            <span>Submitted anonymously — no personal details were stored.</span>
          </div>
          {currentUser && onBackToConsole && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onBackToConsole}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Itinerary Builder</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-slate-900 pb-16">
      {/* Staff-only preview bar (never visible to unlogged-in guests) */}
      {currentUser && onBackToConsole && (
        <div className="bg-slate-950 text-white px-4 py-2.5 border-b border-slate-800">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-amber-300">
              Staff Preview — Guests see this page without this bar
            </span>
            <button
              type="button"
              onClick={onBackToConsole}
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Builder</span>
            </button>
          </div>
        </div>
      )}

      {/* Editorial Header */}
      <header className="bg-[#14233C] text-white relative overflow-hidden">
        {trip.heroImage?.trim() && (
          <img
            src={trip.heroImage.trim()}
            alt={displayTourName}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
        )}
        <div className="relative max-w-3xl mx-auto px-5 py-10 sm:py-12 text-center space-y-3">
          {displayLogo && (
            <img
              src={displayLogo}
              alt="Tour Logo"
              className="h-11 object-contain mx-auto mb-2"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[#E7C374] text-[10px] font-bold uppercase tracking-[0.18em]">
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Anonymous Tour Feedback Survey</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold font-serif-display tracking-tight">
            {displayTourName}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-200/90">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#D4A44C]" />
              {formatLongDayDate(trip.startDate)} &ndash; {formatLongDayDate(trip.endDate)}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200/90 max-w-xl mx-auto pt-1 leading-relaxed">
            Please rate each part of your experience from <strong>1 (Worst)</strong> to{' '}
            <strong>5 (Best)</strong>. Your responses are completely anonymous.
          </p>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 -mt-5 relative z-10">
        {/* Privacy & Scale Banner */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <div className="font-bold text-slate-900">100% Anonymous Feedback</div>
              <div className="text-[11px] text-slate-500">
                No name, email, or identifying information is collected.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-bold text-[#14233C] bg-[#FAF8F3] px-3 py-1.5 rounded-xl border border-stone-200 shrink-0">
            <Star className="w-3.5 h-3.5 text-[#B58932] fill-[#B58932]" />
            <span>1 = Worst &nbsp;&bull;&nbsp; 5 = Best</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* SECTION 1: INCLUDED ACTIVITIES */}
          {surveyDef.activities.length > 0 && (
            <section className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 sm:p-7 space-y-5">
              <div className="border-b border-stone-100 pb-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#B58932]">
                  Section 1
                </div>
                <h2 className="text-xl font-extrabold font-serif-display text-[#14233C] mt-0.5">
                  Included Activities
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Rate each tour activity below from 1 (Worst) to 5 (Best).
                </p>
              </div>

              <div className="space-y-5">
                {surveyDef.activities.map((act, index) => (
                  <div
                    key={act.itemId}
                    className={`space-y-2.5 ${
                      index > 0 ? 'pt-5 border-t border-stone-100' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#B58932] mr-2">
                          Day {act.dayNumber}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatLongDayDate(act.date)}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-[#14233C] mt-0.5">
                          {act.title}
                        </h3>
                      </div>
                      {activityRatings[act.itemId] !== undefined && (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Rated {activityRatings[act.itemId]}/5
                        </span>
                      )}
                    </div>
                    <RatingPicker
                      value={activityRatings[act.itemId]}
                      onChange={(val) =>
                        setActivityRatings((prev) => ({ ...prev, [act.itemId]: val }))
                      }
                      ariaLabel={`Rate activity ${act.title}`}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* SECTION 2: YOUR GUIDE (strictly placed below all activities) */}
          <section className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <Compass className="w-5 h-5 text-[#B58932]" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold font-serif-display text-[#14233C]">
                    Your Guide
                  </h2>
                  {surveyDef.guideName && (
                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                      {surveyDef.guideName}
                    </p>
                  )}
                </div>
              </div>
              {guideRating !== undefined && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full shrink-0">
                  Rated {guideRating}/5
                </span>
              )}
            </div>
            <RatingPicker
              value={guideRating}
              onChange={setGuideRating}
              ariaLabel="Rate your guide"
            />
          </section>

          {/* SECTION 3: YOUR DRIVER (strictly placed below Your Guide) */}
          <section className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                  <Car className="w-5 h-5 text-[#14233C]" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold font-serif-display text-[#14233C]">
                    Your Driver
                  </h2>
                  {surveyDef.driverName && (
                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                      {surveyDef.driverName}
                    </p>
                  )}
                </div>
              </div>
              {driverRating !== undefined && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full shrink-0">
                  Rated {driverRating}/5
                </span>
              )}
            </div>
            <RatingPicker
              value={driverRating}
              onChange={setDriverRating}
              ariaLabel="Rate your driver"
            />
          </section>

          {/* SECTION 4: EACH HOTEL IN WHICH THE GROUP STAYED */}
          {surveyDef.hotels.length > 0 && (
            <section className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 sm:p-7 space-y-5">
              <div className="border-b border-stone-100 pb-3 flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <Building className="w-5 h-5 text-[#B58932]" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold font-serif-display text-[#14233C]">
                    Hotels You Stayed At
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rate each hotel from your tour from 1 (Worst) to 5 (Best).
                  </p>
                </div>
              </div>

              <div className="space-y-5">
                {surveyDef.hotels.map((hotel, index) => (
                  <div
                    key={hotel.itemId}
                    className={`space-y-2.5 ${
                      index > 0 ? 'pt-5 border-t border-stone-100' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#14233C]">
                          {hotel.hotelName}
                        </h3>
                        {hotel.nightsLabel && (
                          <span className="text-[11px] font-semibold text-slate-400">
                            {hotel.nightsLabel}
                          </span>
                        )}
                      </div>
                      {hotelRatings[hotel.itemId] !== undefined && (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Rated {hotelRatings[hotel.itemId]}/5
                        </span>
                      )}
                    </div>
                    <RatingPicker
                      value={hotelRatings[hotel.itemId]}
                      onChange={(val) =>
                        setHotelRatings((prev) => ({ ...prev, [hotel.itemId]: val }))
                      }
                      ariaLabel={`Rate hotel ${hotel.hotelName}`}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* OPTIONAL ADDITIONAL COMMENTS */}
          <section className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 sm:p-7 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#B58932]" />
              <label
                htmlFor="survey-overall-comment"
                className="text-sm font-bold text-[#14233C]"
              >
                Additional Comments (Optional)
              </label>
            </div>
            <textarea
              id="survey-overall-comment"
              rows={3}
              maxLength={2000}
              placeholder="Share any highlights or suggestions for future tours..."
              value={overallComment}
              onChange={(e) => setOverallComment(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-2xl focus:border-[#B58932] focus:ring-2 focus:ring-[#B58932]/20 outline-none leading-relaxed"
            />
            <div className="text-right text-[10px] text-slate-400">
              {overallComment.length} / 2000
            </div>
          </section>

          {submitError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* SUBMIT BAR */}
          <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              <span className="font-bold text-[#14233C]">
                {completedRatingsCount} of {totalRateableItems}
              </span>{' '}
              items rated &bull; Submitted anonymously
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-7 py-3 rounded-2xl bg-[#14233C] hover:bg-slate-900 disabled:bg-slate-300 text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 text-[#E7C374]" />
                  <span>Submit Anonymous Feedback</span>
                </>
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};
