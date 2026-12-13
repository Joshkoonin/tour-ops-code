import crypto from 'node:crypto';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const adminApp = getApps().length > 0 ? getApp() : initializeApp();
const db = getFirestore(adminApp);

// ==========================================
// SECRETS & CONSTANTS
// ==========================================

const gmailOAuthClientId = defineSecret('GMAIL_OAUTH_CLIENT_ID');
const gmailOAuthClientSecret = defineSecret('GMAIL_OAUTH_CLIENT_SECRET');
const gmailTokenEncryptionKey = defineSecret('GMAIL_TOKEN_ENCRYPTION_KEY');

const GMAIL_REGION = 'us-central1';
const PRODUCTION_WEB_ORIGIN = 'https://tour-flowpro-ipcs.web.app';
const OAUTH_CALLBACK_URL = 'https://tour-flowpro-ipcs.web.app/api/gmail/oauth/callback';
const BOOTSTRAPPED_ADMIN_EMAIL = 'josh@pizazzisrael.com';
const ALLOWED_WORKSPACE_DOMAIN = 'pizazzisrael.com';
const ALLOWED_DIRECT_EMPLOYEES = new Set<string>([
  'josh@pizazzisrael.com',
  'hagar@pizazzisrael.com',
]);

const GMAIL_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ACCESS_TOKEN_REFRESH_BUFFER_MS = 90 * 1000; // Refresh 90s before expiry
const MAX_TOTAL_ATTACHMENT_BYTES = 18 * 1024 * 1024; // 18MB (Gmail raw MIME limit is 25MB after base64)
const MAX_SINGLE_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15MB

// ==========================================
// TYPES
// ==========================================

interface EncryptedBlob {
  v: 1;
  iv: string; // base64 12-byte IV
  tag: string; // base64 16-byte GCM auth tag
  data: string; // base64 ciphertext
}

interface GmailConnectionDoc {
  ownerUid: string;
  ownerEmail: string;
  gmailEmail: string;
  displayName?: string;
  picture?: string;
  scopes: string[];
  status: 'connected' | 'reauth_required';
  encryptedRefreshToken: EncryptedBlob;
  encryptedAccessToken?: EncryptedBlob;
  accessTokenExpiresAt?: number;
  connectedAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
}

interface GmailOAuthStateDoc {
  uid: string;
  expectedEmail: string;
  codeVerifier: string;
  returnOrigin: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  consumedAt?: number;
}

interface GmailUserSettingsDoc {
  uid: string;
  ownerEmail: string;
  signatureEnabled: boolean;
  signatureText: string;
  signatureHtml: string;
  updatedAt: string;
}

interface OutgoingAttachmentInput {
  filename: string;
  mimeType: string;
  contentBase64?: string;
  sourceMessageId?: string;
  sourceAttachmentId?: string;
}

interface ParsedAttachmentMeta {
  attachmentId: string;
  messageId: string;
  filename: string;
  mimeType: string;
  size: number;
  isInline: boolean;
  contentId?: string;
}

interface ParsedMessage {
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
  attachments: ParsedAttachmentMeta[];
  inlineImages: Record<string, string>; // contentId -> data:image/...;base64,...
}

// ==========================================
// CRYPTO & ENCRYPTION (AES-256-GCM)
// ==========================================

function parseEncryptionKey(rawSecret: string): Buffer {
  const trimmed = rawSecret.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const asBase64 = Buffer.from(trimmed, 'base64');
  if (asBase64.length === 32) {
    return asBase64;
  }
  throw new Error(
    'GMAIL_TOKEN_ENCRYPTION_KEY must be a 64-character hex string or a base64-encoded 32-byte key.'
  );
}

function encryptSecretString(plaintext: string, keyBuf: Buffer): EncryptedBlob {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

function decryptSecretString(blob: EncryptedBlob, keyBuf: Buffer): string {
  const iv = Buffer.from(blob.iv, 'base64');
  const tag = Buffer.from(blob.tag, 'base64');
  const data = Buffer.from(blob.data, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

function sha256Base64Url(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input, 'utf8')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

// ==========================================
// AUTHORIZATION & ORIGIN VALIDATION
// ==========================================

const TRUSTED_WEB_ORIGINS = [
  'https://tour-flowpro-ipcs.web.app',
  'https://tour-flowpro-ipcs.firebaseapp.com',
];

function isAllowedReturnOrigin(origin: string): boolean {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && TRUSTED_WEB_ORIGINS.includes(parsed.origin);
  } catch {
    return false;
  }
}

async function revokeGoogleOAuthToken(token: string): Promise<void> {
  if (!token) return;
  try {
    await fetch(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Best-effort revocation
  }
}

async function verifyAuthorisedGmailStaff(
  uid: string,
  tokenEmail: unknown,
  emailVerified: boolean,
  options: { signInProvider?: unknown; requireGoogleProvider?: boolean } = {}
): Promise<{ ok: true; email: string } | { ok: false; reason: string }> {
  const normalizedEmail = typeof tokenEmail === 'string' ? tokenEmail.trim().toLowerCase() : '';
  if (!normalizedEmail || !emailVerified) {
    return {
      ok: false,
      reason: 'A verified company Google Workspace sign-in is required to use Gmail integration.',
    };
  }

  if (options.requireGoogleProvider && options.signInProvider !== 'google.com') {
    return {
      ok: false,
      reason: 'Google Workspace Sign-In is required to access Gmail inside Tour Ops.',
    };
  }

  // Enforce strict company workspace domain isolation regardless of Firestore membership docs
  if (!normalizedEmail.endsWith(`@${ALLOWED_WORKSPACE_DOMAIN}`)) {
    return {
      ok: false,
      reason: `Only @${ALLOWED_WORKSPACE_DOMAIN} Google Workspace accounts can access Gmail inside Tour Ops.`,
    };
  }

  if (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
    return { ok: true, email: normalizedEmail };
  }

  const [adminSnap, memberSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('approved_members').doc(uid).get(),
  ]);

  if (adminSnap.exists) {
    return { ok: true, email: normalizedEmail };
  }

  if (memberSnap.exists && memberSnap.data()?.status === 'approved') {
    return { ok: true, email: normalizedEmail };
  }

  if (ALLOWED_DIRECT_EMPLOYEES.has(normalizedEmail)) {
    return { ok: true, email: normalizedEmail };
  }

  return {
    ok: false,
    reason: 'Only approved IPCS staff members can connect or access Gmail inside Tour Ops.',
  };
}

function isValidGmailId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_\-:]{1,256}$/.test(value.trim());
}

function isValidClientRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_\-]{8,128}$/.test(value.trim());
}

// ==========================================
// GMAIL TOKEN LIFECYCLE
// ==========================================

async function getValidGmailAccessToken(
  uid: string,
  callerEmail: string,
  clientId: string,
  clientSecret: string,
  keyBuf: Buffer
): Promise<
  | { ok: true; accessToken: string; connection: GmailConnectionDoc }
  | { ok: false; code: 'NOT_CONNECTED' | 'REAUTH_REQUIRED' | 'OWNERSHIP_MISMATCH' | 'ERROR'; error: string }
