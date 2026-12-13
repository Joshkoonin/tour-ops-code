import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import { COLLECTIONS, sanitizeForFirestore } from './workspaceService';
import { ItineraryFeedbackSurveyResponse, SurveyRatedItem } from '../types';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_ACTIVITY_RATINGS = 100;
const MAX_HOTEL_RATINGS = 50;
const MAX_COMMENT_LENGTH = 2000;

function sanitizeRatingValue(val: number): number {
  const rounded = Math.round(val);
  if (!Number.isFinite(rounded) || rounded < 1 || rounded > 5) {
    throw new Error('Ratings must be whole numbers between 1 and 5.');
  }
  return rounded;
}

function sanitizeRatedItems(
  items: SurveyRatedItem[],
  maxItems: number
): SurveyRatedItem[] {
  return items.slice(0, maxItems).map((item) => {
    const cleanId = String(item.itemId || '')
      .trim()
      .slice(0, 160);
    const cleanLabel = String(item.label || '')
      .trim()
      .slice(0, 300);
    if (!cleanId || !cleanLabel) {
      throw new Error('Invalid survey rating item.');
    }
    const clean: SurveyRatedItem = {
      itemId: cleanId,
      label: cleanLabel,
      rating: sanitizeRatingValue(item.rating),
    };
    if (
      typeof item.dayNumber === 'number' &&
      Number.isInteger(item.dayNumber) &&
      item.dayNumber >= 1 &&
      item.dayNumber <= 365
    ) {
      clean.dayNumber = item.dayNumber;
    }
    return clean;
  });
}

/**
 * Public (anonymous) submission of a tour feedback survey response.
 * Stores strictly non-identifying ratings and optional comment.
 */
export async function submitFeedbackSurveyResponse(params: {
  tripId: string;
  activityRatings: SurveyRatedItem[];
  guideRating?: number;
  guideName?: string;
  driverRating?: number;
  driverName?: string;
  hotelRatings: SurveyRatedItem[];
  overallComment?: string;
}): Promise<ItineraryFeedbackSurveyResponse> {
  const cleanTripId = (params.tripId || '').trim();
  if (!cleanTripId || cleanTripId.length > 128 || !SAFE_ID_REGEX.test(cleanTripId)) {
    throw new Error('Invalid tour itinerary reference.');
  }

  const activityRatings = sanitizeRatedItems(
    params.activityRatings || [],
    MAX_ACTIVITY_RATINGS
  );
  const hotelRatings = sanitizeRatedItems(
    params.hotelRatings || [],
    MAX_HOTEL_RATINGS
  );

  const guideRating =
    params.guideRating !== undefined
      ? sanitizeRatingValue(params.guideRating)
      : undefined;
  const driverRating =
    params.driverRating !== undefined
      ? sanitizeRatingValue(params.driverRating)
      : undefined;

  if (
    activityRatings.length === 0 &&
    hotelRatings.length === 0 &&
    guideRating === undefined &&
    driverRating === undefined
  ) {
    throw new Error('Please provide at least one rating before submitting.');
  }

  const randPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);

  const id = `srv-${Date.now()}-${randPart}`;
  const submittedAt = new Date().toISOString();

  const trimmedComment = (params.overallComment || '').trim().slice(0, MAX_COMMENT_LENGTH);
  const trimmedGuideName = (params.guideName || '').trim().slice(0, 200);
  const trimmedDriverName = (params.driverName || '').trim().slice(0, 200);

  const payload: ItineraryFeedbackSurveyResponse = sanitizeForFirestore({
    id,
    tripId: cleanTripId,
    submittedAt,
    activityRatings,
    guideRating,
    guideName: guideRating !== undefined && trimmedGuideName ? trimmedGuideName : undefined,
    driverRating,
    driverName: driverRating !== undefined && trimmedDriverName ? trimmedDriverName : undefined,
    hotelRatings,
    overallComment: trimmedComment || undefined,
  });

  const path = `${COLLECTIONS.ITINERARY_FEEDBACK_SURVEYS}/${id}`;
  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_FEEDBACK_SURVEYS, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return payload;
}

/**
 * Operator-only real-time listener for all anonymous feedback survey responses for a given itinerary.
 */
export function subscribeFeedbackSurveyResponses(
  tripId: string,
  onData: (responses: ItineraryFeedbackSurveyResponse[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanTripId = (tripId || '').trim();
  if (!cleanTripId) {
    onData([]);
    return () => {};
  }

  const colPath = COLLECTIONS.ITINERARY_FEEDBACK_SURVEYS;
  const q = query(
    collection(db, colPath),
    where('tripId', '==', cleanTripId),
    limit(250)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ItineraryFeedbackSurveyResponse[] = [];
      snapshot.forEach((docSnap) => {
        rows.push({
          id: docSnap.id,
          ...(docSnap.data() as Omit<ItineraryFeedbackSurveyResponse, 'id'>),
        });
      });
      rows.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      onData(rows);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        try {
          handleFirestoreError(error, OperationType.LIST, colPath);
        } catch {
          // Swallow inside snapshot callback after structured logging
        }
      }
    }
  );
}

/**
 * Operator-only: removes a survey response (e.g., deleting a test submission).
 */
export async function deleteFeedbackSurveyResponse(
  responseId: string
): Promise<void> {
  const cleanId = (responseId || '').trim();
  if (!cleanId) return;
  const path = `${COLLECTIONS.ITINERARY_FEEDBACK_SURVEYS}/${cleanId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.ITINERARY_FEEDBACK_SURVEYS, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
