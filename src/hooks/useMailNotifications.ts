import { useEffect, useState } from 'react';
import { getGmailConnectionStatus, listGmailThreads } from '../firebase/gmailService';
import { extractDisplayName } from '../utils/emailSanitizer';

export interface MailPreviewSummary {
  threadId: string;
  from: string;
  fromName: string;
  subject: string;
  snippet: string;
  internalDate: number;
}

export interface MailNotificationState {
  connected: boolean;
  unreadCount: number;
  hasNewEmail: boolean;
  latestUnread: MailPreviewSummary | null;
  lastCheckedAt: number | null;
}

const POLL_INTERVAL_MS = 60_000;

let state: MailNotificationState = {
  connected: false,
  unreadCount: 0,
  hasNewEmail: false,
  latestUnread: null,
  lastCheckedAt: null,
};

const listeners = new Set<(next: MailNotificationState) => void>();
let pollTimer: number | null = null;
let focusListenerAttached = false;
let currentAuthKey = '';
let isPollingNow = false;
let hasCompletedInitialPoll = false;
let lastKnownLatestUnreadKey = '';
let lastKnownUnreadCount = 0;
let stopPollingDueToDisconnected = false;

function emit() {
  const snapshot = { ...state };
  listeners.forEach((fn) => fn(snapshot));
}

function setStoreState(partial: Partial<MailNotificationState>) {
  state = { ...state, ...partial };
  emit();
}

export function clearNewEmailIndicator(): void {
  if (state.hasNewEmail) {
    setStoreState({ hasNewEmail: false });
  }
}

export function publishMailUnreadState(update: {
  connected?: boolean;
  unreadCount?: number;
  latestUnread?: MailPreviewSummary | null;
  clearNewFlag?: boolean;
}): void {
  const nextConnected = update.connected !== undefined ? update.connected : state.connected;
  const nextUnread =
    update.unreadCount !== undefined ? Math.max(0, update.unreadCount) : state.unreadCount;

  if (nextConnected) {
    stopPollingDueToDisconnected = false;
  }

  lastKnownUnreadCount = nextUnread;
  if (update.latestUnread) {
    lastKnownLatestUnreadKey = `${update.latestUnread.threadId}:${update.latestUnread.internalDate}`;
  }

  setStoreState({
    connected: nextConnected,
    unreadCount: nextUnread,
    ...(update.latestUnread !== undefined ? { latestUnread: update.latestUnread } : {}),
    ...(update.clearNewFlag ? { hasNewEmail: false } : {}),
    lastCheckedAt: Date.now(),
  });
}

export async function refreshMailNotificationsNow(forceCheckConnection = false): Promise<void> {
  if (!currentAuthKey || isPollingNow) return;
  if (stopPollingDueToDisconnected && !forceCheckConnection) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

  isPollingNow = true;
  try {
    // On first check or forced check, verify status cheaply before querying Gmail API
    if (!hasCompletedInitialPoll || forceCheckConnection) {
      const status = await getGmailConnectionStatus();
      if (!status.ok || !status.connected) {
        stopPollingDueToDisconnected = true;
        hasCompletedInitialPoll = true;
        setStoreState({
          connected: false,
          unreadCount: 0,
          hasNewEmail: false,
          latestUnread: null,
          lastCheckedAt: Date.now(),
        });
        return;
      }
      stopPollingDueToDisconnected = false;
    }

    const res = await listGmailThreads({
      folder: 'INBOX',
      query: 'is:unread',
      maxResults: 1,
    });

    if (!res.ok) {
      if (res.code === 'NOT_CONNECTED' || res.code === 'REAUTH_REQUIRED') {
        stopPollingDueToDisconnected = true;
        setStoreState({
          connected: false,
          unreadCount: 0,
          hasNewEmail: false,
          latestUnread: null,
          lastCheckedAt: Date.now(),
        });
      }
      return;
    }

    const unreadCount = res.counts?.inboxUnread ?? 0;
    const newest = res.threads[0] || null;
    const latestUnread: MailPreviewSummary | null = newest
      ? {
          threadId: newest.threadId,
          from: newest.from,
          fromName: extractDisplayName(newest.from) || newest.from || 'New Email',
          subject: newest.subject || '(No subject)',
          snippet: newest.snippet || '',
          internalDate: newest.internalDate,
        }
      : null;

    const latestKey = latestUnread ? `${latestUnread.threadId}:${latestUnread.internalDate}` : '';
    let hasNewEmail = state.hasNewEmail;

    if (hasCompletedInitialPoll) {
      const countIncreased = unreadCount > lastKnownUnreadCount;
      const newerUnreadArrived =
        Boolean(latestKey) && latestKey !== lastKnownLatestUnreadKey && unreadCount > 0;
      if (countIncreased || newerUnreadArrived) {
        hasNewEmail = true;
      }
    }

    if (unreadCount === 0) {
      hasNewEmail = false;
    }

    hasCompletedInitialPoll = true;
    lastKnownUnreadCount = unreadCount;
    if (latestKey) {
      lastKnownLatestUnreadKey = latestKey;
    }

    setStoreState({
      connected: true,
      unreadCount,
      hasNewEmail,
      latestUnread,
      lastCheckedAt: Date.now(),
    });
  } finally {
    isPollingNow = false;
  }
}

function handleWindowFocus() {
  if (currentAuthKey) {
    void refreshMailNotificationsNow(false);
  }
}

function ensurePollingStarted(authKey: string) {
  if (authKey !== currentAuthKey) {
    currentAuthKey = authKey;
    hasCompletedInitialPoll = false;
    lastKnownLatestUnreadKey = '';
    lastKnownUnreadCount = 0;
    stopPollingDueToDisconnected = false;

    if (!authKey) {
      setStoreState({
        connected: false,
        unreadCount: 0,
        hasNewEmail: false,
        latestUnread: null,
        lastCheckedAt: null,
      });
    } else {
      void refreshMailNotificationsNow(true);
    }
  }

  if (authKey && pollTimer === null && typeof window !== 'undefined') {
    pollTimer = window.setInterval(() => {
      void refreshMailNotificationsNow(false);
    }, POLL_INTERVAL_MS);
  }

  if (authKey && !focusListenerAttached && typeof window !== 'undefined') {
    focusListenerAttached = true;
    window.addEventListener('focus', handleWindowFocus);
  }
}

function stopPollingIfUnused() {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (focusListenerAttached) {
      window.removeEventListener('focus', handleWindowFocus);
      focusListenerAttached = false;
    }
  }
}

export function useMailNotifications(userEmail?: string | null): MailNotificationState {
  const [snapshot, setSnapshot] = useState<MailNotificationState>(state);
  const authKey = (userEmail || '').trim().toLowerCase();

  useEffect(() => {
    listeners.add(setSnapshot);
    ensurePollingStarted(authKey);
    setSnapshot({ ...state });

    return () => {
      listeners.delete(setSnapshot);
      stopPollingIfUnused();
    };
  }, [authKey]);

  return snapshot;
}
