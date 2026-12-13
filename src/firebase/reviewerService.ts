import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import { COLLECTIONS, sanitizeForFirestore } from './workspaceService';
import {
  ItineraryReviewComment,
  ItineraryReviewerConfig,
  ItineraryReviewerVerifier,
} from '../types';

export interface ActiveReviewerSession {
  tripId: string;
  email: string;
  commentKey: string;
  sessionToken: string;
}

const MAX_COMMENT_LENGTH = 3000;

export function normalizeReviewerEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidReviewerEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length >= 3 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Staff-only: creates or rotates reviewer credentials for an itinerary.
 * Plaintext password is sent only to the server's scrypt endpoint and NEVER stored in Firestore.
 */
export async function setupItineraryReviewer(params: {
  tripId: string;
  email: string;
  password: string;
  existingConfig?: ItineraryReviewerConfig | null;
  updatedBy?: string;
}): Promise<{
  hasReviewer: true;
  reviewerSalt: string;
  config: ItineraryReviewerConfig;
}> {
  const { tripId, email, password, existingConfig, updatedBy } = params;

  const response = await fetch('/api/reviewer/create-credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tripId,
      email: normalizeReviewerEmail(email),
      password,
      existingCommentKey: existingConfig?.commentKey,
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.success) {
    throw new Error(result?.error || 'Failed to configure reviewer credentials.');
  }

  const now = new Date().toISOString();
  const { reviewerEmail, reviewerSalt, verifierId, commentKey } = result as {
    reviewerEmail: string;
    reviewerSalt: string;
    verifierId: string;
    commentKey: string;
  };

  // If rotating credentials, revoke the previous verifier immediately
  if (existingConfig?.verifierId && existingConfig.verifierId !== verifierId) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_VERIFIERS, existingConfig.verifierId));
    } catch (err) {
      console.warn('[Reviewer] Could not delete previous verifier doc:', err);
    }
  }

  const verifierDoc: ItineraryReviewerVerifier = {
    id: verifierId,
    tripId,
    reviewerEmail,
    commentKey,
    createdAt: now,
    updatedAt: now,
  };

  const configDoc: ItineraryReviewerConfig = sanitizeForFirestore({
    id: tripId,
    tripId,
    reviewerEmail,
    reviewerSalt,
    verifierId,
    commentKey,
    updatedAt: now,
    updatedBy: updatedBy ? updatedBy.slice(0, 200) : undefined,
  });

  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_VERIFIERS, verifierId), verifierDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.ITINERARY_REVIEWER_VERIFIERS}/${verifierId}`);
  }

  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_CONFIGS, tripId), configDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.ITINERARY_REVIEWER_CONFIGS}/${tripId}`);
  }

  return {
    hasReviewer: true,
    reviewerSalt,
    config: configDoc,
  };
}

/**
 * Staff-only: removes reviewer access from an itinerary and revokes the scrypt verifier doc.
 */
