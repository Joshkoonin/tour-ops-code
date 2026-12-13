import { httpsCallable } from 'firebase/functions';
import { functions } from './config';

export type GmailFolder = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'STARRED' | 'ALL';

export interface GmailSignatureSettings {
  enabled: boolean;
  text: string;
  html: string;
  updatedAt: string | null;
}

export interface GmailConnectionStatus {
  ok: boolean;
  configured?: boolean;
  employeeEmail?: string;
  connected: boolean;
  reauthRequired?: boolean;
  gmailEmail?: string | null;
  displayName?: string;
  connectedAt?: string | null;
  lastSyncedAt?: string | null;
  signature: GmailSignatureSettings;
  error?: string;
  guidance?: string;
}

export interface GmailThreadSummary {
  id: string;
  threadId: string;
  messageId: string;
  draftId?: string;
  subject: string;
  from: string;
  to: string;
  participants?: string[];
  snippet: string;
  date: string;
  internalDate: number;
  messageCount: number;
  isUnread: boolean;
  isDraft: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
  labelIds: string[];
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  messageId: string;
  filename: string;
  mimeType: string;
  size: number;
  isInline: boolean;
  contentId?: string;
}

export interface GmailMessageDetail {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  internalDate: number;
  date: string;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  messageIdHeader: string;
  referencesHeader: string;
  inReplyToHeader: string;
  isUnread: boolean;
  isDraft: boolean;
  draftId?: string;
  bodyHtml: string;
  bodyText: string;
  attachments: GmailAttachmentMeta[];
  inlineImages: Record<string, string>;
}

export interface GmailThreadDetail {
  id: string;
  subject: string;
  labelIds: string[];
  isUnread: boolean;
  isInInbox: boolean;
  isStarred: boolean;
  messages: GmailMessageDetail[];
}

export interface GmailOutgoingAttachment {
  filename: string;
  mimeType: string;
  size?: number;
  contentBase64?: string;
  sourceMessageId?: string;
  sourceAttachmentId?: string;
}

export interface GmailListThreadsResult {
  ok: boolean;
  folder?: GmailFolder;
  threads: GmailThreadSummary[];
  nextPageToken: string | null;
  counts?: {
    inboxUnread: number;
    draftsTotal: number;
  };
  code?: string;
  error?: string;
}

export interface GmailSendMessageInput {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  bodyHtml?: string;
  bodyText?: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  draftId?: string;
  clientRequestId: string;
  attachments?: GmailOutgoingAttachment[];
}

export interface GmailSaveDraftInput {
  draftId?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  bodyHtml?: string;
  bodyText?: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  attachments?: GmailOutgoingAttachment[];
}

const TRUSTED_OAUTH_CALLBACK_ORIGINS = new Set([
  'https://tour-flowpro-ipcs.web.app',
  'https://tour-flowpro-ipcs.firebaseapp.com',
]);

function mapGmailCallableError(err: any, fallback: string): { error: string; guidance?: string } {
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = typeof err?.message === 'string' ? err.message.trim() : '';

  if (code === 'functions/unauthenticated') {
    return {
      error: 'Google Workspace sign-in is required to access your Gmail mailbox.',
      guidance: 'Sign in with your @pizazzisrael.com Google account rather than a local password.',
    };
  }
  if (code === 'functions/permission-denied') {
    return {
      error: 'Access denied: only approved IPCS employees can access Gmail inside Tour Ops.',
    };
  }
  if (code === 'functions/not-found') {
    return {
      error: 'Gmail Cloud Functions are not deployed yet on tour-flowpro-ipcs.',
      guidance: 'Run "npm run deploy:gmail" to deploy gmailAction and gmailOAuthCallback.',
    };
  }
  if (code === 'functions/unavailable' || code === 'functions/internal') {
    return {
      error: `${fallback}${code ? ` (${code})` : ''}`,
      guidance:
        'Verify GMAIL_OAUTH_CLIENT_ID, GMAIL_OAUTH_CLIENT_SECRET, and GMAIL_TOKEN_ENCRYPTION_KEY are configured and gmailAction is deployed in us-central1.',
    };
  }
  return {
    error: message || fallback,
  };
}

async function callGmailAction<TRes = any>(payload: Record<string, unknown>): Promise<TRes> {
  const callable = httpsCallable<Record<string, unknown>, TRes>(functions, 'gmailAction');
  const res = await callable(payload);
  return res.data;
}

export async function getGmailConnectionStatus(): Promise<GmailConnectionStatus> {
  try {
    const res = await callGmailAction<GmailConnectionStatus>({ action: 'getStatus' });
    return {
      ...res,
      signature: res.signature || { enabled: false, text: '', html: '', updatedAt: null },
    };
  } catch (err: any) {
    const mapped = mapGmailCallableError(err, 'Could not check Gmail connection status.');
    return {
      ok: false,
      connected: false,
      signature: { enabled: false, text: '', html: '', updatedAt: null },
      ...mapped,
    };
  }
}

export async function startGmailOAuthUrl(): Promise<{
  ok: boolean;
  authUrl?: string;
  callbackUrl?: string;
  error?: string;
  guidance?: string;
}> {
  try {
    return await callGmailAction({
      action: 'startOAuth',
      returnOrigin: window.location.origin,
    });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Could not start Gmail authorization.'),
    };
  }
}

