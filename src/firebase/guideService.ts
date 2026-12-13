import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import { COLLECTIONS, sanitizeForFirestore } from './workspaceService';
import {
  ItineraryGuideConfig,
  ItineraryGuideVerifier,
  ItineraryPassport,
  ItineraryRoomingList,
} from '../types';

export interface ActiveGuideSession {
  tripId: string;
  guideName: string;
  guideEmail: string;
  accessKey: string;
  sessionToken: string;
}

export function normalizeGuideEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidGuideEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length >= 3 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function generateStrongGuidePassword(): string {
  const words = ['Jerusalem', 'Galilee', 'Negev', 'Carmel', 'Masada', 'Eilat', 'TelAviv', 'Tiberias'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(100 + Math.random() * 900);
  const symbols = ['!', '#', '$', '@'];
  const sym = symbols[Math.floor(Math.random() * symbols.length)];
  return `${word}${num}${sym}`;
}

export function buildGuideLiveLink(tripId: string): string {
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  return `${origin}${pathname}?view=guide&trip=${encodeURIComponent(tripId)}`;
}

/**
 * Staff-only: creates or rotates guide portal credentials for a specific tour itinerary.
 * Plaintext password is sent only to the server's scrypt endpoint and NEVER stored in Firestore.
 */
export async function setupItineraryGuideAccess(params: {
  tripId: string;
  guideName: string;
  email: string;
  password: string;
  existingConfig?: ItineraryGuideConfig | null;
  updatedBy?: string;
}): Promise<{
  hasGuideAccess: true;
  guideSalt: string;
  config: ItineraryGuideConfig;
}> {
  const { tripId, guideName, email, password, existingConfig, updatedBy } = params;

  const response = await fetch('/api/guide/create-credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tripId,
      guideName: guideName.trim(),
      email: normalizeGuideEmail(email),
      password,
      existingAccessKey: existingConfig?.accessKey,
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result?.success) {
    throw new Error(result?.error || 'Failed to configure guide credentials.');
  }

  const now = new Date().toISOString();
  const {
    guideName: cleanGuideName,
    guideEmail,
    guideSalt,
    verifierId,
    accessKey,
  } = result as {
    guideName: string;
    guideEmail: string;
    guideSalt: string;
    verifierId: string;
    accessKey: string;
  };

  // If rotating credentials, immediately revoke previous verifier document
  if (existingConfig?.verifierId && existingConfig.verifierId !== verifierId) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_VERIFIERS, existingConfig.verifierId));
    } catch (err) {
      console.warn('[Guide] Could not delete previous verifier doc:', err);
    }
  }

  const verifierDoc: ItineraryGuideVerifier = {
    id: verifierId,
    tripId,
    guideName: cleanGuideName,
    guideEmail,
    accessKey,
    createdAt: now,
    updatedAt: now,
  };

  const configDoc: ItineraryGuideConfig = sanitizeForFirestore({
    id: tripId,
    tripId,
    guideName: cleanGuideName,
    guideEmail,
    guideSalt,
    verifierId,
    accessKey,
    updatedAt: now,
    updatedBy: updatedBy ? updatedBy.slice(0, 200) : undefined,
  });

  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_VERIFIERS, verifierId), verifierDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.ITINERARY_GUIDE_VERIFIERS}/${verifierId}`);
  }

  try {
    await setDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_CONFIGS, tripId), configDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.ITINERARY_GUIDE_CONFIGS}/${tripId}`);
  }

  return {
    hasGuideAccess: true,
    guideSalt,
    config: configDoc,
  };
}

/**
 * Staff-only: revokes guide portal credentials for a tour itinerary.
 */
