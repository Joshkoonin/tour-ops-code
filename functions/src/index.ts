import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const adminApp = getApps().length > 0 ? getApp() : initializeApp();
const db = getFirestore(adminApp);

const morningApiKey = defineSecret('MORNING_API_KEY');
const morningApiSecret = defineSecret('MORNING_API_SECRET');
const whatsappAccessToken = defineSecret('WHATSAPP_ACCESS_TOKEN');
const whatsappPhoneNumberId = defineSecret('WHATSAPP_PHONE_NUMBER_ID');

const MORNING_SANDBOX_OAUTH_URL = 'https://api.sandbox.morning.dev/idp/v1/oauth/token';
const MORNING_SANDBOX_API_BASE = 'https://sandbox.d.greeninvoice.co.il/api/v1';
const BOOTSTRAPPED_ADMIN_EMAIL = 'josh@pizazzisrael.com';

export interface MorningBusinessInfo {
  id?: string;
  name?: string;
  taxId?: string;
  currency?: string;
}

export interface MorningConnectionTestResult {
  connected: boolean;
  environment: 'sandbox' | 'production';
  verifiedAt: string;
  summary: string;
  guidance?: string;
  business?: MorningBusinessInfo | null;
  endpointUsed?: string;
}

function pickFirstString(...values: unknown[]): string | undefined {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function extractBusinessInfo(payload: unknown): MorningBusinessInfo | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  let candidate: Record<string, unknown> | null = null;
  const obj = payload as Record<string, unknown>;

  if (Array.isArray(payload)) {
    const first = payload.find((item) => item && typeof item === 'object');
    if (first) candidate = first as Record<string, unknown>;
  } else if (Array.isArray(obj.items) && obj.items.length > 0 && typeof obj.items[0] === 'object') {
    candidate = obj.items[0] as Record<string, unknown>;
  } else if (Array.isArray(obj.businesses) && obj.businesses.length > 0 && typeof obj.businesses[0] === 'object') {
    candidate = obj.businesses[0] as Record<string, unknown>;
  } else if (obj.business && typeof obj.business === 'object') {
    candidate = obj.business as Record<string, unknown>;
  } else {
    candidate = obj;
  }

  if (!candidate) return null;

  const id = pickFirstString(candidate.id, candidate.businessId);
  const name = pickFirstString(
    candidate.name,
    candidate.businessName,
    candidate.companyName,
    candidate.title,
    candidate.englishName,
    candidate.hebrewName
  );
  const taxId = pickFirstString(
    candidate.taxId,
    candidate.vatNumber,
    candidate.licensedDealerNumber,
    candidate.dealerNumber
  );
  const currency = pickFirstString(candidate.currency, candidate.defaultCurrency);

  if (!id && !name && !taxId && !currency) {
    return null;
  }

  return {
    ...(id ? { id } : {}),
    ...(name ? { name } : {}),
    ...(taxId ? { taxId } : {}),
    ...(currency ? { currency } : {}),
  };
}

function mapTokenFailureGuidance(
  status: number,
  env: 'sandbox' | 'production' = 'sandbox'
): { summary: string; guidance: string } {
  const envLabel = env === 'production' ? 'Morning Production' : 'Morning Sandbox';
  if (status === 400 || status === 401 || status === 403) {
    return {
      summary: `${envLabel} rejected the API credentials (HTTP ${status}).`,
      guidance:
        env === 'production'
          ? 'Check that MORNING_API_KEY and MORNING_API_SECRET match an active Production API Key in Green Invoice / Morning (Developer Tools), and MORNING_API_ENV is set to "production".'
          : 'Check that MORNING_API_KEY contains your Morning Sandbox Client ID and MORNING_API_SECRET contains the matching Sandbox Client Secret (production keys will not work in Sandbox), then redeploy.',
    };
  }
  if (status === 429) {
    return {
      summary: `${envLabel} rate-limited the authentication check (HTTP 429).`,
      guidance: 'Wait a minute and run the connection test again.',
    };
  }
  if (status >= 500) {
    return {
      summary: `${envLabel} authentication service returned an upstream server error (HTTP ${status}).`,
      guidance: `${envLabel} may be temporarily unavailable. Please try again shortly.`,
    };
  }
  return {
    summary: `${envLabel} authentication failed (HTTP ${status}).`,
    guidance: 'Verify MORNING_API_KEY and MORNING_API_SECRET in Firebase Secrets and try again.',
  };
}

function mapVerifyFailureGuidance(
  status: number,
  env: 'sandbox' | 'production' = 'sandbox'
): { summary: string; guidance: string } {
  const envLabel = env === 'production' ? 'Morning Production' : 'Morning Sandbox';
  if (status === 401 || status === 403) {
    return {
      summary: `OAuth token was issued, but ${envLabel} denied the read-only business check (HTTP ${status}).`,
      guidance:
        env === 'production'
          ? 'Verify your Green Invoice / Morning plan includes API access and that the API key belongs to your active IPCS Holdings Limited business.'
          : 'Verify your Morning Sandbox account has an active mock subscription/API access enabled under Developer Tools and that the API key belongs to an active Sandbox business.',
    };
  }
  if (status === 429) {
    return {
      summary: `${envLabel} rate-limited the read-only API verification request (HTTP 429).`,
      guidance: 'Wait a minute and run the connection test again.',
    };
  }
  if (status >= 500) {
    return {
      summary: `${envLabel} API returned an upstream server error (HTTP ${status}).`,
      guidance: `${envLabel} may be experiencing a temporary issue. Please try again shortly.`,
    };
  }
  return {
    summary: `${envLabel} read-only API check failed (HTTP ${status}).`,
    guidance: `Check your ${envLabel} business setup in Developer Tools and try again.`,
  };
}

async function verifyAuthorisedIpcsStaff(uid: string, tokenEmail: unknown, emailVerified: boolean): Promise<boolean> {
  const normalizedEmail = typeof tokenEmail === 'string' ? tokenEmail.trim().toLowerCase() : '';
  if (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL && emailVerified) {
    return true;
  }

  const [adminSnap, memberSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('approved_members').doc(uid).get(),
  ]);

  if (adminSnap.exists) {
    return true;
  }

  if (memberSnap.exists) {
    const data = memberSnap.data();
    return data?.status === 'approved';
  }

  return false;
}