> {
  const connRef = db.collection('gmail_connections').doc(uid);
  const snap = await connRef.get();

  if (!snap.exists) {
    return {
      ok: false,
      code: 'NOT_CONNECTED',
      error: 'Your Gmail account is not connected yet. Connect it under Settings -> Gmail.',
    };
  }

  const conn = snap.data() as GmailConnectionDoc;

  // Strict mailbox ownership enforcement
  if (
    conn.ownerUid !== uid ||
    conn.ownerEmail.toLowerCase() !== callerEmail.toLowerCase() ||
    conn.gmailEmail.toLowerCase() !== callerEmail.toLowerCase()
  ) {
    logger.error('Gmail mailbox ownership mismatch blocked', {
      uid,
      callerEmail,
      ownerUid: conn.ownerUid,
      gmailEmail: conn.gmailEmail,
    });
    return {
      ok: false,
      code: 'OWNERSHIP_MISMATCH',
      error: 'Mailbox ownership verification failed. Please disconnect and reconnect your own Gmail account.',
    };
  }

  if (conn.status === 'reauth_required') {
    return {
      ok: false,
      code: 'REAUTH_REQUIRED',
      error: 'Your Gmail authorization expired or was revoked. Please reconnect your Gmail account in Settings.',
    };
  }

  const now = Date.now();
  if (
    conn.encryptedAccessToken &&
    typeof conn.accessTokenExpiresAt === 'number' &&
    conn.accessTokenExpiresAt > now + ACCESS_TOKEN_REFRESH_BUFFER_MS
  ) {
    try {
      const accessToken = decryptSecretString(conn.encryptedAccessToken, keyBuf);
      if (accessToken) {
        return { ok: true, accessToken, connection: conn };
      }
    } catch (err) {
      logger.warn('Cached Gmail access token decryption failed; falling back to refresh token', { uid });
    }
  }

  let refreshToken = '';
  try {
    refreshToken = decryptSecretString(conn.encryptedRefreshToken, keyBuf);
  } catch {
    await connRef.set({ status: 'reauth_required', updatedAt: new Date().toISOString() }, { merge: true });
    return {
      ok: false,
      code: 'REAUTH_REQUIRED',
      error: 'Stored Gmail credentials could not be decrypted. Please reconnect Gmail in Settings.',
    };
  }

  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    return {
      ok: false,
      code: 'ERROR',
      error: 'Could not reach Google OAuth servers to refresh your Gmail session. Please try again.',
    };
  }

  const tokenJson = (await tokenRes.json().catch(() => null)) as Record<string, unknown> | null;

  if (!tokenRes.ok || typeof tokenJson?.access_token !== 'string') {
    const oauthErr = typeof tokenJson?.error === 'string' ? tokenJson.error : '';
    logger.warn('Gmail refresh token exchange failed', { uid, status: tokenRes.status, oauthErr });
    if (oauthErr === 'invalid_grant' || tokenRes.status === 400 || tokenRes.status === 401) {
      await connRef.set(
        { status: 'reauth_required', updatedAt: new Date().toISOString() },
        { merge: true }
      );
      return {
        ok: false,
        code: 'REAUTH_REQUIRED',
        error: 'Your Gmail access was revoked or expired. Please reconnect your Gmail account in Settings.',
      };
    }
    return {
      ok: false,
      code: 'ERROR',
      error: `Google token refresh failed (HTTP ${tokenRes.status}). Please try again.`,
    };
  }

  const freshAccessToken = tokenJson.access_token;
  const expiresInSec = Number(tokenJson.expires_in) || 3500;
  const expiresAt = Date.now() + expiresInSec * 1000;
  const nowIso = new Date().toISOString();

  const updatePayload: Partial<GmailConnectionDoc> = {
    encryptedAccessToken: encryptSecretString(freshAccessToken, keyBuf),
    accessTokenExpiresAt: expiresAt,
    status: 'connected',
    updatedAt: nowIso,
    lastSyncedAt: nowIso,
  };

  if (typeof tokenJson.refresh_token === 'string' && tokenJson.refresh_token.trim().length > 0) {
    updatePayload.encryptedRefreshToken = encryptSecretString(tokenJson.refresh_token.trim(), keyBuf);
  }

  await connRef.set(updatePayload, { merge: true });

  return {
    ok: true,
    accessToken: freshAccessToken,
    connection: { ...conn, ...updatePayload },
  };
}

// ==========================================
// GMAIL MIME PARSING & BUILDING HELPERS
// ==========================================

function base64UrlToBuffer(b64url: string): Buffer {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

function bufferToBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  headerName: string
): string {
  if (!Array.isArray(headers)) return '';
  const target = headerName.toLowerCase();
  const found = headers.find((h) => typeof h?.name === 'string' && h.name.toLowerCase() === target);
  return typeof found?.value === 'string' ? found.value : '';
}