export async function removeItineraryGuideAccess(params: {
  tripId: string;
  existingConfig?: ItineraryGuideConfig | null;
}): Promise<void> {
  const { tripId, existingConfig } = params;
  const config = existingConfig || (await getItineraryGuideConfig(tripId));

  if (config?.verifierId) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_VERIFIERS, config.verifierId));
    } catch (error) {
      console.warn('[Guide] Failed to remove guide verifier doc:', error);
    }
  }

  try {
    await deleteDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_CONFIGS, tripId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.ITINERARY_GUIDE_CONFIGS}/${tripId}`);
  }
}

/**
 * Staff-only: fetches the guide configuration metadata for a tour.
 */
export async function getItineraryGuideConfig(
  tripId: string
): Promise<ItineraryGuideConfig | null> {
  if (!tripId) return null;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_CONFIGS, tripId));
    if (!snap.exists()) return null;
    return snap.data() as ItineraryGuideConfig;
  } catch (error) {
    console.warn('[Guide] Could not load guide config:', error);
    return null;
  }
}

/**
 * Guide login on live link: derives scrypt verifier on the server, then verifies
 * single-doc existence in itinerary_guide_verifiers/{verifierId} bound strictly to this tripId.
 */
export async function loginAsItineraryGuide(params: {
  tripId: string;
  email: string;
  password: string;
  guideSalt?: string;
}): Promise<{ success: true; session: ActiveGuideSession } | { success: false; error: string }> {
  const { tripId, email, password, guideSalt } = params;

  if (!guideSalt) {
    return {
      success: false,
      error: 'Guide credentials have not been issued for this tour yet.',
    };
  }

  const normalizedEmail = normalizeGuideEmail(email);
  if (!isValidGuideEmail(normalizedEmail)) {
    return {
      success: false,
      error: 'Please enter a valid email address.',
    };
  }

  if (!password) {
    return {
      success: false,
      error: 'Please enter your guide password.',
    };
  }

  let deriveResult: any;
  try {
    const response = await fetch('/api/guide/derive-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tripId,
        email: normalizedEmail,
        password,
        guideSalt,
      }),
    });
    deriveResult = await response.json().catch(() => ({}));
    if (!response.ok || !deriveResult?.success) {
      return {
        success: false,
        error: deriveResult?.error || 'Invalid guide email or password.',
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
    const snap = await getDoc(doc(db, COLLECTIONS.ITINERARY_GUIDE_VERIFIERS, verifierId));
    if (!snap.exists()) {
      return {
        success: false,
        error: 'Invalid guide email or password for this tour.',
      };
    }

    const data = snap.data() as ItineraryGuideVerifier;
    if (
      data.tripId !== tripId ||
      data.guideEmail.toLowerCase() !== normalizedEmail ||
      !data.accessKey
    ) {
      return {
        success: false,
        error: 'Invalid guide email or password for this tour.',
      };
    }

    return {
      success: true,
      session: {
        tripId,
        guideName: data.guideName,
        guideEmail: data.guideEmail,
        accessKey: data.accessKey,
        sessionToken,
      },
    };
  } catch (err) {
    console.warn('[Guide] Verifier lookup error:', err);
    return {
      success: false,
      error: 'Invalid guide email or password for this tour.',
    };
  }
}

/**
 * Subscribe strictly to participants for a single tripId (for authenticated guide portal).
 */
export function subscribeTripParticipantsForGuide(
  tripId: string,
  onData: (participants: ItineraryPassport[]) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.ITINERARY_PASSPORTS),
    where('tripId', '==', tripId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ItineraryPassport[] = [];
      snap.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...(docSnap.data() as any) } as ItineraryPassport);
      });
      items.sort((a, b) => a.participantName.localeCompare(b.participantName));
      onData(items);
    },
    (err) => {
      console.warn('[Guide] Participants subscription warn:', err.message);
    }
  );
}

/**
 * Subscribe strictly to hotel rooming lists for a single tripId (for authenticated guide portal).
 */
export function subscribeTripRoomingListsForGuide(
  tripId: string,
  onData: (lists: ItineraryRoomingList[]) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.ITINERARY_ROOMING_LISTS),
    where('tripId', '==', tripId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ItineraryRoomingList[] = [];
      snap.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...(docSnap.data() as any) } as ItineraryRoomingList);
      });
      items.sort((a, b) => (a.checkIn || a.createdAt).localeCompare(b.checkIn || b.createdAt));
      onData(items);
    },
    (err) => {
      console.warn('[Guide] Rooming lists subscription warn:', err.message);
    }
  );
}