export const testMorningConnection = onCall(
  {
    secrets: [morningApiKey, morningApiSecret],
    timeoutSeconds: 30,
  },
  async (request): Promise<MorningConnectionTestResult> => {
    if (!request.auth) {
      throw new HttpsError(
        'unauthenticated',
        'Please sign in with your authorised IPCS Google account to test the Morning connection.'
      );
    }

    const uid = request.auth.uid;
    const emailVerified = request.auth.token.email_verified === true;
    const isAuthorised = await verifyAuthorisedIpcsStaff(
      uid,
      request.auth.token.email,
      emailVerified
    );

    if (!isAuthorised) {
      logger.warn('Unauthorised Morning connection test attempt blocked', { uid });
      throw new HttpsError(
        'permission-denied',
        'Only approved IPCS staff members can run the Morning connection test.'
      );
    }

    const clientId = morningApiKey.value().trim();
    const clientSecret = morningApiSecret.value().trim();
    const urls = resolveMorningUrls();
    const envLabel = urls.env === 'production' ? 'Morning Production' : 'Morning Sandbox';

    if (!clientId || !clientSecret) {
      logger.warn('Morning connection test aborted: missing server secrets', { uid, env: urls.env });
      return {
        connected: false,
        environment: urls.env,
        verifiedAt: new Date().toISOString(),
        summary: `${envLabel} secrets are missing on the server.`,
        guidance:
          'Set both MORNING_API_KEY and MORNING_API_SECRET in Firebase Functions secrets and redeploy the function.',
        business: null,
      };
    }

    // Step 1: OAuth 2.0 Client Credentials token exchange
    let accessToken = '';
    try {
      const tokenResponse = await fetch(urls.oauthUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!tokenResponse.ok) {
        logger.warn('Morning OAuth token request failed', {
          uid,
          env: urls.env,
          status: tokenResponse.status,
        });
        const mapped = mapTokenFailureGuidance(tokenResponse.status, urls.env);
        return {
          connected: false,
          environment: urls.env,
          verifiedAt: new Date().toISOString(),
          summary: mapped.summary,
          guidance: mapped.guidance,
          business: null,
        };
      }

      const tokenJson = (await tokenResponse.json().catch(() => null)) as Record<string, unknown> | null;
      const rawToken = tokenJson?.accessToken ?? tokenJson?.access_token;
      if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
        logger.warn('Morning OAuth response omitted access token', { uid, env: urls.env });
        return {
          connected: false,
          environment: urls.env,
          verifiedAt: new Date().toISOString(),
          summary: `${envLabel} OAuth response did not include an access token.`,
          guidance:
            'Verify your Morning API key and secret are active OAuth 2.0 credentials from Morning Developer Tools.',
          business: null,
        };
      }
      accessToken = rawToken.trim();
    } catch {
      logger.warn('Network or timeout error reaching Morning OAuth endpoint', { uid, env: urls.env });
      return {
        connected: false,
        environment: urls.env,
        verifiedAt: new Date().toISOString(),
        summary: `Could not reach ${envLabel} OAuth server.`,
        guidance: 'Check outbound network connectivity or try again in a moment.',
        business: null,
      };
    }

    // Step 2: Read-only verification against Morning API
    const readOnlyChecks: Array<{
      label: string;
      url: string;
      method: 'GET' | 'POST';
      body?: string;
    }> = [
      {
        label: 'GET /businesses/me',
        url: `${urls.apiBase}/businesses/me`,
        method: 'GET',
      },
      {
        label: 'GET /businesses',
        url: `${urls.apiBase}/businesses`,
        method: 'GET',
      },
      {
        label: 'GET /users/me',
        url: `${urls.apiBase}/users/me`,
        method: 'GET',
      },
      {
        label: 'POST /documents/search',
        url: `${urls.apiBase}/documents/search`,
        method: 'POST',
        body: JSON.stringify({ page: 1, pageSize: 1 }),
      },
    ];

    let lastStatus = 0;

    for (const check of readOnlyChecks) {
      try {
        const res = await fetch(check.url, {
          method: check.method,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
            ...(check.body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(check.body ? { body: check.body } : {}),
          signal: AbortSignal.timeout(10000),
        });

        lastStatus = res.status;

        if (res.ok) {
          const payload = await res.json().catch(() => null);
          const business = extractBusinessInfo(payload);

          logger.info('Morning read-only connection test succeeded', {
            uid,
            env: urls.env,
            endpoint: check.label,
            hasBusinessName: Boolean(business?.name),
          });

          return {
            connected: true,
            environment: urls.env,
            verifiedAt: new Date().toISOString(),
            summary: business?.name
              ? `Connected to ${envLabel}: ${business.name}`
              : `Connected to ${envLabel} (OAuth token and read-only API check succeeded).`,
            guidance: business?.name
              ? 'Read-only verification succeeded. No invoices, payments, or emails were created.'
              : 'Read-only verification succeeded, though Morning did not return a business display name on this endpoint.',
            business,
            endpointUsed: check.label,
          };
        }

        // If endpoint is not available on this Morning API version, try next read-only check
        if (res.status === 404 || res.status === 405) {
          continue;
        }

        // Auth or server error on the verified endpoint
        logger.warn('Morning read-only verification returned error status', {
          uid,
          env: urls.env,
          endpoint: check.label,
          status: res.status,
        });
        const mapped = mapVerifyFailureGuidance(res.status, urls.env);
        return {
          connected: false,
          environment: urls.env,
          verifiedAt: new Date().toISOString(),
          summary: mapped.summary,
          guidance: mapped.guidance,
          business: null,
          endpointUsed: check.label,
        };
      } catch {
        logger.warn('Network or timeout error during Morning read-only check', {
          uid,
          env: urls.env,
          endpoint: check.label,
        });
        return {
          connected: false,
          environment: urls.env,
          verifiedAt: new Date().toISOString(),
          summary: `Could not reach ${envLabel} API during the read-only verification step.`,
          guidance: 'Try again in a moment or check Morning service status.',
          business: null,
          endpointUsed: check.label,
        };
      }
    }

    logger.warn('Morning read-only checks exhausted without 200 OK', {
      uid,
      env: urls.env,
      lastStatus,
    });
    return {
      connected: false,
      environment: urls.env,
      verifiedAt: new Date().toISOString(),
      summary: `OAuth token succeeded, but ${envLabel} business lookup returned HTTP ${lastStatus || 'unknown'}.`,
      guidance:
        'Check your Morning Developer Tools settings and verify the account has an active business profile.',
      business: null,
    };
  }
);

// ==========================================
// MORNING ACCOUNTING GATEWAY (IPCS HOLDINGS)
// ==========================================

const MORNING_PROD_OAUTH_URL = 'https://api.morning.co/idp/v1/oauth/token';
const MORNING_PROD_API_BASE = 'https://api.greeninvoice.co.il/api/v1';

type MorningEnvMode = 'sandbox' | 'production';
type MorningDocTypeCode = 305 | 400 | 320 | 330 | 300 | 10;

const ALLOWED_DOC_TYPES = new Set<MorningDocTypeCode>([305, 400, 320, 330, 300, 10]);

function resolveMorningUrls(): { env: MorningEnvMode; oauthUrl: string; apiBase: string } {
  const configured = (process.env.MORNING_API_ENV || '').trim().toLowerCase();
  if (configured === 'production') {
    return {
      env: 'production',
      oauthUrl: MORNING_PROD_OAUTH_URL,
      apiBase: MORNING_PROD_API_BASE,
    };
  }
  return {
    env: 'sandbox',
    oauthUrl: MORNING_SANDBOX_OAUTH_URL,
    apiBase: MORNING_SANDBOX_API_BASE,
  };
}

async function fetchMorningAccessToken(
  clientId: string,
  clientSecret: string,
  oauthUrl: string,
  env: MorningEnvMode
): Promise<{ ok: true; token: string } | { ok: false; status: number | null; summary: string; guidance: string }> {
  try {
    const tokenResponse = await fetch(oauthUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!tokenResponse.ok) {
      const mapped = mapTokenFailureGuidance(tokenResponse.status, env);
      return {
        ok: false,
        status: tokenResponse.status,
        summary: mapped.summary,
        guidance: mapped.guidance,
      };
    }

    const tokenJson = (await tokenResponse.json().catch(() => null)) as Record<string, unknown> | null;
    const rawToken = tokenJson?.accessToken ?? tokenJson?.access_token;
    if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
      return {
        ok: false,
        status: tokenResponse.status,
        summary: 'Morning OAuth response did not include an access token.',
        guidance: 'Confirm your Morning API Key and Secret are valid OAuth 2.0 credentials.',
      };
    }

    return { ok: true, token: rawToken.trim() };
  } catch {
    return {
      ok: false,
      status: null,
      summary: 'Could not reach Morning OAuth authentication endpoint.',
      guidance: 'Check outbound network connectivity or Morning service status and try again.',
    };
  }
}

function extractRawBusinessRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  if (Array.isArray(payload)) {
    const first = payload.find((item) => item && typeof item === 'object');
    return first ? (first as Record<string, unknown>) : null;
  }
  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.items) && obj.items.length > 0 && typeof obj.items[0] === 'object') {
    return obj.items[0] as Record<string, unknown>;
  }
  if (Array.isArray(obj.businesses) && obj.businesses.length > 0 && typeof obj.businesses[0] === 'object') {
    return obj.businesses[0] as Record<string, unknown>;
  }
  if (obj.business && typeof obj.business === 'object') {
    return obj.business as Record<string, unknown>;
  }
  return obj;
}