export async function connectGmailWithPopup(): Promise<{
  ok: boolean;
  email?: string;
  message: string;
}> {
  const startRes = await startGmailOAuthUrl();
  if (!startRes.ok || !startRes.authUrl) {
    return {
      ok: false,
      message: startRes.error || 'Could not initiate Google OAuth authorization.',
    };
  }

  return new Promise((resolve) => {
    const width = 560;
    const height = 680;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

    const popup = window.open(
      startRes.authUrl!,
      'tourops_gmail_oauth',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup) {
      resolve({
        ok: false,
        message: 'Popup was blocked by your browser. Please allow popups for TourOps 360 and try again.',
      });
      return;
    }

    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const finish = (result: { ok: boolean; email?: string; message: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onMessage = (event: MessageEvent) => {
      if (!TRUSTED_OAUTH_CALLBACK_ORIGINS.has(event.origin)) {
        return;
      }
      const data = event.data;
      if (!data || data.type !== 'TOUROPS_GMAIL_OAUTH_RESULT') {
        return;
      }
      finish({
        ok: Boolean(data.ok),
        email: typeof data.email === 'string' ? data.email : undefined,
        message:
          typeof data.message === 'string' && data.message
            ? data.message
            : data.ok
            ? 'Gmail connected successfully.'
            : 'Gmail connection was not completed.',
      });
    };

    window.addEventListener('message', onMessage);

    // Detect if user closed popup manually before completion
    const pollTimer = window.setInterval(async () => {
      if (popup.closed) {
        // Give postMessage a tiny window to arrive, then check server status
        window.setTimeout(async () => {
          if (settled) return;
          const status = await getGmailConnectionStatus();
          if (status.ok && status.connected) {
            finish({
              ok: true,
              email: status.gmailEmail || undefined,
              message: `${status.gmailEmail || 'Your Gmail account'} is now connected.`,
            });
          } else {
            finish({
              ok: false,
              message: 'Authorization window was closed before completing Gmail sign-in.',
            });
          }
        }, 500);
      }
    }, 600);

    // 5-minute safety timeout
    const timeoutTimer = window.setTimeout(() => {
      try {
        popup.close();
      } catch {
        // ignore
      }
      finish({
        ok: false,
        message: 'Gmail authorization timed out. Please try connecting again.',
      });
    }, 5 * 60 * 1000);
  });
}

export async function disconnectGmailAccount(): Promise<{ ok: boolean; error?: string }> {
  try {
    return await callGmailAction({ action: 'disconnect' });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to disconnect Gmail account.'),
    };
  }
}

export async function saveGmailSignature(params: {
  enabled: boolean;
  text: string;
  html: string;
}): Promise<{ ok: boolean; signature?: GmailSignatureSettings; error?: string }> {
  try {
    return await callGmailAction({
      action: 'saveSignature',
      enabled: params.enabled,
      text: params.text,
      html: params.html,
    });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to save email signature.'),
    };
  }
}

export async function listGmailThreads(params: {
  folder: GmailFolder;
  query?: string;
  pageToken?: string;
  maxResults?: number;
}): Promise<GmailListThreadsResult> {
  try {
    return await callGmailAction<GmailListThreadsResult>({
      action: 'listThreads',
      folder: params.folder,
      query: params.query || '',
      pageToken: params.pageToken || '',
      maxResults: params.maxResults || 25,
    });
  } catch (err: any) {
    return {
      ok: false,
      threads: [],
      nextPageToken: null,
      ...mapGmailCallableError(err, 'Failed to load Gmail threads.'),
    };
  }
}

export async function getGmailThread(threadId: string): Promise<{
  ok: boolean;
  thread?: GmailThreadDetail;
  code?: string;
  error?: string;
}> {
  try {
    return await callGmailAction({ action: 'getThread', threadId });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to load email thread.'),
    };
  }
}

export async function downloadGmailAttachment(params: {
  messageId: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await callGmailAction<{ ok: boolean; dataBase64?: string; error?: string }>({
      action: 'getAttachment',
      messageId: params.messageId,
      attachmentId: params.attachmentId,
    });
    if (!res.ok || !res.dataBase64) {
      return { ok: false, error: res.error || 'Could not download attachment.' };
    }
    const binaryStr = window.atob(res.dataBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: params.mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = params.filename || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to download attachment.'),
    };
  }
}

export async function modifyGmailThread(
  threadId: string,
  operation: 'archive' | 'moveToInbox' | 'markRead' | 'markUnread' | 'star' | 'unstar' | 'trash'
): Promise<{ ok: boolean; error?: string }> {
  try {
    return await callGmailAction({ action: 'modifyThread', threadId, operation });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to update thread.'),
    };
  }
}

export async function sendGmailMessage(input: GmailSendMessageInput): Promise<{
  ok: boolean;
  deduplicated?: boolean;
  messageId?: string;
  threadId?: string;
  error?: string;
}> {
  try {
    return await callGmailAction({
      action: 'sendMessage',
      ...input,
    });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to send email.'),
    };
  }
}

export async function saveGmailDraft(input: GmailSaveDraftInput): Promise<{
  ok: boolean;
  draftId?: string;
  messageId?: string;
  threadId?: string;
  error?: string;
}> {
  try {
    return await callGmailAction({
      action: 'saveDraft',
      ...input,
    });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to save Gmail draft.'),
    };
  }
}

export async function deleteGmailDraft(draftId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    return await callGmailAction({ action: 'deleteDraft', draftId });
  } catch (err: any) {
    return {
      ok: false,
      ...mapGmailCallableError(err, 'Failed to delete draft.'),
    };
  }
}

export function generateEmailClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req-${crypto.randomUUID()}`;
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