function sanitizeHeaderValue(value: string): string {
  // Prevent CRLF header injection
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeRfc2047Header(value: string): string {
  const clean = sanitizeHeaderValue(value);
  // If pure printable ASCII, return directly
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function sanitizeFilename(name: string): string {
  const base = String(name || 'attachment').replace(/[\r\n"\\/]+/g, '_').trim();
  return base.slice(0, 180) || 'attachment';
}

function wrapBase6476(b64: string): string {
  return b64.replace(/(.{76})/g, '$1\r\n');
}

function htmlToPlainText(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildRawMimeMessage(params: {
  fromEmail: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  bodyHtml?: string;
  bodyText?: string;
  inReplyTo?: string;
  references?: string;
  attachments?: Array<{ filename: string; mimeType: string; contentBase64: string }>;
}): string {
  const headers: string[] = [
    `From: ${sanitizeHeaderValue(params.fromEmail)}`,
    `To: ${sanitizeHeaderValue(params.to)}`,
  ];

  if (params.cc && params.cc.trim()) {
    headers.push(`Cc: ${sanitizeHeaderValue(params.cc)}`);
  }
  if (params.bcc && params.bcc.trim()) {
    headers.push(`Bcc: ${sanitizeHeaderValue(params.bcc)}`);
  }

  headers.push(`Subject: ${encodeRfc2047Header(params.subject || '(No subject)')}`);
  headers.push(`Date: ${new Date().toUTCString()}`);
  headers.push(`Message-ID: <tourops-${crypto.randomUUID()}@${ALLOWED_WORKSPACE_DOMAIN}>`);
  headers.push('MIME-Version: 1.0');

  if (params.inReplyTo && params.inReplyTo.trim()) {
    headers.push(`In-Reply-To: ${sanitizeHeaderValue(params.inReplyTo)}`);
  }
  if (params.references && params.references.trim()) {
    headers.push(`References: ${sanitizeHeaderValue(params.references)}`);
  }

  const cleanHtml = (params.bodyHtml || '').trim();
  const cleanText = (params.bodyText || '').trim() || (cleanHtml ? htmlToPlainText(cleanHtml) : '');
  const attachments = params.attachments || [];

  const altBoundary = `----TourOpsAlt_${crypto.randomBytes(10).toString('hex')}`;
  const buildAlternativeBody = (): string => {
    const parts: string[] = [];
    parts.push(
      `--${altBoundary}\r\n` +
        `Content-Type: text/plain; charset="UTF-8"\r\n` +
        `Content-Transfer-Encoding: base64\r\n\r\n` +
        `${wrapBase6476(Buffer.from(cleanText, 'utf8').toString('base64'))}`
    );
    if (cleanHtml) {
      parts.push(
        `--${altBoundary}\r\n` +
          `Content-Type: text/html; charset="UTF-8"\r\n` +
          `Content-Transfer-Encoding: base64\r\n\r\n` +
          `${wrapBase6476(Buffer.from(cleanHtml, 'utf8').toString('base64'))}`
      );
    }
    return parts.join('\r\n') + `\r\n--${altBoundary}--`;
  };

  if (attachments.length === 0) {
    headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    return `${headers.join('\r\n')}\r\n\r\n${buildAlternativeBody()}\r\n`;
  }

  const mixedBoundary = `----TourOpsMix_${crypto.randomBytes(10).toString('hex')}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);

  const mixedParts: string[] = [
    `--${mixedBoundary}\r\n` +
      `Content-Type: multipart/alternative; boundary="${altBoundary}"\r\n\r\n` +
      buildAlternativeBody(),
  ];

  for (const att of attachments) {
    const safeName = sanitizeFilename(att.filename);
    const safeMime =
      typeof att.mimeType === 'string' && /^[a-zA-Z0-9.+\-]+\/[a-zA-Z0-9.+\-]+$/.test(att.mimeType.trim())
        ? att.mimeType.trim()
        : 'application/octet-stream';
    const encodedFilename = encodeRfc2047Header(safeName);
    mixedParts.push(
      `--${mixedBoundary}\r\n` +
        `Content-Type: ${safeMime}; name="${encodedFilename}"\r\n` +
        `Content-Disposition: attachment; filename="${encodedFilename}"\r\n` +
        `Content-Transfer-Encoding: base64\r\n\r\n` +
        wrapBase6476(att.contentBase64.replace(/\s+/g, ''))
    );
  }

  return `${headers.join('\r\n')}\r\n\r\n${mixedParts.join('\r\n')}\r\n--${mixedBoundary}--\r\n`;
}

function extractMessageParts(
  payload: Record<string, any> | undefined,
  messageId: string,
  acc: {
    htmlParts: string[];
    textParts: string[];
    attachments: ParsedAttachmentMeta[];
    inlineDataParts: Array<{ contentId: string; mimeType: string; dataBase64Url?: string; attachmentId?: string }>;
  }
): void {
  if (!payload || typeof payload !== 'object') return;

  const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType.toLowerCase() : '';
  const headers = Array.isArray(payload.headers) ? payload.headers : [];
  const filename = typeof payload.filename === 'string' ? payload.filename : '';
  const body = payload.body && typeof payload.body === 'object' ? payload.body : {};
  const disposition = getHeaderValue(headers, 'Content-Disposition').toLowerCase();
  const rawCid = getHeaderValue(headers, 'Content-ID').replace(/^<|>$/g, '').trim();
  const isInline = disposition.includes('inline') || Boolean(rawCid);

  if (Array.isArray(payload.parts) && payload.parts.length > 0) {
    for (const part of payload.parts) {
      extractMessageParts(part, messageId, acc);
    }
    return;
  }

  if (mimeType === 'text/html' && !filename && typeof body.data === 'string') {
    acc.htmlParts.push(base64UrlToBuffer(body.data).toString('utf8'));
    return;
  }

  if (mimeType === 'text/plain' && !filename && typeof body.data === 'string') {
    acc.textParts.push(base64UrlToBuffer(body.data).toString('utf8'));
    return;
  }

  if (filename || body.attachmentId) {
    const attachmentId = typeof body.attachmentId === 'string' ? body.attachmentId : '';
    const size = Number(body.size) || 0;
    if (isInline && rawCid && mimeType.startsWith('image/')) {
      acc.inlineDataParts.push({
        contentId: rawCid,
        mimeType,
        dataBase64Url: typeof body.data === 'string' ? body.data : undefined,
        attachmentId: attachmentId || undefined,
      });
    }
    if (attachmentId) {
      acc.attachments.push({
        attachmentId,
        messageId,
        filename: filename || (rawCid ? `inline-${rawCid}` : 'attachment'),
        mimeType: mimeType || 'application/octet-stream',
        size,
        isInline,
        ...(rawCid ? { contentId: rawCid } : {}),
      });
    }
  }
}

async function gmailApiFetch(
  accessToken: string,
  pathAndQuery: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: any; errorMessage?: string }> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
  };
  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const res = await fetch(`${GMAIL_API_BASE}${pathAndQuery}`, {
    method,
    headers,
    ...(bodyStr ? { body: bodyStr } : {}),
    signal: AbortSignal.timeout(options.timeoutMs || 15000),
  });

  if (res.status === 204) {
    return { ok: true, status: 204, data: null };
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg =
      (data as any)?.error?.message || `Gmail API request failed with HTTP ${res.status}.`;
    return { ok: false, status: res.status, data, errorMessage: errMsg };
  }
  return { ok: true, status: res.status, data };
}

async function parseGmailMessage(
  msg: Record<string, any>,
  accessToken: string,
  draftIdByMessageId: Map<string, string>
): Promise<ParsedMessage> {
  const payload = msg.payload || {};
  const headers = Array.isArray(payload.headers) ? payload.headers : [];
  const labelIds: string[] = Array.isArray(msg.labelIds) ? msg.labelIds : [];
  const messageId = String(msg.id || '');
  const acc = {
    htmlParts: [] as string[],
    textParts: [] as string[],
    attachments: [] as ParsedAttachmentMeta[],
    inlineDataParts: [] as Array<{
      contentId: string;
      mimeType: string;
      dataBase64Url?: string;
      attachmentId?: string;
    }>,
  };

  extractMessageParts(payload, messageId, acc);

  // Resolve small inline cid: images (e.g. company logos in signatures) safely as base64 data URIs
  const inlineImages: Record<string, string> = {};
  const allowedInlineMime = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']);
  const inlineToFetch = acc.inlineDataParts.slice(0, 8);
  await Promise.all(
    inlineToFetch.map(async (item) => {
      if (!allowedInlineMime.has(item.mimeType)) return;
      if (item.dataBase64Url) {
        const buf = base64UrlToBuffer(item.dataBase64Url);
        if (buf.length <= 512 * 1024) {
          inlineImages[item.contentId] = `data:${item.mimeType};base64,${buf.toString('base64')}`;
        }
        return;
      }
      if (item.attachmentId) {
        const attRes = await gmailApiFetch(
          accessToken,
          `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(item.attachmentId)}`
        );
        if (attRes.ok && typeof attRes.data?.data === 'string') {
          const buf = base64UrlToBuffer(attRes.data.data);
          if (buf.length <= 512 * 1024) {
            inlineImages[item.contentId] = `data:${item.mimeType};base64,${buf.toString('base64')}`;
          }
        }
      }
    })
  );

  const internalDate = Number(msg.internalDate) || Date.now();
  const draftId = draftIdByMessageId.get(messageId);

  return {
    id: messageId,
    threadId: String(msg.threadId || ''),
    labelIds,
    snippet: String(msg.snippet || ''),
    internalDate,
    date: getHeaderValue(headers, 'Date') || new Date(internalDate).toISOString(),
    from: getHeaderValue(headers, 'From'),
    to: getHeaderValue(headers, 'To'),
    cc: getHeaderValue(headers, 'Cc'),
    bcc: getHeaderValue(headers, 'Bcc'),
    replyTo: getHeaderValue(headers, 'Reply-To'),
    subject: getHeaderValue(headers, 'Subject') || '(No subject)',
    messageIdHeader: getHeaderValue(headers, 'Message-ID'),
    referencesHeader: getHeaderValue(headers, 'References'),
    inReplyToHeader: getHeaderValue(headers, 'In-Reply-To'),
    isUnread: labelIds.includes('UNREAD'),
    isDraft: labelIds.includes('DRAFT') || Boolean(draftId),
    ...(draftId ? { draftId } : {}),
    bodyHtml: acc.htmlParts.join('\n'),
    bodyText: acc.textParts.join('\n'),
    attachments: acc.attachments,
    inlineImages,
  };
}

async function resolveOutgoingAttachments(
  rawAttachments: unknown,
  accessToken: string
): Promise<
  | { ok: true; attachments: Array<{ filename: string; mimeType: string; contentBase64: string }> }
  | { ok: false; error: string }
> {
  if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) {
    return { ok: true, attachments: [] };
  }
  if (rawAttachments.length > 15) {
    return { ok: false, error: 'A maximum of 15 attachments per email is supported.' };
  }

  let totalBytes = 0;
  const resolved: Array<{ filename: string; mimeType: string; contentBase64: string }> = [];

  for (const item of rawAttachments) {
    if (!item || typeof item !== 'object') continue;
    const att = item as OutgoingAttachmentInput;
    const filename = sanitizeFilename(att.filename || 'attachment');
    const mimeType =
      typeof att.mimeType === 'string' && att.mimeType.trim()
        ? att.mimeType.trim()
        : 'application/octet-stream';

    let contentBase64 = '';
    if (typeof att.contentBase64 === 'string' && att.contentBase64.trim().length > 0) {
      contentBase64 = att.contentBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      const byteLen = Buffer.from(contentBase64, 'base64').length;
      if (byteLen > MAX_SINGLE_ATTACHMENT_BYTES) {
        return {
          ok: false,
          error: `Attachment "${filename}" exceeds the 15 MB single-file limit.`,
        };
      }
      totalBytes += byteLen;
    } else if (isValidGmailId(att.sourceMessageId) && isValidGmailId(att.sourceAttachmentId)) {
      const fetchRes = await gmailApiFetch(
        accessToken,
        `/messages/${encodeURIComponent(att.sourceMessageId)}/attachments/${encodeURIComponent(
          att.sourceAttachmentId
        )}`
      );
      if (!fetchRes.ok || typeof fetchRes.data?.data !== 'string') {
        return {
          ok: false,
          error: `Could not retrieve original attachment "${filename}" for forwarding.`,
        };
      }
      const buf = base64UrlToBuffer(fetchRes.data.data);
      if (buf.length > MAX_SINGLE_ATTACHMENT_BYTES) {
        return {
          ok: false,
          error: `Forwarded attachment "${filename}" exceeds the 15 MB single-file limit.`,
        };
      }
      totalBytes += buf.length;
      contentBase64 = buf.toString('base64');
    } else {
      continue;
    }

    if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      return {
        ok: false,
        error: 'Total attachment size exceeds the 18 MB limit per email.',
      };
    }

    resolved.push({ filename, mimeType, contentBase64 });
  }

  return { ok: true, attachments: resolved };
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildCallbackHtmlResponse(params: {
  ok: boolean;
  email?: string;
  message: string;
  targetOrigin: string;
}): string {
  const safeTargetOrigin = isAllowedReturnOrigin(params.targetOrigin)
    ? params.targetOrigin
    : PRODUCTION_WEB_ORIGIN;
  const payloadJson = JSON.stringify({
    type: 'TOUROPS_GMAIL_OAUTH_RESULT',
    ok: params.ok,
    email: params.email || '',
    message: params.message,
  }).replace(/</g, '\\u003c');

  const safeOriginJson = JSON.stringify(safeTargetOrigin).replace(/</g, '\\u003c');
  const titleText = params.ok ? 'Gmail Connected' : 'Gmail Connection Not Completed';
  const accentColor = params.ok ? '#059669' : '#dc2626';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(titleText)} - TourOps 360</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; max-width: 440px; width: 100%; padding: 28px; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08); text-align: center; }
    .badge { display: inline-block; width: 48px; height: 48px; line-height: 48px; border-radius: 12px; background: ${accentColor}; color: #fff; font-weight: 800; font-size: 22px; margin-bottom: 14px; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13px; color: #475569; line-height: 1.5; margin: 0 0 18px; }
    a { display: inline-block; padding: 10px 18px; border-radius: 10px; background: #0f172a; color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${params.ok ? '✓' : '!'}</div>
    <h1>${escapeHtml(titleText)}</h1>
    <p>${escapeHtml(params.message)}</p>
    <a href="${escapeHtml(safeTargetOrigin)}">Return to TourOps 360</a>
  </div>
  <script>
    (function () {
      var payload = ${payloadJson};
      var targetOrigin = ${safeOriginJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          setTimeout(function () { window.close(); }, 600);
        }
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

// ==========================================
// 1. OAUTH CALLBACK HTTP FUNCTION (v2)
// Mapped via Firebase Hosting rewrite:
// https://tour-flowpro-ipcs.web.app/api/gmail/oauth/callback
// ==========================================

export const gmailOAuthCallback = onRequest(
  {
    region: GMAIL_REGION,
    invoker: 'private',
    secrets: [gmailOAuthClientId, gmailOAuthClientSecret, gmailTokenEncryptionKey],
    timeoutSeconds: 30,
  },
  async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');

    if (req.method !== 'GET') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    const rawError = typeof req.query.error === 'string' ? req.query.error : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const rawCode = typeof req.query.code === 'string' ? req.query.code.trim() : '';

    if (!rawState || !/^[a-f0-9]{64}$/.test(rawState)) {
      res.status(400).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Invalid or missing OAuth state parameter. Please start Gmail connection again from TourOps Settings.',
          targetOrigin: PRODUCTION_WEB_ORIGIN,
        })
      );
      return;
    }

    const stateRef = db.collection('gmail_oauth_states').doc(rawState);

    // Strictly one-time state validation inside a Firestore transaction
    let stateDoc: GmailOAuthStateDoc | null = null;
    let stateError = '';
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(stateRef);
        if (!snap.exists) {
          stateError = 'This authorization link is invalid or has already been used. Please try connecting again.';
          return;
        }
        const data = snap.data() as GmailOAuthStateDoc;
        if (data.used) {
          stateError = 'This authorization link has already been used. Please start a fresh connection in Settings.';
          return;
        }
        if (Date.now() > data.expiresAt) {
          tx.delete(stateRef);
          stateError = 'This authorization session expired after 10 minutes. Please click Connect Gmail again.';
          return;
        }
        tx.update(stateRef, { used: true, consumedAt: Date.now() });
        stateDoc = data;
      });
    } catch (err) {
      logger.error('Failed to validate Gmail OAuth state transaction', { err });
      res.status(500).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Server error validating OAuth session. Please try again.',
          targetOrigin: PRODUCTION_WEB_ORIGIN,
        })
      );
      return;
    }

    const targetOrigin =
      stateDoc && isAllowedReturnOrigin((stateDoc as GmailOAuthStateDoc).returnOrigin)
        ? (stateDoc as GmailOAuthStateDoc).returnOrigin
        : PRODUCTION_WEB_ORIGIN;

    if (stateError || !stateDoc) {
      res.status(400).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: stateError || 'Authorization state validation failed.',
          targetOrigin,
        })
      );
      return;
    }

    const validatedState = stateDoc as GmailOAuthStateDoc;

    // Delete consumed state doc asynchronously to keep collection clean
    stateRef.delete().catch(() => {});

    if (rawError) {
      res.status(200).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message:
            rawError === 'access_denied'
              ? 'Gmail authorization was cancelled. No account was connected.'
              : `Google OAuth returned an error (${rawError}). Please try again.`,
          targetOrigin,
        })
      );
      return;
    }

    if (!rawCode) {
      res.status(400).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Google did not return an authorization code. Please try again.',
          targetOrigin,
        })
      );
      return;
    }

    const clientId = gmailOAuthClientId.value().trim();
    const clientSecret = gmailOAuthClientSecret.value().trim();
    let keyBuf: Buffer;
    try {
      keyBuf = parseEncryptionKey(gmailTokenEncryptionKey.value());
    } catch (err: any) {
      logger.error('GMAIL_TOKEN_ENCRYPTION_KEY configuration error', { message: err?.message });
      res.status(500).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Server encryption key is misconfigured. Contact your TourOps administrator.',
          targetOrigin,
        })
      );
      return;
    }

    if (!clientId || !clientSecret) {
      res.status(500).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Gmail OAuth client secrets are not configured on the server.',
          targetOrigin,
        })
      );
      return;
    }

    // Exchange authorization code + PKCE verifier for tokens
    const tokenParams = new URLSearchParams({
      code: rawCode,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: OAUTH_CALLBACK_URL,
      grant_type: 'authorization_code',
      code_verifier: validatedState.codeVerifier,
    });

    let tokenJson: Record<string, any> | null = null;
    try {
      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
        signal: AbortSignal.timeout(12000),
      });
      tokenJson = (await tokenRes.json().catch(() => null)) as Record<string, any> | null;
      if (!tokenRes.ok || typeof tokenJson?.access_token !== 'string') {
        logger.warn('Gmail OAuth code exchange failed', {
          uid: validatedState.uid,
          status: tokenRes.status,
          oauthError: tokenJson?.error,
        });
        res.status(400).type('html').send(
          buildCallbackHtmlResponse({
            ok: false,
            message: 'Could not complete Gmail token exchange with Google. Please try connecting again.',
            targetOrigin,
          })
        );
        return;
      }
    } catch {
      res.status(502).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Network error communicating with Google OAuth. Please try again.',
          targetOrigin,
        })
      );
      return;
    }

    const accessToken = tokenJson.access_token as string;
    const rawRefreshToken =
      typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token.trim() : '';
    const grantedScopes =
      typeof tokenJson.scope === 'string'
        ? tokenJson.scope.split(/\s+/).filter(Boolean)
        : [];

    if (!grantedScopes.includes('https://www.googleapis.com/auth/gmail.modify')) {
      res.status(400).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Gmail mailbox permission was not granted. Please approve Gmail access to connect.',
          targetOrigin,
        })
      );
      return;
    }

    // Verify connected Gmail mailbox identity from BOTH Gmail profile & Google userinfo
    let gmailEmail = '';
    let userInfoEmail = '';
    let userInfoEmailVerified = false;
    let userInfoHostedDomain = '';
    let displayName = '';
    let picture = '';

    try {
      const [profileRes, userInfoRes] = await Promise.all([
        fetch(`${GMAIL_API_BASE}/profile`, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        }),
        fetch(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        }),
      ]);

      if (!profileRes.ok || !userInfoRes.ok) {
        await revokeGoogleOAuthToken(rawRefreshToken || accessToken);
        res.status(403).type('html').send(
          buildCallbackHtmlResponse({
            ok: false,
            message: 'Could not verify your Gmail mailbox profile with Google. Please try connecting again.',
            targetOrigin,
          })
        );
        return;
      }

      const profileJson = (await profileRes.json().catch(() => null)) as Record<string, any> | null;
      const userInfoJson = (await userInfoRes.json().catch(() => null)) as Record<string, any> | null;

      gmailEmail = String(profileJson?.emailAddress || '').trim().toLowerCase();
      userInfoEmail = String(userInfoJson?.email || '').trim().toLowerCase();
      userInfoEmailVerified = userInfoJson?.email_verified === true;
      userInfoHostedDomain = String(userInfoJson?.hd || '').trim().toLowerCase();
      displayName = String(userInfoJson?.name || '').trim();
      picture = String(userInfoJson?.picture || '').trim();
    } catch {
      await revokeGoogleOAuthToken(rawRefreshToken || accessToken);
      res.status(502).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: 'Connected to Google, but could not verify your Gmail profile. Please try again.',
          targetOrigin,
        })
      );
      return;
    }

    const expectedEmail = validatedState.expectedEmail.trim().toLowerCase();
    const identityValid =
      Boolean(gmailEmail) &&
      Boolean(userInfoEmail) &&
      userInfoEmailVerified &&
      gmailEmail === userInfoEmail &&
      gmailEmail === expectedEmail &&
      gmailEmail.endsWith(`@${ALLOWED_WORKSPACE_DOMAIN}`) &&
      (!userInfoHostedDomain || userInfoHostedDomain === ALLOWED_WORKSPACE_DOMAIN);

    // Strict mailbox ownership & workspace domain enforcement
    if (!identityValid) {
      await revokeGoogleOAuthToken(rawRefreshToken || accessToken);

      logger.warn('Blocked mismatched or unverified Gmail mailbox connection attempt', {
        uid: validatedState.uid,
        expectedEmail,
        authorizedEmail: gmailEmail || userInfoEmail || 'unknown',
      });

      res.status(403).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: `Mailbox mismatch: you signed into Tour Ops as ${expectedEmail}, but authorized ${gmailEmail || userInfoEmail || 'a different account'}. Please authorize using ${expectedEmail}.`,
          targetOrigin,
        })
      );
      return;
    }

    // Re-verify employee still holds approved IPCS staff access before storing credentials
    const staffStillAuthorised = await verifyAuthorisedGmailStaff(
      validatedState.uid,
      expectedEmail,
      true
    );
    if (!staffStillAuthorised.ok) {
      await revokeGoogleOAuthToken(rawRefreshToken || accessToken);
      res.status(403).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message: staffStillAuthorised.reason,
          targetOrigin,
        })
      );
      return;
    }

    const connRef = db.collection('gmail_connections').doc(validatedState.uid);
    const existingSnap = await connRef.get();
    const existingData = existingSnap.exists ? (existingSnap.data() as GmailConnectionDoc) : null;

    let encryptedRefreshToken: EncryptedBlob | null = null;
    if (rawRefreshToken) {
      encryptedRefreshToken = encryptSecretString(rawRefreshToken, keyBuf);
    } else if (existingData?.encryptedRefreshToken) {
      encryptedRefreshToken = existingData.encryptedRefreshToken;
    }

    if (!encryptedRefreshToken) {
      res.status(400).type('html').send(
        buildCallbackHtmlResponse({
          ok: false,
          message:
            'Google did not return an offline refresh token. Please remove TourOps from your Google Account third-party access and reconnect.',
          targetOrigin,
        })
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const expiresInSec = Number(tokenJson.expires_in) || 3500;
    const connectionDoc: GmailConnectionDoc = {
      ownerUid: validatedState.uid,
      ownerEmail: validatedState.expectedEmail.toLowerCase(),
      gmailEmail,
      ...(displayName ? { displayName } : {}),
      ...(picture ? { picture } : {}),
      scopes: grantedScopes,
      status: 'connected',
      encryptedRefreshToken,
      encryptedAccessToken: encryptSecretString(accessToken, keyBuf),
      accessTokenExpiresAt: Date.now() + expiresInSec * 1000,
      connectedAt: existingData?.connectedAt || nowIso,
      updatedAt: nowIso,
      lastSyncedAt: nowIso,
    };

    await connRef.set(connectionDoc);

    logger.info('Employee Gmail account connected securely', {
      uid: validatedState.uid,
      gmailEmail,
    });

    res.status(200).type('html').send(
      buildCallbackHtmlResponse({
        ok: true,
        email: gmailEmail,
        message: `${gmailEmail} is now securely connected to your TourOps 360 account. This window will close automatically.`,
        targetOrigin,
      })
    );
  }
);

// ==========================================
// 2. AUTHENTICATED GMAIL CALLABLE FUNCTION (v2)
// ==========================================

export const gmailAction = onCall(
  {
    region: GMAIL_REGION,
    invoker: 'private',
    cors: TRUSTED_WEB_ORIGINS,
    secrets: [gmailOAuthClientId, gmailOAuthClientSecret, gmailTokenEncryptionKey],
    timeoutSeconds: 60,
    memory: '512MiB',
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        'unauthenticated',
        'Please sign in with your IPCS Google Workspace account to access Gmail.'
      );
    }

    const uid = request.auth.uid;
    const emailVerified = request.auth.token.email_verified === true;
    const signInProvider = request.auth.token.firebase?.sign_in_provider;
    const authCheck = await verifyAuthorisedGmailStaff(uid, request.auth.token.email, emailVerified, {
      signInProvider,
      requireGoogleProvider: true,
    });

    if (!authCheck.ok) {
      logger.warn('Unauthorised Gmail action blocked', { uid });
      throw new HttpsError('permission-denied', authCheck.reason);
    }

    const callerEmail = authCheck.email;
    const data = (request.data && typeof request.data === 'object'
      ? request.data
      : {}) as Record<string, unknown>;
    const action = typeof data.action === 'string' ? data.action : '';

    const clientId = gmailOAuthClientId.value().trim();
    const clientSecret = gmailOAuthClientSecret.value().trim();
    const rawEncKey = gmailTokenEncryptionKey.value().trim();

    // ---- GET CONNECTION STATUS & SIGNATURE (safe even before connecting) ----
    if (action === 'getStatus') {
      const [connSnap, settingsSnap] = await Promise.all([
        db.collection('gmail_connections').doc(uid).get(),
        db.collection('gmail_user_settings').doc(uid).get(),
      ]);

      const conn = connSnap.exists ? (connSnap.data() as GmailConnectionDoc) : null;
      const settings = settingsSnap.exists ? (settingsSnap.data() as GmailUserSettingsDoc) : null;
      const ownershipValid =
        Boolean(conn) &&
        conn!.ownerUid === uid &&
        conn!.gmailEmail.toLowerCase() === callerEmail.toLowerCase();

      return {
        ok: true,
        configured: Boolean(clientId && clientSecret && rawEncKey),
        employeeEmail: callerEmail,
        connected: ownershipValid && conn!.status === 'connected',
        reauthRequired: ownershipValid && conn!.status === 'reauth_required',
        gmailEmail: ownershipValid ? conn!.gmailEmail : null,
        displayName: ownershipValid ? conn!.displayName || '' : '',
        connectedAt: ownershipValid ? conn!.connectedAt : null,
        lastSyncedAt: ownershipValid ? conn!.lastSyncedAt || null : null,
        signature: {
          enabled: settings ? Boolean(settings.signatureEnabled) : false,
          text: settings?.signatureText || '',
          html: settings?.signatureHtml || '',
          updatedAt: settings?.updatedAt || null,
        },
      };
    }

    // ---- SAVE INDIVIDUAL EMPLOYEE SIGNATURE ----
    if (action === 'saveSignature') {
      const enabled = data.enabled === true;
      const text = typeof data.text === 'string' ? data.text.slice(0, 4000) : '';
      const html = typeof data.html === 'string' ? data.html.slice(0, 8000) : '';
      const nowIso = new Date().toISOString();

      const settingsDoc: GmailUserSettingsDoc = {
        uid,
        ownerEmail: callerEmail,
        signatureEnabled: enabled,
        signatureText: text,
        signatureHtml: html,
        updatedAt: nowIso,
      };
      await db.collection('gmail_user_settings').doc(uid).set(settingsDoc, { merge: true });
      return {
        ok: true,
        signature: {
          enabled,
          text,
          html,
          updatedAt: nowIso,
        },
      };
    }

    // Validate secrets exist for OAuth & Gmail API calls
    if (!clientId || !clientSecret || !rawEncKey) {
      return {
        ok: false,
        error:
          'Gmail OAuth secrets (GMAIL_OAUTH_CLIENT_ID, GMAIL_OAUTH_CLIENT_SECRET, GMAIL_TOKEN_ENCRYPTION_KEY) are not configured on Firebase yet.',
      };
    }

    let keyBuf: Buffer;
    try {
      keyBuf = parseEncryptionKey(rawEncKey);
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'GMAIL_TOKEN_ENCRYPTION_KEY is invalid.',
      };
    }

    // ---- START SERVER-SIDE OAUTH FLOW ----
    if (action === 'startOAuth') {
      const requestedOrigin = typeof data.returnOrigin === 'string' ? data.returnOrigin.trim() : '';
      const returnOrigin = isAllowedReturnOrigin(requestedOrigin)
        ? requestedOrigin
        : PRODUCTION_WEB_ORIGIN;

      const state = crypto.randomBytes(32).toString('hex');
      const codeVerifier = crypto.randomBytes(32).toString('base64url');
      const codeChallenge = sha256Base64Url(codeVerifier);
      const now = Date.now();

      const stateDoc: GmailOAuthStateDoc = {
        uid,
        expectedEmail: callerEmail,
        codeVerifier,
        returnOrigin,
        createdAt: now,
        expiresAt: now + OAUTH_STATE_TTL_MS,
        used: false,
      };

      await db.collection('gmail_oauth_states').doc(state).set(stateDoc);

      const authParams = new URLSearchParams({
        client_id: clientId,
        redirect_uri: OAUTH_CALLBACK_URL,
        response_type: 'code',
        scope: GMAIL_OAUTH_SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent select_account',
        include_granted_scopes: 'true',
        login_hint: callerEmail,
        hd: ALLOWED_WORKSPACE_DOMAIN,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });

      return {
        ok: true,
        authUrl: `${GOOGLE_AUTH_URL}?${authParams.toString()}`,
        callbackUrl: OAUTH_CALLBACK_URL,
      };
    }

    // ---- DISCONNECT EMPLOYEE'S OWN GMAIL ACCOUNT ----
    if (action === 'disconnect') {
      const connRef = db.collection('gmail_connections').doc(uid);
      const snap = await connRef.get();
      if (snap.exists) {
        const conn = snap.data() as GmailConnectionDoc;
        if (conn.ownerUid === uid) {
          try {
            const refreshToken = decryptSecretString(conn.encryptedRefreshToken, keyBuf);
            await revokeGoogleOAuthToken(refreshToken);
          } catch {
            // Even if decryption or revoke fails, always delete the stored connection doc
          }
          await connRef.delete();
        }
      }
      logger.info('Employee Gmail account disconnected', { uid, callerEmail });
      return { ok: true, disconnected: true };
    }

    // ==========================================
    // ALL SUBSEQUENT ACTIONS REQUIRE VALID GMAIL ACCESS TOKEN
    // ==========================================

    const tokenState = await getValidGmailAccessToken(uid, callerEmail, clientId, clientSecret, keyBuf);
    if (!tokenState.ok) {
      return {
        ok: false,
        code: tokenState.code,
        error: tokenState.error,
      };
    }

    const { accessToken, connection } = tokenState;

    // ---- LIST THREADS / DRAFTS / SEARCH ----
    if (action === 'listThreads') {
      const folder = typeof data.folder === 'string' ? data.folder.toUpperCase() : 'INBOX';
      const searchQuery = typeof data.query === 'string' ? data.query.trim().slice(0, 500) : '';
      const pageToken = typeof data.pageToken === 'string' ? data.pageToken.trim() : '';
      const maxResults = Math.min(Math.max(Number(data.maxResults) || 25, 1), 30);

      // Fetch inbox unread & draft counts in parallel
      const [inboxLabelRes, draftsLabelRes] = await Promise.all([
        gmailApiFetch(accessToken, '/labels/INBOX'),
        gmailApiFetch(accessToken, '/labels/DRAFT'),
      ]);

      const counts = {
        inboxUnread: Number(inboxLabelRes.data?.threadsUnread) || 0,
        draftsTotal: Number(draftsLabelRes.data?.messagesTotal) || 0,
      };

      // Special handling for DRAFTS folder so each item exposes its exact draftId
      if (folder === 'DRAFTS') {
        const qParams = new URLSearchParams({ maxResults: String(maxResults) });
        if (searchQuery) qParams.set('q', searchQuery);
        if (pageToken) qParams.set('pageToken', pageToken);

        const listRes = await gmailApiFetch(accessToken, `/drafts?${qParams.toString()}`);
        if (!listRes.ok) {
          return { ok: false, error: listRes.errorMessage || 'Could not load Gmail drafts.' };
        }

        const draftStubs: Array<{ id: string; message?: { id: string; threadId: string } }> =
          Array.isArray(listRes.data?.drafts) ? listRes.data.drafts : [];

        const items = (
          await Promise.all(
            draftStubs.map(async (stub) => {
              const dRes = await gmailApiFetch(
                accessToken,
                `/drafts/${encodeURIComponent(stub.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`
              );
              if (!dRes.ok || !dRes.data?.message) return null;
              const msg = dRes.data.message;
              const headers = msg.payload?.headers || [];
              const internalDate = Number(msg.internalDate) || Date.now();
              return {
                id: String(msg.threadId || msg.id),
                threadId: String(msg.threadId || msg.id),
                draftId: String(stub.id),
                messageId: String(msg.id || ''),
                subject: getHeaderValue(headers, 'Subject') || '(No subject)',
                from: getHeaderValue(headers, 'From') || connection.gmailEmail,
                to: getHeaderValue(headers, 'To') || '(No recipient)',
                snippet: String(msg.snippet || ''),
                date: getHeaderValue(headers, 'Date') || new Date(internalDate).toISOString(),
                internalDate,
                messageCount: 1,
                isUnread: false,
                isDraft: true,
                isStarred: Array.isArray(msg.labelIds) && msg.labelIds.includes('STARRED'),
                hasAttachments: false,
                labelIds: Array.isArray(msg.labelIds) ? msg.labelIds : ['DRAFT'],
              };
            })
          )
        ).filter(Boolean);

        return {
          ok: true,
          folder,
          threads: items,
          nextPageToken: listRes.data?.nextPageToken || null,
          counts,
        };
      }

      // Standard thread listing for INBOX, SENT, ARCHIVE, ALL
      const qParams = new URLSearchParams({ maxResults: String(maxResults) });
      let combinedQuery = searchQuery;

      if (folder === 'INBOX') {
        qParams.append('labelIds', 'INBOX');
      } else if (folder === 'SENT') {
        qParams.append('labelIds', 'SENT');
      } else if (folder === 'ARCHIVE') {
        combinedQuery = `-in:inbox -in:drafts -in:spam -in:trash ${searchQuery}`.trim();
      } else if (folder === 'STARRED') {
        qParams.append('labelIds', 'STARRED');
      }

      if (combinedQuery) {
        qParams.set('q', combinedQuery);
      }
      if (pageToken) {
        qParams.set('pageToken', pageToken);
      }

      const listRes = await gmailApiFetch(accessToken, `/threads?${qParams.toString()}`);
      if (!listRes.ok) {
        return { ok: false, error: listRes.errorMessage || 'Could not load Gmail threads.' };
      }

      const threadStubs: Array<{ id: string; snippet?: string }> = Array.isArray(listRes.data?.threads)
        ? listRes.data.threads
        : [];

      const threads = (
        await Promise.all(
          threadStubs.map(async (stub) => {
            const tRes = await gmailApiFetch(
              accessToken,
              `/threads/${encodeURIComponent(stub.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`
            );
            if (!tRes.ok || !Array.isArray(tRes.data?.messages) || tRes.data.messages.length === 0) {
              return null;
            }
            const messages: Array<Record<string, any>> = tRes.data.messages;
            const latest = messages[messages.length - 1];
            const first = messages[0];
            const latestHeaders = latest.payload?.headers || [];
            const firstHeaders = first.payload?.headers || [];
            const allLabels = new Set<string>();
            let hasAttachments = false;
            const participants: string[] = [];

            const checkPartsForAttachment = (p: any): boolean => {
              if (!p || typeof p !== 'object') return false;
              if (typeof p.filename === 'string' && p.filename.trim().length > 0 && p.body?.attachmentId) {
                return true;
              }
              if (Array.isArray(p.parts)) {
                return p.parts.some(checkPartsForAttachment);
              }
              return false;
            };

            for (const m of messages) {
              if (Array.isArray(m.labelIds)) {
                for (const l of m.labelIds) allLabels.add(l);
              }
              if (!hasAttachments && checkPartsForAttachment(m.payload)) {
                hasAttachments = true;
              }
              const sender = getHeaderValue(m.payload?.headers, 'From');
              if (sender && !participants.includes(sender)) {
                participants.push(sender);
              }
            }

            const internalDate = Number(latest.internalDate) || Date.now();
            return {
              id: String(stub.id),
              threadId: String(stub.id),
              messageId: String(latest.id || ''),
              subject:
                getHeaderValue(latestHeaders, 'Subject') ||
                getHeaderValue(firstHeaders, 'Subject') ||
                '(No subject)',
              from: getHeaderValue(latestHeaders, 'From') || participants[0] || '',
              to: getHeaderValue(latestHeaders, 'To') || '',
              participants,
              snippet: String(latest.snippet || stub.snippet || ''),
              date: getHeaderValue(latestHeaders, 'Date') || new Date(internalDate).toISOString(),
              internalDate,
              messageCount: messages.length,
              isUnread: allLabels.has('UNREAD'),
              isDraft: allLabels.has('DRAFT'),
              isStarred: allLabels.has('STARRED'),
              hasAttachments,
              labelIds: Array.from(allLabels),
            };
          })
        )
      ).filter(Boolean);

      return {
        ok: true,
        folder,
        threads,
        nextPageToken: listRes.data?.nextPageToken || null,
        counts,
      };
    }

    // ---- GET COMPLETE THREAD ----
    if (action === 'getThread') {
      const threadId = typeof data.threadId === 'string' ? data.threadId.trim() : '';
      if (!isValidGmailId(threadId)) {
        return { ok: false, error: 'Invalid threadId.' };
      }

      const [threadRes, draftsRes] = await Promise.all([
        gmailApiFetch(accessToken, `/threads/${encodeURIComponent(threadId)}?format=full`),
        gmailApiFetch(accessToken, `/drafts?maxResults=50`),
      ]);

      if (!threadRes.ok || !Array.isArray(threadRes.data?.messages)) {
        return { ok: false, error: threadRes.errorMessage || 'Could not load email thread.' };
      }

      const draftIdByMessageId = new Map<string, string>();
      if (draftsRes.ok && Array.isArray(draftsRes.data?.drafts)) {
        for (const d of draftsRes.data.drafts) {
          if (d?.id && d?.message?.id) {
            draftIdByMessageId.set(String(d.message.id), String(d.id));
          }
        }
      }

      const parsedMessages = await Promise.all(
        threadRes.data.messages.map((m: Record<string, any>) =>
          parseGmailMessage(m, accessToken, draftIdByMessageId)
        )
      );

      parsedMessages.sort((a, b) => a.internalDate - b.internalDate);

      const allLabels = Array.from(new Set(parsedMessages.flatMap((m) => m.labelIds)));

      return {
        ok: true,
        thread: {
          id: threadId,
          subject: parsedMessages[0]?.subject || '(No subject)',
          labelIds: allLabels,
          isUnread: allLabels.includes('UNREAD'),
          isInInbox: allLabels.includes('INBOX'),
          isStarred: allLabels.includes('STARRED'),
          messages: parsedMessages,
        },
      };
    }

    // ---- DOWNLOAD ATTACHMENT ----
    if (action === 'getAttachment') {
      const messageId = typeof data.messageId === 'string' ? data.messageId.trim() : '';
      const attachmentId = typeof data.attachmentId === 'string' ? data.attachmentId.trim() : '';
      if (!isValidGmailId(messageId) || !isValidGmailId(attachmentId)) {
        return { ok: false, error: 'Invalid message or attachment identifier.' };
      }

      const attRes = await gmailApiFetch(
        accessToken,
        `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`
      );

      if (!attRes.ok || typeof attRes.data?.data !== 'string') {
        return { ok: false, error: attRes.errorMessage || 'Could not download attachment.' };
      }

      const buf = base64UrlToBuffer(attRes.data.data);
      return {
        ok: true,
        dataBase64: buf.toString('base64'),
        size: buf.length,
      };
    }

    // ---- MODIFY THREAD (Archive, Move to Inbox, Read/Unread, Star, Trash) ----
    if (action === 'modifyThread') {
      const threadId = typeof data.threadId === 'string' ? data.threadId.trim() : '';
      const operation = typeof data.operation === 'string' ? data.operation : '';
      if (!isValidGmailId(threadId)) {
        return { ok: false, error: 'Invalid threadId.' };
      }

      if (operation === 'trash') {
        const trashRes = await gmailApiFetch(
          accessToken,
          `/threads/${encodeURIComponent(threadId)}/trash`,
          { method: 'POST' }
        );
        if (!trashRes.ok) {
          return { ok: false, error: trashRes.errorMessage || 'Failed to move thread to Trash.' };
        }
        return { ok: true, threadId, operation };
      }

      let addLabelIds: string[] = [];
      let removeLabelIds: string[] = [];

      if (operation === 'archive') {
        removeLabelIds = ['INBOX'];
      } else if (operation === 'moveToInbox') {
        addLabelIds = ['INBOX'];
      } else if (operation === 'markRead') {
        removeLabelIds = ['UNREAD'];
      } else if (operation === 'markUnread') {
        addLabelIds = ['UNREAD'];
      } else if (operation === 'star') {
        addLabelIds = ['STARRED'];
      } else if (operation === 'unstar') {
        removeLabelIds = ['STARRED'];
      } else {
        return { ok: false, error: `Unsupported thread operation "${operation}".` };
      }

      const modRes = await gmailApiFetch(
        accessToken,
        `/threads/${encodeURIComponent(threadId)}/modify`,
        {
          method: 'POST',
          body: { addLabelIds, removeLabelIds },
        }
      );

      if (!modRes.ok) {
        return { ok: false, error: modRes.errorMessage || 'Failed to update thread labels.' };
      }

      return { ok: true, threadId, operation };
    }

    // ---- SEND MESSAGE (Compose, Reply, Reply-All, Forward) WITH DUPLICATE PREVENTION ----
    if (action === 'sendMessage') {
      const to = typeof data.to === 'string' ? data.to.trim() : '';
      const cc = typeof data.cc === 'string' ? data.cc.trim() : '';
      const bcc = typeof data.bcc === 'string' ? data.bcc.trim() : '';
      const subject = typeof data.subject === 'string' ? data.subject.trim() : '';
      const bodyHtml = typeof data.bodyHtml === 'string' ? data.bodyHtml : '';
      const bodyText = typeof data.bodyText === 'string' ? data.bodyText : '';
      const threadId = typeof data.threadId === 'string' ? data.threadId.trim() : '';
      const inReplyTo = typeof data.inReplyTo === 'string' ? data.inReplyTo.trim() : '';
      const references = typeof data.references === 'string' ? data.references.trim() : '';
      const draftId = typeof data.draftId === 'string' ? data.draftId.trim() : '';
      const clientRequestId =
        typeof data.clientRequestId === 'string' ? data.clientRequestId.trim() : '';

      if (!to) {
        return { ok: false, error: 'At least one recipient (To) is required.' };
      }
      if (!isValidClientRequestId(clientRequestId)) {
        return { ok: false, error: 'Missing valid idempotency request ID for duplicate-send protection.' };
      }
      if (threadId && !isValidGmailId(threadId)) {
        return { ok: false, error: 'Invalid threadId.' };
      }

      // Atomic idempotency check & lock to prevent duplicate email sends
      const idemId = `${uid}_${clientRequestId}`.slice(0, 180);
      const idemRef = db.collection('gmail_send_idempotency').doc(idemId);
      let existingSentResult: { messageId: string; threadId: string } | null = null;
      let alreadyInFlight = false;

      await db.runTransaction(async (tx) => {
        const snap = await tx.get(idemRef);
        if (snap.exists) {
          const existing = snap.data() as Record<string, any>;
          if (existing.status === 'sent' && existing.messageId) {
            existingSentResult = {
              messageId: String(existing.messageId),
              threadId: String(existing.threadId || ''),
            };
            return;
          }
          if (existing.status === 'pending' && Date.now() - Number(existing.createdAt || 0) < 60_000) {
            alreadyInFlight = true;
            return;
          }
        }
        tx.set(idemRef, {
          uid,
          clientRequestId,
          status: 'pending',
          createdAt: Date.now(),
        });
      });

      if (existingSentResult) {
        return {
          ok: true,
          deduplicated: true,
          messageId: (existingSentResult as { messageId: string; threadId: string }).messageId,
          threadId: (existingSentResult as { messageId: string; threadId: string }).threadId,
        };
      }

      if (alreadyInFlight) {
        return {
          ok: false,
          error: 'This email is already being sent. Please wait a moment.',
        };
      }

      try {
        const resolvedAtts = await resolveOutgoingAttachments(data.attachments, accessToken);
        if (!resolvedAtts.ok) {
          await idemRef.delete().catch(() => {});
          return { ok: false, error: resolvedAtts.error };
        }

        const rawMime = buildRawMimeMessage({
          fromEmail: connection.gmailEmail,
          to,
          cc,
          bcc,
          subject,
          bodyHtml,
          bodyText,
          inReplyTo: inReplyTo || undefined,
          references: references || undefined,
          attachments: resolvedAtts.attachments,
        });

        const rawEncoded = bufferToBase64Url(Buffer.from(rawMime, 'utf8'));
        const sendPayload: Record<string, unknown> = { raw: rawEncoded };
        if (threadId) {
          sendPayload.threadId = threadId;
        }

        const sendRes = await gmailApiFetch(accessToken, '/messages/send', {
          method: 'POST',
          body: sendPayload,
          timeoutMs: 30000,
        });

        if (!sendRes.ok) {
          await idemRef.delete().catch(() => {});
          return { ok: false, error: sendRes.errorMessage || 'Gmail failed to send the email.' };
        }

        const sentMessageId = String(sendRes.data?.id || '');
        const sentThreadId = String(sendRes.data?.threadId || threadId || '');

        await idemRef.set(
          {
            uid,
            clientRequestId,
            status: 'sent',
            messageId: sentMessageId,
            threadId: sentThreadId,
            sentAt: new Date().toISOString(),
          },
          { merge: true }
        );

        // If sent from an existing Gmail draft, delete that draft so no duplicate draft remains
        if (draftId && isValidGmailId(draftId)) {
          await gmailApiFetch(accessToken, `/drafts/${encodeURIComponent(draftId)}`, {
            method: 'DELETE',
          }).catch(() => {});
        }

        return {
          ok: true,
          deduplicated: false,
          messageId: sentMessageId,
          threadId: sentThreadId,
        };
      } catch (err: any) {
        await idemRef.delete().catch(() => {});
        logger.error('Unexpected error sending Gmail message', { uid, message: err?.message });
        return {
          ok: false,
          error: 'An unexpected error occurred while sending your email. Please try again.',
        };
      }
    }

    // ---- SAVE OR UPDATE DRAFT ----
    if (action === 'saveDraft') {
      const draftId = typeof data.draftId === 'string' ? data.draftId.trim() : '';
      const to = typeof data.to === 'string' ? data.to.trim() : '';
      const cc = typeof data.cc === 'string' ? data.cc.trim() : '';
      const bcc = typeof data.bcc === 'string' ? data.bcc.trim() : '';
      const subject = typeof data.subject === 'string' ? data.subject.trim() : '';
      const bodyHtml = typeof data.bodyHtml === 'string' ? data.bodyHtml : '';
      const bodyText = typeof data.bodyText === 'string' ? data.bodyText : '';
      const threadId = typeof data.threadId === 'string' ? data.threadId.trim() : '';
      const inReplyTo = typeof data.inReplyTo === 'string' ? data.inReplyTo.trim() : '';
      const references = typeof data.references === 'string' ? data.references.trim() : '';

      const resolvedAtts = await resolveOutgoingAttachments(data.attachments, accessToken);
      if (!resolvedAtts.ok) {
        return { ok: false, error: resolvedAtts.error };
      }

      const rawMime = buildRawMimeMessage({
        fromEmail: connection.gmailEmail,
        to,
        cc,
        bcc,
        subject,
        bodyHtml,
        bodyText,
        inReplyTo: inReplyTo || undefined,
        references: references || undefined,
        attachments: resolvedAtts.attachments,
      });

      const rawEncoded = bufferToBase64Url(Buffer.from(rawMime, 'utf8'));
      const draftBody: Record<string, unknown> = {
        message: {
          raw: rawEncoded,
          ...(threadId && isValidGmailId(threadId) ? { threadId } : {}),
        },
      };

      const isUpdate = Boolean(draftId && isValidGmailId(draftId));
      const draftRes = await gmailApiFetch(
        accessToken,
        isUpdate ? `/drafts/${encodeURIComponent(draftId)}` : '/drafts',
        {
          method: isUpdate ? 'PUT' : 'POST',
          body: draftBody,
          timeoutMs: 25000,
        }
      );

      if (!draftRes.ok) {
        return { ok: false, error: draftRes.errorMessage || 'Failed to save draft to Gmail.' };
      }

      return {
        ok: true,
        draftId: String(draftRes.data?.id || draftId),
        messageId: String(draftRes.data?.message?.id || ''),
        threadId: String(draftRes.data?.message?.threadId || threadId || ''),
      };
    }

    // ---- DELETE DRAFT ----
    if (action === 'deleteDraft') {
      const draftId = typeof data.draftId === 'string' ? data.draftId.trim() : '';
      if (!isValidGmailId(draftId)) {
        return { ok: false, error: 'Invalid draftId.' };
      }

      const delRes = await gmailApiFetch(accessToken, `/drafts/${encodeURIComponent(draftId)}`, {
        method: 'DELETE',
      });
      if (!delRes.ok) {
        return { ok: false, error: delRes.errorMessage || 'Failed to delete draft.' };
      }
      return { ok: true, draftId };
    }

    return {
      ok: false,
      error: `Unknown Gmail action "${action}".`,
    };
  }
);