function inspectAllocationReadiness(rawBusiness: Record<string, unknown> | null): {
  allocationSupportVerified: boolean;
  allocationDetails: string;
} {
  if (!rawBusiness) {
    return {
      allocationSupportVerified: false,
      allocationDetails:
        'Business profile did not return Israel Tax Authority (SHAAM / מספר הקצאה) status. Verify SHAAM authorization in Morning Settings before live tax invoice issuing.',
    };
  }

  const nestedSettings =
    rawBusiness.settings && typeof rawBusiness.settings === 'object'
      ? (rawBusiness.settings as Record<string, unknown>)
      : null;
  const nestedTaxAuth =
    rawBusiness.taxAuthority && typeof rawBusiness.taxAuthority === 'object'
      ? (rawBusiness.taxAuthority as Record<string, unknown>)
      : null;
  const nestedShaam =
    rawBusiness.shaam && typeof rawBusiness.shaam === 'object'
      ? (rawBusiness.shaam as Record<string, unknown>)
      : null;

  const taxAuthorityConnected =
    rawBusiness.taxAuthorityConnected === true ||
    rawBusiness.shaamConnected === true ||
    rawBusiness.allocationEnabled === true ||
    rawBusiness.invoiceIsraelEnabled === true ||
    nestedSettings?.taxAuthorityConnected === true ||
    nestedSettings?.shaamConnected === true ||
    nestedSettings?.allocationEnabled === true ||
    nestedTaxAuth?.connected === true ||
    nestedTaxAuth?.active === true ||
    nestedShaam?.connected === true ||
    nestedShaam?.active === true;

  const hasTaxId = Boolean(
    pickFirstString(
      rawBusiness.taxId,
      rawBusiness.vatNumber,
      rawBusiness.licensedDealerNumber,
      rawBusiness.dealerNumber
    )
  );

  if (taxAuthorityConnected && hasTaxId) {
    return {
      allocationSupportVerified: true,
      allocationDetails:
        'Morning account reports Tax ID and Tax Authority (מספר הקצאה / חשבוניות ישראל) readiness active.',
    };
  }

  if (hasTaxId) {
    return {
      allocationSupportVerified: false,
      allocationDetails:
        'Business Tax ID was detected, but Morning API did not explicitly return an active SHAAM (מספר הקצאה) token flag on /businesses/me. If SHAAM authorization is active in Morning Settings, confirm it in the Verification tab.',
    };
  }

  return {
    allocationSupportVerified: false,
    allocationDetails:
      'Business Tax ID / SHAAM authorization could not be confirmed from Morning profile. Tax invoice live issuing stays locked until מספר הקצאה support is verified.',
  };
}

function buildMorningDocumentBody(input: Record<string, unknown>): {
  ok: true;
  body: Record<string, unknown>;
} | {
  ok: false;
  error: string;
} {
  const docType = Number(input.type) as MorningDocTypeCode;
  if (!ALLOWED_DOC_TYPES.has(docType)) {
    return { ok: false, error: `Unsupported Morning document type: ${String(input.type)}` };
  }

  const clientRaw = (input.client && typeof input.client === 'object'
    ? input.client
    : {}) as Record<string, unknown>;
  const clientName = typeof clientRaw.name === 'string' ? clientRaw.name.trim() : '';
  const morningClientId =
    typeof clientRaw.morningClientId === 'string' ? clientRaw.morningClientId.trim() : '';

  if (!clientName && !morningClientId) {
    return { ok: false, error: 'Customer name or Morning Customer ID is required.' };
  }

  const clientPayload: Record<string, unknown> = {};
  if (morningClientId) {
    clientPayload.id = morningClientId;
  }
  if (clientName) {
    clientPayload.name = clientName;
  }
  const taxId = typeof clientRaw.taxId === 'string' ? clientRaw.taxId.trim() : '';
  if (taxId) clientPayload.taxId = taxId;
  const email = typeof clientRaw.email === 'string' ? clientRaw.email.trim() : '';
  if (email) clientPayload.emails = [email];
  const phone = typeof clientRaw.phone === 'string' ? clientRaw.phone.trim() : '';
  if (phone) clientPayload.phone = phone;
  const address = typeof clientRaw.address === 'string' ? clientRaw.address.trim() : '';
  if (address) clientPayload.address = address;
  const city = typeof clientRaw.city === 'string' ? clientRaw.city.trim() : '';
  if (city) clientPayload.city = city;
  const country = typeof clientRaw.country === 'string' ? clientRaw.country.trim() : '';
  if (country) clientPayload.country = country;
  if (clientRaw.saveToMorning === true && !morningClientId) {
    clientPayload.add = true;
  }

  const currency = typeof input.currency === 'string' && input.currency.trim() ? input.currency.trim() : 'ILS';
  const lang = input.lang === 'en' ? 'en' : 'he';
  const date =
    typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : new Date().toISOString().split('T')[0];

  const payload: Record<string, unknown> = {
    type: docType,
    lang,
    currency,
    date,
    vatType: [0, 1, 2].includes(Number(input.vatType)) ? Number(input.vatType) : 0,
    client: clientPayload,
  };

  if (typeof input.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
    payload.dueDate = input.dueDate;
  }
  if (typeof input.description === 'string' && input.description.trim()) {
    payload.description = input.description.trim();
  }
  if (typeof input.remarks === 'string' && input.remarks.trim()) {
    payload.remarks = input.remarks.trim();
  }
  if (typeof input.footer === 'string' && input.footer.trim()) {
    payload.footer = input.footer.trim();
  }

  const linkedDocumentIds = Array.isArray(input.linkedDocumentIds)
    ? input.linkedDocumentIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  if (linkedDocumentIds.length > 0) {
    payload.linkedDocumentIds = linkedDocumentIds;
  }

  if (docType === 330 && linkedDocumentIds.length === 0) {
    return {
      ok: false,
      error: 'חשבונית זיכוי (330) requires selecting or linking the original Morning document.',
    };
  }

  // Receipt (400) uses payment[] only; all other document types require income[]
  if (docType !== 400) {
    const rawIncome = Array.isArray(input.income) ? input.income : [];
    const income = rawIncome
      .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
      .map((row) => ({
        description: typeof row.description === 'string' ? row.description.trim() : '',
        quantity: Number(row.quantity) || 0,
        price: Number(row.price) || 0,
        currency,
        vatType: [0, 1, 2].includes(Number(row.vatType)) ? Number(row.vatType) : payload.vatType,
        ...(typeof row.catalogNum === 'string' && row.catalogNum.trim()
          ? { catalogNum: row.catalogNum.trim() }
          : {}),
      }))
      .filter((row) => row.description.length > 0 && row.quantity > 0 && row.price > 0);

    if (income.length === 0) {
      return {
        ok: false,
        error: 'At least one valid line item with description, quantity > 0, and unit price > 0 is required.',
      };
    }
    payload.income = income;
  }

  // Receipt (400) and Tax Invoice / Receipt (320) require payment[] lines
  if (docType === 400 || docType === 320) {
    const rawPayment = Array.isArray(input.payment) ? input.payment : [];
    const payment = rawPayment
      .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
      .map((row) => {
        const method = Number(row.type);
        const mapped: Record<string, unknown> = {
          date:
            typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)
              ? row.date
              : date,
          type: [1, 2, 3, 4, 10].includes(method) ? method : 4,
          price: Number(row.price) || 0,
          currency:
            typeof row.currency === 'string' && row.currency.trim() ? row.currency.trim() : currency,
        };
        if (typeof row.bankName === 'string' && row.bankName.trim()) mapped.bankName = row.bankName.trim();
        if (typeof row.bankBranch === 'string' && row.bankBranch.trim()) mapped.bankBranch = row.bankBranch.trim();
        if (typeof row.bankAccount === 'string' && row.bankAccount.trim()) mapped.bankAccount = row.bankAccount.trim();
        if (typeof row.chequeNum === 'string' && row.chequeNum.trim()) mapped.chequeNum = row.chequeNum.trim();
        if (typeof row.cardLast4 === 'string' && row.cardLast4.trim()) mapped.cardNum = row.cardLast4.trim();
        if (typeof row.reference === 'string' && row.reference.trim()) mapped.transactionId = row.reference.trim();
        return mapped;
      })
      .filter((row) => Number(row.price) > 0);

    if (payment.length === 0) {
      return {
        ok: false,
        error: 'At least one payment entry already received with amount > 0 is required for this document type.',
      };
    }
    payload.payment = payment;
  }

  return { ok: true, body: payload };
}