export async function removeItineraryReviewer(params: {
  tripId: string;
  existingConfig?: ItineraryReviewerConfig | null;
}): Promise<void> {
  const { tripId, existingConfig } = params;

  const config = existingConfig || (await getItineraryReviewerConfig(tripId));
  if (config?.verifierId) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_VERIFIERS, config.verifierId));
    } catch (error) {
      console.warn('[Reviewer] Failed to remove verifier doc:', error);
    }
  }

  try {
    await deleteDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_CONFIGS, tripId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.ITINERARY_REVIEWER_CONFIGS}/${tripId}`);
  }
}

/**
 * Staff-only: fetches the reviewer configuration metadata for a trip.
 */
export async function getItineraryReviewerConfig(
  tripId: string
): Promise<ItineraryReviewerConfig | null> {
  if (!tripId) return null;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_CONFIGS, tripId));
    if (!snap.exists()) return null;
    return snap.data() as ItineraryReviewerConfig;
  } catch (error) {
    console.warn('[Reviewer] Could not load reviewer config:', error);
    return null;
  }
}

/**
 * Reviewer login on live link: derives scrypt verifier on the server, then verifies
 * single-doc existence in itinerary_reviewer_verifiers/{verifierId}.
 */
export async function loginAsItineraryReviewer(params: {
  tripId: string;
  email: string;
  password: string;
  reviewerSalt?: string;
}): Promise<{ success: true; session: ActiveReviewerSession } | { success: false; error: string }> {
  const { tripId, email, password, reviewerSalt } = params;

  if (!reviewerSalt) {
    return {
      success: false,
      error: 'No reviewer has been assigned to this itinerary yet.',
    };
  }

  const normalizedEmail = normalizeReviewerEmail(email);
  if (!isValidReviewerEmail(normalizedEmail)) {
    return {
      success: false,
      error: 'Please enter a valid email address.',
    };
  }

  if (!password) {
    return {
      success: false,
      error: 'Please enter your reviewer password.',
    };
  }

  let deriveResult: any;
  try {
    const response = await fetch('/api/reviewer/derive-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId,
        email: normalizedEmail,
        password,
        reviewerSalt,
      }),
    });
    deriveResult = await response.json().catch(() => ({}));
    if (!response.ok || !deriveResult?.success) {
      return {
        success: false,
        error: deriveResult?.error || 'Invalid reviewer email or password.',
      };
    }
  } catch {
    return {
      success: false,
      error: 'Unable to reach verification server. Please try again.',
    };
  }

  const { verifierId, sessionToken } = deriveResult as {
    verifierId: string;
    sessionToken: string;
  };

  try {
    const snap = await getDoc(doc(db, COLLECTIONS.ITINERARY_REVIEWER_VERIFIERS, verifierId));
    if (!snap.exists()) {
      return {
        success: false,
        error: 'Invalid reviewer email or password for this itinerary.',
      };
    }

    const data = snap.data() as ItineraryReviewerVerifier;
    if (
      data.tripId !== tripId ||
      data.reviewerEmail.toLowerCase() !== normalizedEmail ||
      !data.commentKey
    ) {
      return {
        success: false,
        error: 'Invalid reviewer email or password for this itinerary.',
      };
    }

    return {
      success: true,
      session: {
        tripId,
        email: data.reviewerEmail,
        commentKey: data.commentKey,
        sessionToken,
      },
    };
  } catch (err) {
    console.warn('[Reviewer] Verifier lookup error:', err);
    return {
      success: false,
      error: 'Invalid reviewer email or password for this itinerary.',
    };
  }
}

function sortCommentsChronologically(comments: ItineraryReviewComment[]): ItineraryReviewComment[] {
  return [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Subscribe to private comments for an authenticated reviewer (scoped by tripId + commentKey).
 */
export function subscribeReviewCommentsForReviewer(
  tripId: string,
  commentKey: string,
  onData: (comments: ItineraryReviewComment[]) => void,
  onError?: (err: any) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.ITINERARY_REVIEW_COMMENTS),
    where('tripId', '==', tripId),
    where('commentKey', '==', commentKey)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ItineraryReviewComment[] = [];
      snap.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...(docSnap.data() as any) } as ItineraryReviewComment);
      });
      onData(sortCommentsChronologically(items));
    },
    (error) => {
      console.warn('[Reviewer Comments Subscription Warn]:', error.message);
      if (onError) onError(error);
    }
  );
}

/**
 * Subscribe to all private review comments for a trip (used ONLY by logged-in staff).
 */
export function subscribeReviewCommentsForStaff(
  tripId: string,
  onData: (comments: ItineraryReviewComment[]) => void,
  onError?: (err: any) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.ITINERARY_REVIEW_COMMENTS),
    where('tripId', '==', tripId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ItineraryReviewComment[] = [];
      snap.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...(docSnap.data() as any) } as ItineraryReviewComment);
      });
      onData(sortCommentsChronologically(items));
    },
    (error) => {
      console.warn('[Staff Review Comments Subscription Warn]:', error.message);
      if (onError) onError(error);
    }
  );
}

/**
 * Create a new private review comment (general or on a specific activity).
 */
export async function addItineraryReviewComment(params: {
  tripId: string;
  scope: 'general' | 'activity';
  dayId?: string;
  dayNumber?: number;
  activityId?: string;
  activityTitle?: string;
  authorType: 'reviewer' | 'staff';
  authorEmail: string;
  authorName: string;
  content: string;
  commentKey: string;
}): Promise<ItineraryReviewComment> {
  const trimmed = params.content.trim().slice(0, MAX_COMMENT_LENGTH);
  if (!trimmed) {
    throw new Error('Comment cannot be empty.');
  }

  const now = new Date().toISOString();
  const id = `rcom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const record: ItineraryReviewComment = sanitizeForFirestore({
    id,
    tripId: params.tripId,
    scope: params.scope,
    dayId: params.dayId ? params.dayId.slice(0, 128) : undefined,
    dayNumber: typeof params.dayNumber === 'number' ? params.dayNumber : undefined,
    activityId: params.activityId ? params.activityId.slice(0, 128) : undefined,
    activityTitle: params.activityTitle ? params.activityTitle.slice(0, 300) : undefined,
    authorType: params.authorType,
    authorEmail: normalizeReviewerEmail(params.authorEmail).slice(0, 254),
    authorName: params.authorName.trim().slice(0, 200) || params.authorEmail.slice(0, 200),
    content: trimmed,
    resolved: false,
    commentKey: params.commentKey,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_REVIEW_COMMENTS, id), record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.ITINERARY_REVIEW_COMMENTS}/${id}`);
  }
}

export async function toggleResolveReviewComment(
  commentId: string,
  resolved: boolean
): Promise<void> {
  const path = `${COLLECTIONS.ITINERARY_REVIEW_COMMENTS}/${commentId}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.ITINERARY_REVIEW_COMMENTS, commentId), {
      resolved,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteItineraryReviewComment(commentId: string): Promise<void> {
  const path = `${COLLECTIONS.ITINERARY_REVIEW_COMMENTS}/${commentId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.ITINERARY_REVIEW_COMMENTS, commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