export const morningAccountingAction = onCall(
  {
    secrets: [morningApiKey, morningApiSecret],
    timeoutSeconds: 30,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        'unauthenticated',
        'Sign in with your authorised IPCS Google account to access Morning accounting.'
      );
    }

    const uid = request.auth.uid;
    const emailVerified = request.auth.token.email_verified === true;
    const isAuthorised = await verifyAuthorisedIpcsStaff(
      uid,
      request.auth.token.email,
      emailVerified
    );

    if (!isAuthorised) {
      logger.warn('Unauthorised Morning accounting action blocked', { uid });
      throw new HttpsError(
        'permission-denied',
        'Only approved IPCS staff members can perform Morning accounting operations.'
      );
    }

    const data = (request.data && typeof request.data === 'object'
      ? request.data
      : {}) as Record<string, unknown>;
    const action = typeof data.action === 'string' ? data.action : '';

    const clientId = morningApiKey.value().trim();
    const clientSecret = morningApiSecret.value().trim();
    const urls = resolveMorningUrls();

    if (!clientId || !clientSecret) {
      return {
        ok: false,
        environment: urls.env,
        error: 'MORNING_API_KEY and MORNING_API_SECRET are not configured in Firebase Secrets.',
        guidance: 'Configure both secrets on Firebase Functions before verifying or calling Morning.',
      };
    }

    const tokenResult = await fetchMorningAccessToken(
      clientId,
      clientSecret,
      urls.oauthUrl,
      urls.env
    );
    if (!tokenResult.ok) {
      return {
        ok: false,
        environment: urls.env,
        error: tokenResult.summary,
        guidance: tokenResult.guidance,
      };
    }

    const accessToken = tokenResult.token;
    const authHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };

    if (action === 'verifyAccountAndWorkflows') {
      let business: MorningBusinessInfo | null = null;
      let rawBusiness: Record<string, unknown> | null = null;

      for (const path of ['/businesses/me', '/businesses', '/users/me']) {
        try {
          const res = await fetch(`${urls.apiBase}${path}`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) {
            const payload = await res.json().catch(() => null);
            rawBusiness = extractRawBusinessRecord(payload);
            business = extractBusinessInfo(payload);
            break;
          }
        } catch {
          // continue probing read-only profile endpoints
        }
      }

      let clientsSearchVerified = false;
      try {
        const cRes = await fetch(`${urls.apiBase}/clients/search`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ page: 1, pageSize: 1 }),
          signal: AbortSignal.timeout(8000),
        });
        clientsSearchVerified = cRes.ok;
      } catch {
        clientsSearchVerified = false;
      }

      let documentsSearchVerified = false;
      try {
        const dRes = await fetch(`${urls.apiBase}/documents/search`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ page: 1, pageSize: 1 }),
          signal: AbortSignal.timeout(8000),
        });
        documentsSearchVerified = dRes.ok;
      } catch {
        documentsSearchVerified = false;
      }

      // Non-issuing preview probes across document types (POST /documents/preview never issues or saves a document)
      const todayStr = new Date().toISOString().split('T')[0];
      const previewProbes: Array<{ code: MorningDocTypeCode; body: Record<string, unknown> }> = [
        {
          code: 305,
          body: {
            type: 305,
            lang: 'he',
            currency: 'ILS',
            date: todayStr,
            vatType: 0,
            client: { name: 'IPCS Preview Check', country: 'IL' },
            income: [{ description: 'Verification check', quantity: 1, price: 100, currency: 'ILS', vatType: 0 }],
          },
        },
        {
          code: 400,
          body: {
            type: 400,
            lang: 'he',
            currency: 'ILS',
            date: todayStr,
            vatType: 0,
            client: { name: 'IPCS Preview Check', country: 'IL' },
            payment: [{ date: todayStr, type: 4, price: 100, currency: 'ILS' }],
          },
        },
        {
          code: 320,
          body: {
            type: 320,
            lang: 'he',
            currency: 'ILS',
            date: todayStr,
            vatType: 1,
            client: { name: 'IPCS Preview Check', country: 'IL' },
            income: [{ description: 'Verification check', quantity: 1, price: 100, currency: 'ILS', vatType: 1 }],
            payment: [{ date: todayStr, type: 4, price: 100, currency: 'ILS' }],
          },
        },
        {
          code: 300,
          body: {
            type: 300,
            lang: 'he',
            currency: 'ILS',
            date: todayStr,
            vatType: 0,
            client: { name: 'IPCS Preview Check', country: 'IL' },
            income: [{ description: 'Verification check', quantity: 1, price: 100, currency: 'ILS', vatType: 0 }],
          },
        },
        {
          code: 10,
          body: {
            type: 10,
            lang: 'he',
            currency: 'ILS',
            date: todayStr,
            vatType: 0,
            client: { name: 'IPCS Preview Check', country: 'IL' },
            income: [{ description: 'Verification check', quantity: 1, price: 100, currency: 'ILS', vatType: 0 }],
          },
        },
      ];

      const probeResults = await Promise.all(
        previewProbes.map(async (probe) => {
          try {
            const pRes = await fetch(`${urls.apiBase}/documents/preview`, {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify(probe.body),
              signal: AbortSignal.timeout(8000),
            });
            return { code: probe.code, ok: pRes.ok, status: pRes.status };
          } catch {
            return { code: probe.code, ok: false, status: 0 };
          }
        })
      );

      const passedPreviewCodes = probeResults.filter((r) => r.ok).map((r) => r.code);
      const previewEndpointVerified = passedPreviewCodes.length > 0;
      const coreWorkflowEndpointsVerified =
        previewEndpointVerified || (clientsSearchVerified && documentsSearchVerified);

      const allocationCheck = inspectAllocationReadiness(rawBusiness);
      const connectionVerified = Boolean(business || clientsSearchVerified || documentsSearchVerified);
      const liveIssuingUnlocked = connectionVerified && coreWorkflowEndpointsVerified;
      const envLabel = urls.env === 'production' ? 'Morning Production' : 'Morning Sandbox';

      const nonTaxCodes: MorningDocTypeCode[] = previewEndpointVerified
        ? passedPreviewCodes.filter((code) => code === 400 || code === 300 || code === 10)
        : coreWorkflowEndpointsVerified
        ? [400, 300, 10]
        : [];
      const taxCodes: MorningDocTypeCode[] =
        liveIssuingUnlocked && allocationCheck.allocationSupportVerified ? [305, 320, 330] : [];

      const verifiedDocumentTypes: MorningDocTypeCode[] = Array.from(
        new Set<MorningDocTypeCode>([...nonTaxCodes, ...taxCodes])
      );

      const firstProbeFailure = probeResults.find((r) => !r.ok);
      const previewNote =
        !previewEndpointVerified && coreWorkflowEndpointsVerified
          ? ` (Note: /documents/preview returned HTTP ${firstProbeFailure?.status || 'error'}; TourOps structured preview will be used.)`
          : '';

      return {
        ok: true,
        environment: urls.env,
        verifiedAt: new Date().toISOString(),
        connectionVerified,
        business,
        clientsSearchVerified,
        documentsSearchVerified,
        previewEndpointVerified,
        allocationSupportVerified: allocationCheck.allocationSupportVerified,
        allocationDetails: allocationCheck.allocationDetails,
        verifiedDocumentTypes,
        liveIssuingUnlocked,
        summary: connectionVerified
          ? `${envLabel} connected for ${business?.name || 'IPCS account'}.`
          : 'OAuth token succeeded, but account capability endpoints did not respond.',
        guidance: !liveIssuingUnlocked
          ? 'OAuth succeeded, but workflow endpoints (/clients/search, /documents/search, /documents/preview) did not return OK. Check your Morning API permissions and plan.'
          : allocationCheck.allocationSupportVerified
          ? `Connection, workflows, and Tax Authority (מספר הקצאה) readiness verified.${previewNote}`
          : `Connection verified. Receipts (400), Proforma (300), and Quotes (10) are ready live; Tax Invoices (305, 320, 330) unlock once you confirm SHAAM / מספר הקצאה readiness.${previewNote}`,
      };
    }

    if (action === 'searchClients') {
      const searchQuery = typeof data.query === 'string' ? data.query.trim() : '';
      try {
        const res = await fetch(`${urls.apiBase}/clients/search`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...(searchQuery ? { name: searchQuery } : {}),
            active: true,
            page: 1,
            pageSize: 25,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) {
          return {
            ok: false,
            environment: urls.env,
            error: `Morning client search failed (HTTP ${res.status}).`,
          };
        }
        const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const items = Array.isArray(json?.items) ? json.items : [];
        const clients = items
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            id: typeof item.id === 'string' ? item.id : '',
            name: typeof item.name === 'string' ? item.name : 'Unnamed Customer',
            taxId: pickFirstString(item.taxId, item.vatNumber),
            emails: Array.isArray(item.emails)
              ? item.emails.filter((e): e is string => typeof e === 'string')
              : [],
            phone: pickFirstString(item.phone, item.mobile),
            address: pickFirstString(item.address),
            city: pickFirstString(item.city),
            country: pickFirstString(item.country),
            active: item.active !== false,
          }))
          .filter((c) => c.id.length > 0);
        return { ok: true, environment: urls.env, clients };
      } catch {
        return {
          ok: false,
          environment: urls.env,
          error: 'Could not reach Morning client search endpoint.',
        };
      }
    }

    if (action === 'searchDocuments') {
      const typesFilter = Array.isArray(data.types)
        ? data.types.map((t) => Number(t)).filter((n) => Number.isFinite(n))
        : undefined;
      try {
        const res = await fetch(`${urls.apiBase}/documents/search`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            page: 1,
            pageSize: 25,
            ...(typesFilter && typesFilter.length > 0 ? { type: typesFilter } : {}),
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) {
          return {
            ok: false,
            environment: urls.env,
            error: `Morning document search failed (HTTP ${res.status}).`,
          };
        }
        const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const items = Array.isArray(json?.items) ? json.items : [];
        const documents = items
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => {
            const clientObj =
              item.client && typeof item.client === 'object'
                ? (item.client as Record<string, unknown>)
                : null;
            const urlObj =
              item.url && typeof item.url === 'object'
                ? (item.url as Record<string, unknown>)
                : null;
            return {
              id: typeof item.id === 'string' ? item.id : '',
              number: pickFirstString(item.number) || '',
              type: Number(item.type) || 0,
              documentDate: pickFirstString(item.documentDate, item.date) || '',
              amount: Number(item.amount) || 0,
              currency: pickFirstString(item.currency) || 'ILS',
              clientName: clientObj ? pickFirstString(clientObj.name) : undefined,
              clientTaxId: clientObj ? pickFirstString(clientObj.taxId) : undefined,
              pdfUrl: urlObj
                ? pickFirstString(urlObj.origin, urlObj.he, urlObj.en, urlObj.view)
                : undefined,
              allocationNumber: pickFirstString(item.allocationNumber, item.taxAllocationNumber),
              status: item.status as number | string | undefined,
            };
          })
          .filter((d) => d.id.length > 0);
        return { ok: true, environment: urls.env, documents };
      } catch {
        return {
          ok: false,
          environment: urls.env,
          error: 'Could not reach Morning document search endpoint.',
        };
      }
    }

    if (action === 'previewDocument') {
      const draft = (data.document && typeof data.document === 'object'
        ? data.document
        : {}) as Record<string, unknown>;
      const built = buildMorningDocumentBody(draft);
      if (!built.ok) {
        return { ok: false, environment: urls.env, error: built.error };
      }

      try {
        const res = await fetch(`${urls.apiBase}/documents/preview`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(built.body),
          signal: AbortSignal.timeout(12000),
        });

        const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok) {
          return {
            ok: false,
            environment: urls.env,
            error:
              pickFirstString(payload?.errorMessage, payload?.message) ||
              `Morning preview failed (HTTP ${res.status}).`,
          };
        }

        const urlObj =
          payload?.url && typeof payload.url === 'object'
            ? (payload.url as Record<string, unknown>)
            : null;
        const previewPdfUrl = urlObj
          ? pickFirstString(urlObj.origin, urlObj.he, urlObj.en, urlObj.view)
          : pickFirstString(payload?.url, payload?.pdfUrl);
        const previewBase64Pdf = pickFirstString(payload?.file, payload?.pdfBase64, payload?.content);

        return {
          ok: true,
          environment: urls.env,
          previewPdfUrl,
          previewBase64Pdf,
        };
      } catch {
        return {
          ok: false,
          environment: urls.env,
          error: 'Could not reach Morning document preview endpoint.',
        };
      }
    }

    if (action === 'issueDocument') {
      if (data.confirmIssue !== true) {
        return {
          ok: false,
          environment: urls.env,
          error: 'Explicit user confirmation is required before issuing an official Morning document.',
        };
      }

      const draft = (data.document && typeof data.document === 'object'
        ? data.document
        : {}) as Record<string, unknown>;
      const built = buildMorningDocumentBody(draft);
      if (!built.ok) {
        return { ok: false, environment: urls.env, error: built.error };
      }

      const docType = Number(built.body.type) as MorningDocTypeCode;
      const requiresAllocationCheck = docType === 305 || docType === 320 || docType === 330;
      if (requiresAllocationCheck && data.allocationVerified !== true) {
        return {
          ok: false,
          environment: urls.env,
          error:
            'מספר הקצאה support must be verified on the Morning account before issuing live tax invoices.',
        };
      }

      try {
        const res = await fetch(`${urls.apiBase}/documents`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(built.body),
          signal: AbortSignal.timeout(15000),
        });

        const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok) {
          return {
            ok: false,
            environment: urls.env,
            error:
              pickFirstString(payload?.errorMessage, payload?.message) ||
              `Morning document creation failed (HTTP ${res.status}).`,
          };
        }

        const urlObj =
          payload?.url && typeof payload.url === 'object'
            ? (payload.url as Record<string, unknown>)
            : null;
        const officialMorningId = pickFirstString(payload?.id);
        const officialNumber = pickFirstString(payload?.number);
        const pdfUrl = urlObj
          ? pickFirstString(urlObj.origin, urlObj.he, urlObj.en, urlObj.view)
          : pickFirstString(payload?.pdfUrl);
        const originalPdfUrl = urlObj ? pickFirstString(urlObj.origin) : undefined;
        const allocationNumber = pickFirstString(
          payload?.allocationNumber,
          payload?.taxAllocationNumber
        );

        logger.info('Official Morning document issued', {
          uid,
          docType,
          hasOfficialId: Boolean(officialMorningId),
          hasOfficialNumber: Boolean(officialNumber),
        });

        return {
          ok: true,
          environment: urls.env,
          officialMorningId,
          officialNumber,
          pdfUrl,
          originalPdfUrl,
          allocationNumber,
          issuedAt: new Date().toISOString(),
        };
      } catch {
        return {
          ok: false,
          environment: urls.env,
          error: 'Could not reach Morning document issuing endpoint.',
        };
      }
    }

    return {
      ok: false,
      environment: urls.env,
      error: `Unknown Morning accounting action "${action}".`,
    };
  }
);

// ==========================================
// AUTOMATED DAY-PRIOR SUPPLIER WHATSAPP
// ==========================================

interface WhatsAppAutomationDoc {
  enabled: boolean;
  testMode: boolean;
  testPhoneNumber: string;
  sendHourIsrael: number;
  templateMode: 'custom_template' | 'hello_world';
  templateName: string;
  templateLang: string;
}

function getDefaultWhatsAppSettings(): WhatsAppAutomationDoc {
  return {
    enabled: false,
    testMode: true,
    testPhoneNumber: '972532798437',
    sendHourIsrael: 9,
    templateMode: 'custom_template',
    templateName: 'supplier_booking_reminder_24h',
    templateLang: 'en_US',
  };
}

function normalizePhoneToE164Digits(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Convert Israeli local format (05X... or 02/03/04/08/09...) into 972...
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    digits = `972${digits.slice(1)}`;
  }
  if (digits.length < 8 || digits.length > 15) {
    return '';
  }
  return digits;
}

function sanitizeTemplateParam(val: unknown, fallback = 'N/A'): string {
  if (typeof val !== 'string') return fallback;
  // Meta Cloud API prohibits newlines, tabs, and >4 consecutive spaces in template parameters
  const cleaned = val
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 240);
}

function getJerusalemClock(): { todayStr: string; tomorrowStr: string; hour: number } {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const hourFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    hour12: false,
  });

  const todayStr = dateFmt.format(now);
  const tomorrowDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStr = dateFmt.format(tomorrowDate);
  const parsedHour = Number(hourFmt.format(now));
  const hour = Number.isFinite(parsedHour) ? parsedHour % 24 : 9;

  return { todayStr, tomorrowStr, hour };
}

async function sendMetaWhatsAppTemplate(params: {
  accessToken: string;
  phoneNumberId: string;
  toDigits: string;
  templateMode: 'custom_template' | 'hello_world';
  templateName: string;
  templateLang: string;
  bodyVariables: string[];
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneNumberId)}/messages`;

  const templatePayload =
    params.templateMode === 'hello_world'
      ? {
          name: 'hello_world',
          language: { code: 'en_US' },
        }
      : {
          name: params.templateName || 'supplier_booking_reminder_24h',
          language: { code: params.templateLang || 'en_US' },
          components: [
            {
              type: 'body',
              parameters: params.bodyVariables.map((text) => ({
                type: 'text',
                text: sanitizeTemplateParam(text),
              })),
            },
          ],
        };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.toDigits,
        type: 'template',
        template: templatePayload,
      }),
      signal: AbortSignal.timeout(12000),
    });

    const json = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (!res.ok) {
      const apiMsg =
        json?.error?.error_user_msg ||
        json?.error?.message ||
        `Meta WhatsApp API error (HTTP ${res.status}).`;
      const apiCode = json?.error?.code ? ` [Code ${json.error.code}]` : '';
      return {
        ok: false,
        error: `${apiMsg}${apiCode}`,
      };
    }

    const messageId =
      Array.isArray(json?.messages) && typeof json.messages[0]?.id === 'string'
        ? json.messages[0].id
        : 'sent';
    return { ok: true, messageId };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Network error calling Meta WhatsApp Cloud API.',
    };
  }
}

async function loadWhatsAppAutomationSettings(): Promise<WhatsAppAutomationDoc> {
  const defaults = getDefaultWhatsAppSettings();
  try {
    const snap = await db.collection('workspace_settings').doc('whatsapp_automation').get();
    if (!snap.exists) return defaults;
    const raw = snap.data() || {};
    return {
      enabled: raw.enabled === true,
      testMode: raw.testMode !== false,
      testPhoneNumber: normalizePhoneToE164Digits(raw.testPhoneNumber) || defaults.testPhoneNumber,
      sendHourIsrael:
        typeof raw.sendHourIsrael === 'number' && raw.sendHourIsrael >= 0 && raw.sendHourIsrael <= 23
          ? raw.sendHourIsrael
          : defaults.sendHourIsrael,
      templateMode: raw.templateMode === 'hello_world' ? 'hello_world' : 'custom_template',
      templateName:
        typeof raw.templateName === 'string' && raw.templateName.trim()
          ? raw.templateName.trim()
          : defaults.templateName,
      templateLang:
        typeof raw.templateLang === 'string' && raw.templateLang.trim()
          ? raw.templateLang.trim()
          : defaults.templateLang,
    };
  } catch {
    return defaults;
  }
}

async function runDayPriorWhatsAppDispatch(options: {
  forceIgnoreHour: boolean;
  accessToken: string;
  phoneNumberId: string;
}): Promise<{
  ok: boolean;
  skippedReason?: string;
  tomorrowStr: string;
  testMode: boolean;
  checkedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  details: Array<{ bookingId: string; supplierName: string; phone: string; status: 'sent' | 'failed' | 'skipped'; message: string }>;
}> {
  const { tomorrowStr, hour } = getJerusalemClock();
  const settings = await loadWhatsAppAutomationSettings();

  if (!options.forceIgnoreHour) {
    if (!settings.enabled) {
      return {
        ok: true,
        skippedReason: 'Automation is currently paused in workspace_settings/whatsapp_automation.',
        tomorrowStr,
        testMode: settings.testMode,
        checkedCount: 0,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        details: [],
      };
    }
    if (hour < settings.sendHourIsrael) {
      return {
        ok: true,
        skippedReason: `Waiting for configured Israel send hour (${String(settings.sendHourIsrael).padStart(2, '0')}:00); current hour is ${String(hour).padStart(2, '0')}:00.`,
        tomorrowStr,
        testMode: settings.testMode,
        checkedCount: 0,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        details: [],
      };
    }
  }

  const sanitizeIdPart = (raw: unknown): string =>
    String(raw || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_');

  const [bookingsSnap, itinerariesSnap] = await Promise.all([
    db.collection('supplier_bookings').where('date', '==', tomorrowStr).get(),
    db.collection('itineraries').get(),
  ]);

  const tripsById = new Map<string, Record<string, any>>();
  for (const tripDoc of itinerariesSnap.docs) {
    tripsById.set(tripDoc.id, tripDoc.data());
  }

  interface DispatchCandidate {
    id: string;
    data: Record<string, any>;
    ref: FirebaseFirestore.DocumentReference;
  }

  const candidateMap = new Map<string, DispatchCandidate>();
  const coveredActivityKeys = new Set<string>();
  const coveredSupplierTripKeys = new Set<string>();

  for (const docSnap of bookingsSnap.docs) {
    const data = docSnap.data();
    candidateMap.set(docSnap.id, {
      id: docSnap.id,
      data,
      ref: docSnap.ref,
    });
    if (data.tripId && data.sourceActivityId) {
      coveredActivityKeys.add(`${data.tripId}::${data.sourceActivityId}`);
    }
    if (data.tripId && data.supplierId && data.serviceDescription) {
      coveredSupplierTripKeys.add(`${data.tripId}::${data.supplierId}::${data.serviceDescription}`);
    }
  }

  // Also automatically discover suppliers entered directly in the Itinerary Builder
  for (const tripDoc of itinerariesSnap.docs) {
    const trip = tripDoc.data();
    if (!trip || trip.status === 'Cancelled') continue;
    const tripId = tripDoc.id;
    const tripSupplierDaySet = new Set<string>();

    const days = Array.isArray(trip.days) ? trip.days : [];
    for (const day of days) {
      if (!day || day.date !== tomorrowStr) continue;
      const activities = Array.isArray(day.activities) ? day.activities : [];
      for (const act of activities) {
        if (!act || !act.supplierId) continue;
        tripSupplierDaySet.add(String(act.supplierId));

        const actId = String(act.id || '');
        const actTitle = String(act.title || 'Itinerary Supplier Service').slice(0, 1000);
        const detId = `itn-${sanitizeIdPart(tripId)}-${sanitizeIdPart(actId)}`.slice(0, 128);

        if (
          candidateMap.has(detId) ||
          (actId && coveredActivityKeys.has(`${tripId}::${actId}`)) ||
          coveredSupplierTripKeys.has(`${tripId}::${act.supplierId}::${actTitle}`)
        ) {
          continue;
        }

        const actBookingStatus = String(act.bookingStatus || '').toLowerCase();
        const derivedStatus =
          actBookingStatus === 'booking requested' ? 'Requested' : 'Confirmed';

        const autoBooking: Record<string, any> = {
          id: detId,
          supplierId: String(act.supplierId),
          tripId,
          serviceDescription: actTitle,
          date: tomorrowStr,
          ...(act.startTime ? { startTime: String(act.startTime) } : {}),
          ...(act.endTime ? { endTime: String(act.endTime) } : {}),
          guestsCount: Number(trip.partySize) || 2,
          status: derivedStatus,
          cost: Number(act.ourCost ?? act.costEstimate ?? 0) || 0,
          currency: String(act.currency || trip.currency || 'USD'),
          notes: `Auto-scheduled from itinerary ${trip.code || tripId} (Day ${day.dayNumber || ''}).`,
          autoRemindersEnabled: true,
          whatsappReminderStatus: 'Scheduled',
          emailReminderStatus: 'Scheduled',
          sourceActivityId: actId,
          sourceType: 'activity',
          sourceItineraryCode: String(trip.code || ''),
        };

        const ref = db.collection('supplier_bookings').doc(detId);
        await ref.set(autoBooking, { merge: true }).catch(() => {});
        candidateMap.set(detId, { id: detId, data: autoBooking, ref });
        if (actId) coveredActivityKeys.add(`${tripId}::${actId}`);
        coveredSupplierTripKeys.add(`${tripId}::${act.supplierId}::${actTitle}`);
      }
    }

    // Whole-tour suppliers entered under General Projected Costs (day 1 = trip.startDate)
    if (trip.startDate === tomorrowStr && Array.isArray(trip.generalProjectedCosts)) {
      for (const item of trip.generalProjectedCosts) {
        if (!item || !item.supplierId) continue;
        if (tripSupplierDaySet.has(String(item.supplierId))) continue;

        const itemId = String(item.id || '');
        const itemTitle = String(item.title || 'Tour-Wide Supplier Service').slice(0, 1000);
        const detId = `itn-gpc-${sanitizeIdPart(tripId)}-${sanitizeIdPart(itemId)}`.slice(0, 128);

        if (
          candidateMap.has(detId) ||
          (itemId && coveredActivityKeys.has(`${tripId}::${itemId}`)) ||
          coveredSupplierTripKeys.has(`${tripId}::${item.supplierId}::${itemTitle}`)
        ) {
          continue;
        }

        const autoBooking: Record<string, any> = {
          id: detId,
          supplierId: String(item.supplierId),
          tripId,
          serviceDescription: itemTitle,
          date: tomorrowStr,
          guestsCount: Number(trip.partySize) || 2,
          status: 'Confirmed',
          cost: Number(item.estimatedAmount ?? item.costEstimate ?? 0) || 0,
          currency: String(item.currency || trip.currency || 'USD'),
          notes: `Auto-scheduled from itinerary ${trip.code || tripId} (Tour-Wide Supplier).`,
          autoRemindersEnabled: true,
          whatsappReminderStatus: 'Scheduled',
          emailReminderStatus: 'Scheduled',
          sourceActivityId: itemId,
          sourceType: 'general_cost',
          sourceItineraryCode: String(trip.code || ''),
        };

        const ref = db.collection('supplier_bookings').doc(detId);
        await ref.set(autoBooking, { merge: true }).catch(() => {});
        candidateMap.set(detId, { id: detId, data: autoBooking, ref });
        tripSupplierDaySet.add(String(item.supplierId));
      }
    }

    // Dedicated Tour Guide appointed on itinerary starting tomorrow
    if (
      trip.startDate === tomorrowStr &&
      typeof trip.guideSupplierId === 'string' &&
      trip.guideSupplierId.trim() &&
      !tripSupplierDaySet.has(trip.guideSupplierId.trim())
    ) {
      const gSupId = trip.guideSupplierId.trim();
      const detId = `itn-guide-${sanitizeIdPart(tripId)}`.slice(0, 128);
      if (!candidateMap.has(detId)) {
        const spanLabel =
          trip.endDate && trip.endDate >= trip.startDate
            ? `${trip.startDate} to ${trip.endDate}`
            : trip.startDate;
        const autoBooking: Record<string, any> = {
          id: detId,
          supplierId: gSupId,
          tripId,
          serviceDescription: `Dedicated Tour Guide (${spanLabel}): ${trip.tourName || trip.title || 'Private Tour'}`.slice(0, 1000),
          date: tomorrowStr,
          guestsCount: Number(trip.partySize) || 2,
          status: 'Confirmed',
          cost: 0,
          currency: String(trip.currency || 'USD'),
          notes: `Auto-scheduled dedicated guide for itinerary ${trip.code || tripId} (${spanLabel}).`,
          autoRemindersEnabled: true,
          whatsappReminderStatus: 'Scheduled',
          emailReminderStatus: 'Scheduled',
          sourceActivityId: `guide-${tripId}`,
          sourceType: 'tour_guide',
          sourceItineraryCode: String(trip.code || ''),
        };

        const ref = db.collection('supplier_bookings').doc(detId);
        await ref.set(autoBooking, { merge: true }).catch(() => {});
        candidateMap.set(detId, { id: detId, data: autoBooking, ref });
        tripSupplierDaySet.add(gSupId);
      }
    }
  }

  const allCandidates = Array.from(candidateMap.values());

  if (allCandidates.length === 0) {
    const summary = `No supplier bookings or itinerary supplier assignments scheduled for ${tomorrowStr}.`;
    await db
      .collection('workspace_settings')
      .doc('whatsapp_automation')
      .set(
        {
          id: 'whatsapp_automation',
          lastRunAt: new Date().toISOString(),
          lastRunSummary: summary,
          lastRunSentCount: 0,
          lastRunFailedCount: 0,
        },
        { merge: true }
      )
      .catch(() => {});
    return {
      ok: true,
      tomorrowStr,
      testMode: settings.testMode,
      checkedCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      details: [],
    };
  }

  const eligibleDocs = allCandidates.filter((item) => {
    const data = item.data;
    if (data.status === 'Cancelled') return false;
    const parentTrip = data.tripId ? tripsById.get(String(data.tripId)) : null;
    if (parentTrip?.status === 'Cancelled') return false;

    const isItineraryLinked =
      item.id.startsWith('itn-') ||
      Boolean(data.sourceActivityId) ||
      data.sourceType === 'activity' ||
      data.sourceType === 'general_cost' ||
      data.sourceType === 'tour_guide';

    if (isItineraryLinked) return true;

    return (
      data.status === 'Confirmed' ||
      data.status === 'Voucher Issued' ||
      data.status === 'Paid'
    );
  });

  const details: Array<{
    bookingId: string;
    supplierName: string;
    phone: string;
    status: 'sent' | 'failed' | 'skipped';
    message: string;
  }> = [];

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const bookingDoc of eligibleDocs) {
    const booking = bookingDoc.data;
    const bookingId = bookingDoc.id;

    if (booking.autoRemindersEnabled === false || booking.whatsappReminderStatus === 'Disabled') {
      skippedCount += 1;
      details.push({
        bookingId,
        supplierName: String(booking.supplierId || 'Supplier'),
        phone: '',
        status: 'skipped',
        message: 'Auto-reminders disabled on booking.',
      });
      continue;
    }

    if (!settings.testMode && booking.whatsappReminderStatus === 'Sent') {
      skippedCount += 1;
      details.push({
        bookingId,
        supplierName: String(booking.supplierId || 'Supplier'),
        phone: '',
        status: 'skipped',
        message: 'Already sent to supplier.',
      });
      continue;
    }

    if (settings.testMode && !options.forceIgnoreHour && booking.whatsappLastTestDate === tomorrowStr) {
      skippedCount += 1;
      details.push({
        bookingId,
        supplierName: String(booking.supplierId || 'Supplier'),
        phone: settings.testPhoneNumber,
        status: 'skipped',
        message: 'Test message already sent today for this booking.',
      });
      continue;
    }

    const supSnap = booking.supplierId
      ? await db.collection('suppliers').doc(String(booking.supplierId)).get()
      : null;

    const supplier = supSnap && supSnap.exists ? supSnap.data() : null;
    const trip = booking.tripId ? tripsById.get(String(booking.tripId)) || null : null;
    const supplierName = pickFirstString(supplier?.name, booking.serviceDescription, booking.supplierId) || 'Partner';
    const contactName = pickFirstString(supplier?.contactPerson, supplier?.name) || 'Partner';

    const targetPhone = settings.testMode
      ? normalizePhoneToE164Digits(settings.testPhoneNumber)
      : normalizePhoneToE164Digits(supplier?.whatsappNumber || supplier?.phone);

    if (!targetPhone) {
      failedCount += 1;
      const errMsg = `Missing valid WhatsApp/phone number on supplier "${supplierName}".`;
      await bookingDoc.ref.set(
        {
          whatsappReminderStatus: 'Failed',
          whatsappReminderError: errMsg,
        },
        { merge: true }
      );
      details.push({
        bookingId,
        supplierName,
        phone: '',
        status: 'failed',
        message: errMsg,
      });
      continue;
    }

    const tourLabel = trip
      ? `${pickFirstString(trip.code) || ''} ${pickFirstString(trip.tourName, trip.title) || ''}`.trim()
      : 'Private Tour';
    const timeWindow = booking.startTime
      ? `${booking.startTime}${booking.endTime ? ` - ${booking.endTime}` : ''} (Israel time)`
      : 'Full Day / As Scheduled (Israel time)';
    const serviceDesc = pickFirstString(booking.serviceDescription) || 'Booked Tour Service';

    const sendRes = await sendMetaWhatsAppTemplate({
      accessToken: options.accessToken,
      phoneNumberId: options.phoneNumberId,
      toDigits: targetPhone,
      templateMode: settings.templateMode,
      templateName: settings.templateName,
      templateLang: settings.templateLang,
      bodyVariables: [contactName, tourLabel, tomorrowStr, timeWindow, serviceDesc],
    });

    const nowIso = new Date().toISOString();
    if (sendRes.ok) {
      sentCount += 1;
      if (settings.testMode) {
        await bookingDoc.ref.set(
          {
            whatsappLastTestDate: tomorrowStr,
            whatsappLastTestSentAt: nowIso,
            whatsappMessageId: sendRes.messageId,
            whatsappReminderError: '',
          },
          { merge: true }
        );
      } else {
        await bookingDoc.ref.set(
          {
            whatsappReminderStatus: 'Sent',
            whatsappReminderSentAt: nowIso,
            whatsappReminderSentBy: 'Auto-Scheduler (Meta WhatsApp)',
            whatsappMessageId: sendRes.messageId,
            whatsappReminderError: '',
          },
          { merge: true }
        );
      }
      details.push({
        bookingId,
        supplierName,
        phone: targetPhone,
        status: 'sent',
        message: settings.testMode
          ? `Test WhatsApp delivered to ${targetPhone} (Message ID: ${sendRes.messageId}).`
          : `WhatsApp delivered to ${supplierName} (${targetPhone}).`,
      });
    } else {
      failedCount += 1;
      await bookingDoc.ref.set(
        {
          whatsappReminderStatus: settings.testMode ? booking.whatsappReminderStatus || 'Scheduled' : 'Failed',
          whatsappReminderError: sendRes.error,
        },
        { merge: true }
      );
      details.push({
        bookingId,
        supplierName,
        phone: targetPhone,
        status: 'failed',
        message: sendRes.error,
      });
    }
  }

  const runSummary = `${settings.testMode ? '[TEST MODE] ' : ''}Tomorrow (${tomorrowStr}): ${sentCount} sent, ${failedCount} failed, ${skippedCount} skipped.`;
  await db
    .collection('workspace_settings')
    .doc('whatsapp_automation')
    .set(
      {
        id: 'whatsapp_automation',
        lastRunAt: new Date().toISOString(),
        lastRunSummary: runSummary,
        lastRunSentCount: sentCount,
        lastRunFailedCount: failedCount,
      },
      { merge: true }
    )
    .catch(() => {});

  return {
    ok: true,
    tomorrowStr,
    testMode: settings.testMode,
    checkedCount: eligibleDocs.length,
    sentCount,
    failedCount,
    skippedCount,
    details,
  };
}

export const sendScheduledSupplierWhatsApp = onSchedule(
  {
    schedule: '0 * * * *',
    timeZone: 'Asia/Jerusalem',
    secrets: [whatsappAccessToken, whatsappPhoneNumberId],
    timeoutSeconds: 120,
  },
  async () => {
    const accessToken = whatsappAccessToken.value().trim();
    const phoneNumberId = whatsappPhoneNumberId.value().trim();

    if (!accessToken || !phoneNumberId) {
      logger.info('Scheduled WhatsApp skipped: WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured.');
      return;
    }

    const result = await runDayPriorWhatsAppDispatch({
      forceIgnoreHour: false,
      accessToken,
      phoneNumberId,
    });

    logger.info('Scheduled day-prior supplier WhatsApp run finished', result);
  }
);

export const supplierWhatsAppAction = onCall(
  {
    secrets: [whatsappAccessToken, whatsappPhoneNumberId],
    timeoutSeconds: 60,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        'unauthenticated',
        'Please sign in with your authorised IPCS Google account to manage WhatsApp automation.'
      );
    }

    const uid = request.auth.uid;
    const emailVerified = request.auth.token.email_verified === true;
    const isAuthorised = await verifyAuthorisedIpcsStaff(
      uid,
      request.auth.token.email,
      emailVerified
    );

    if (!isAuthorised) {
      throw new HttpsError(
        'permission-denied',
        'Only approved IPCS staff members can trigger or verify supplier WhatsApp reminders.'
      );
    }

    const accessToken = whatsappAccessToken.value().trim();
    const phoneNumberId = whatsappPhoneNumberId.value().trim();

    if (!accessToken || !phoneNumberId) {
      return {
        ok: false,
        configured: false,
        error: 'Meta WhatsApp Cloud API secrets (WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID) are not configured on Firebase yet.',
        guidance: 'Follow the 4-step Meta WhatsApp setup guide to save both secrets on tour-flowpro-ipcs.',
      };
    }

    const data = (request.data && typeof request.data === 'object'
      ? request.data
      : {}) as Record<string, unknown>;
    const action = typeof data.action === 'string' ? data.action : 'checkStatus';

    if (action === 'checkStatus') {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(10000),
          }
        );
        const json = (await res.json().catch(() => null)) as Record<string, any> | null;
        if (!res.ok) {
          return {
            ok: false,
            configured: true,
            error:
              json?.error?.message ||
              `Meta WhatsApp API returned HTTP ${res.status}. Verify token permissions and Phone Number ID.`,
          };
        }
        return {
          ok: true,
          configured: true,
          displayPhoneNumber: json?.display_phone_number || '',
          verifiedName: json?.verified_name || 'WhatsApp Business',
          qualityRating: json?.quality_rating || 'UNKNOWN',
        };
      } catch (err: any) {
        return {
          ok: false,
          configured: true,
          error: err?.message || 'Could not reach Meta Graph API.',
        };
      }
    }

    if (action === 'sendTestMessage') {
      const settings = await loadWhatsAppAutomationSettings();
      const targetPhone =
        normalizePhoneToE164Digits(data.toPhone) || settings.testPhoneNumber;
      if (!targetPhone) {
        return {
          ok: false,
          error: 'Please enter a valid international test phone number (e.g. 972532798437).',
        };
      }

      const mode =
        data.templateMode === 'hello_world' || data.templateMode === 'custom_template'
          ? data.templateMode
          : settings.templateMode;
      const { tomorrowStr } = getJerusalemClock();

      const res = await sendMetaWhatsAppTemplate({
        accessToken,
        phoneNumberId,
        toDigits: targetPhone,
        templateMode: mode,
        templateName:
          typeof data.templateName === 'string' && data.templateName.trim()
            ? data.templateName.trim()
            : settings.templateName,
        templateLang:
          typeof data.templateLang === 'string' && data.templateLang.trim()
            ? data.templateLang.trim()
            : settings.templateLang,
        bodyVariables: [
          'Josh Koonin (Test)',
          'IPCS-TEST Luxury Israel Private Tour',
          tomorrowStr,
          '09:00 - 17:00 (Israel time)',
          'Automated 24h Supplier Reminder Verification',
        ],
      });

      if (!res.ok) {
        return {
          ok: false,
          error: res.error,
          toPhone: targetPhone,
        };
      }

      return {
        ok: true,
        toPhone: targetPhone,
        messageId: res.messageId,
      };
    }

    if (action === 'runTomorrowQueueNow') {
      return runDayPriorWhatsAppDispatch({
        forceIgnoreHour: true,
        accessToken,
        phoneNumberId,
      });
    }

    return {
      ok: false,
      error: `Unknown WhatsApp action "${action}".`,
    };
  }
);

// ==========================================
// GOOGLE WORKSPACE GMAIL INTEGRATION (PHASE 1)
// ==========================================
export { gmailOAuthCallback, gmailAction } from './gmail.js';

