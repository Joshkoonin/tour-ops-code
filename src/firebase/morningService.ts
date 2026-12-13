import { httpsCallable } from 'firebase/functions';
import { functions } from './config';
import {
  MorningAccountVerificationState,
  MorningDocumentDraftInput,
  MorningDocumentTypeCode,
  MorningHebrewDocName,
  MorningPaymentMethodCode,
  MorningRemoteClient,
  MorningRemoteDocument,
  MorningVatType,
} from '../types';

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

export interface MorningDocumentTypeSpec {
  code: MorningDocumentTypeCode;
  hebrewName: MorningHebrewDocName;
  englishName: string;
  description: string;
  apiSchemaSupported: boolean;
  requiresLineItems: boolean;
  requiresVatFields: boolean;
  requiresPaymentsReceived: boolean;
  requiresOriginalDocument: boolean;
  requiresAllocationCheck: boolean;
  marksPaidOnIssue: boolean;
  supportsDueDate: boolean;
}

export const MORNING_DOCUMENT_CATALOG: MorningDocumentTypeSpec[] = [
  {
    code: 305,
    hebrewName: 'חשבונית מס',
    englishName: 'Tax Invoice',
    description: 'Standard VAT-bearing tax invoice for goods or services. Issuing creates an open unpaid balance.',
    apiSchemaSupported: true,
    requiresLineItems: true,
    requiresVatFields: true,
    requiresPaymentsReceived: false,
    requiresOriginalDocument: false,
    requiresAllocationCheck: true,
    marksPaidOnIssue: false,
    supportsDueDate: true,
  },
  {
    code: 400,
    hebrewName: 'קבלה',
    englishName: 'Receipt',
    description: 'Confirms payment(s) already received. Can optionally link to an open Morning invoice.',
    apiSchemaSupported: true,
    requiresLineItems: false,
    requiresVatFields: false,
    requiresPaymentsReceived: true,
    requiresOriginalDocument: false,
    requiresAllocationCheck: false,
    marksPaidOnIssue: true,
    supportsDueDate: false,
  },
  {
    code: 320,
    hebrewName: 'חשבונית מס / קבלה',
    englishName: 'Tax Invoice / Receipt',
    description: 'Combined tax invoice and payment receipt when payment has already been collected in full.',
    apiSchemaSupported: true,
    requiresLineItems: true,
    requiresVatFields: true,
    requiresPaymentsReceived: true,
    requiresOriginalDocument: false,
    requiresAllocationCheck: true,
    marksPaidOnIssue: true,
    supportsDueDate: false,
  },
  {
    code: 330,
    hebrewName: 'חשבונית זיכוי',
    englishName: 'Credit Note',
    description: 'Offsets or cancels a previously issued Morning tax invoice or tax invoice / receipt.',
    apiSchemaSupported: true,
    requiresLineItems: true,
    requiresVatFields: true,
    requiresPaymentsReceived: false,
    requiresOriginalDocument: true,
    requiresAllocationCheck: true,
    marksPaidOnIssue: false,
    supportsDueDate: false,
  },
  {
    code: 300,
    hebrewName: 'חשבון עסקה',
    englishName: 'Proforma / Transaction Account',
    description: 'Payment request / proforma before tax event. Issuing does not mark as paid.',
    apiSchemaSupported: true,
    requiresLineItems: true,
    requiresVatFields: true,
    requiresPaymentsReceived: false,
    requiresOriginalDocument: false,
    requiresAllocationCheck: false,
    marksPaidOnIssue: false,
    supportsDueDate: true,
  },
  {
    code: 10,
    hebrewName: 'הצעת מחיר',
    englishName: 'Price Quote',
    description: 'Non-binding commercial price quote with validity date and line items.',
    apiSchemaSupported: true,
    requiresLineItems: true,
    requiresVatFields: true,
    requiresPaymentsReceived: false,
    requiresOriginalDocument: false,
    requiresAllocationCheck: false,
    marksPaidOnIssue: false,
    supportsDueDate: true,
  },
];

export const MORNING_VAT_OPTIONS: Array<{
  value: MorningVatType;
  hebrewLabel: string;
  englishLabel: string;
}> = [
  { value: 0, hebrewLabel: 'תוספת מע״מ (ברירת מחדל)', englishLabel: 'Standard (+VAT)' },
  { value: 1, hebrewLabel: 'כולל מע״מ', englishLabel: 'VAT Included' },
  { value: 2, hebrewLabel: 'פטור ממע״מ / ללא מע״מ', englishLabel: 'VAT Exempt (0%)' },
];

export const MORNING_PAYMENT_METHODS: Array<{
  code: MorningPaymentMethodCode;
  hebrewLabel: string;
  englishLabel: string;
}> = [
  { code: 4, hebrewLabel: 'העברה בנקאית', englishLabel: 'Bank Transfer / Wire' },
  { code: 3, hebrewLabel: 'כרטיס אשראי', englishLabel: 'Credit Card' },
  { code: 1, hebrewLabel: 'מזומן', englishLabel: 'Cash' },
  { code: 2, hebrewLabel: 'המחאה / צ׳ק', englishLabel: 'Check' },
  { code: 10, hebrewLabel: 'אפליקציית תשלום (Bit / PayBox)', englishLabel: 'Bit / PayBox / App' },
];

export function getMorningDocumentSpec(type: MorningDocumentTypeCode): MorningDocumentTypeSpec {
  return (
    MORNING_DOCUMENT_CATALOG.find((item) => item.code === type) || MORNING_DOCUMENT_CATALOG[0]
  );
}

export function getMorningPaymentMethodLabel(code: MorningPaymentMethodCode): string {
  const found = MORNING_PAYMENT_METHODS.find((m) => m.code === code);
  return found ? `${found.hebrewLabel} (${found.englishLabel})` : 'Bank Transfer';
}

export function getMorningWebUrl(env: 'sandbox' | 'production' = 'production'): string {
  return env === 'sandbox' ? 'https://sandbox.d.greeninvoice.co.il' : 'https://app.greeninvoice.co.il';
}

export function createBlankMorningDraft(type: MorningDocumentTypeCode): MorningDocumentDraftInput {
  const today = new Date().toISOString().split('T')[0];
  const spec = getMorningDocumentSpec(type);
  const due = new Date();
  due.setDate(due.getDate() + 14);
  const dueDateStr = due.toISOString().split('T')[0];

  return {
    type,
    lang: 'he',
    currency: 'ILS',
    date: today,
    dueDate: spec.supportsDueDate ? dueDateStr : undefined,
    description: '',
    remarks: '',
    footer: '',
    client: {
      mode: 'manual',
      morningClientId: undefined,
      name: '',
      taxId: '',
      email: '',
      phone: '',
      address: '',
      city: '',
      country: 'IL',
      saveToMorning: false,
    },
    vatType: 0,
    vatRatePercent: 18,
    income: spec.requiresLineItems
      ? [
          {
            id: `mi-${Date.now()}`,
            description: '',
            quantity: 1,
            price: 0,
            vatType: 0,
          },
        ]
      : [],
    payment: spec.requiresPaymentsReceived
      ? [
          {
            id: `mp-${Date.now()}`,
            date: today,
            type: 4,
            price: 0,
            currency: 'ILS',
            reference: '',
          },
        ]
      : [],
    linkedDocumentIds: [],
    linkedDocumentLabel: '',
    requestAllocationNumber: spec.requiresAllocationCheck,
    manualAllocationNumber: '',
  };
}

export interface MorningCalculatedTotals {
  subtotalBeforeVat: number;
  vatAmount: number;
  totalAmount: number;
  paymentsTotal: number;
  paymentDifference: number;
}

export function calculateMorningDraftTotals(draft: MorningDocumentDraftInput): MorningCalculatedTotals {
  const spec = getMorningDocumentSpec(draft.type);

  if (!spec.requiresLineItems) {
    const paymentsTotal = round2(
      draft.payment.reduce((sum, p) => sum + (Number(p.price) || 0), 0)
    );
    return {
      subtotalBeforeVat: paymentsTotal,
      vatAmount: 0,
      totalAmount: paymentsTotal,
      paymentsTotal,
      paymentDifference: 0,
    };
  }

  const rate = Math.max(0, Number(draft.vatRatePercent) || 0) / 100;
  let subtotalBeforeVat = 0;
  let vatAmount = 0;

  for (const item of draft.income) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.price) || 0);
    const lineRaw = qty * unitPrice;

    if (item.vatType === 2 || rate === 0) {
      subtotalBeforeVat += lineRaw;
    } else if (item.vatType === 1) {
      const net = lineRaw / (1 + rate);
      subtotalBeforeVat += net;
      vatAmount += lineRaw - net;
    } else {
      subtotalBeforeVat += lineRaw;
      vatAmount += lineRaw * rate;
    }
  }

  subtotalBeforeVat = round2(subtotalBeforeVat);
  vatAmount = round2(vatAmount);
  const totalAmount = round2(subtotalBeforeVat + vatAmount);
  const paymentsTotal = round2(
    draft.payment.reduce((sum, p) => sum + (Number(p.price) || 0), 0)
  );

  return {
    subtotalBeforeVat,
    vatAmount,
    totalAmount,
    paymentsTotal,
    paymentDifference: round2(totalAmount - paymentsTotal),
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface MorningDraftValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateMorningDraft(draft: MorningDocumentDraftInput): MorningDraftValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const spec = getMorningDocumentSpec(draft.type);
  const totals = calculateMorningDraftTotals(draft);

  if (!draft.date || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
    errors.push('Document date is required (YYYY-MM-DD).');
  }

  if (draft.client.mode === 'morning-search' && !draft.client.morningClientId && !draft.client.name.trim()) {
    errors.push('Select an existing Morning customer or switch to manual customer entry.');
  } else if (!draft.client.name.trim()) {
    errors.push('Customer name is required.');
  }

  if (draft.client.email && draft.client.email.trim()) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.client.email.trim());
    if (!emailOk) {
      errors.push('Customer email format is invalid.');
    }
  }

  if (spec.requiresLineItems) {
    if (draft.income.length === 0) {
      errors.push(`${spec.hebrewName} requires at least one line item.`);
    } else {
      draft.income.forEach((item, idx) => {
        if (!item.description.trim()) {
          errors.push(`Line item #${idx + 1} requires a description.`);
        }
        if ((Number(item.quantity) || 0) <= 0) {
          errors.push(`Line item #${idx + 1} quantity must be greater than 0.`);
        }
        if ((Number(item.price) || 0) <= 0) {
          errors.push(`Line item #${idx + 1} unit price must be greater than 0.`);
        }
      });
    }
  }

  if (spec.requiresPaymentsReceived) {
    if (draft.payment.length === 0) {
      errors.push(`${spec.hebrewName} requires details of at least one payment already received.`);
    } else {
      draft.payment.forEach((pay, idx) => {
        if (!pay.date) {
          errors.push(`Payment row #${idx + 1} requires the date payment was received.`);
        }
        if ((Number(pay.price) || 0) <= 0) {
          errors.push(`Payment row #${idx + 1} amount must be greater than 0.`);
        }
        if (pay.type === 2 && !pay.chequeNum?.trim()) {
          warnings.push(`Payment row #${idx + 1} is Check (המחאה): adding check number is recommended.`);
        }
      });
    }
  }

  if (draft.type === 320 && spec.requiresLineItems && spec.requiresPaymentsReceived) {
    if (Math.abs(totals.paymentDifference) > 0.05) {
      errors.push(
        `For ${spec.hebrewName}, total payments received (${totals.paymentsTotal.toFixed(2)}) must match the document total (${totals.totalAmount.toFixed(2)}). Difference: ${totals.paymentDifference.toFixed(2)} ${draft.currency}.`
      );
    }
  }

  if (spec.requiresOriginalDocument && draft.linkedDocumentIds.length === 0) {
    errors.push(`${spec.hebrewName} requires selecting or entering the original Morning document ID to credit.`);
  }

  if (spec.requiresAllocationCheck) {
    if (draft.currency === 'ILS' && totals.subtotalBeforeVat >= 5000 && !draft.client.taxId?.trim()) {
      warnings.push(
        'Invoice before VAT is 5,000+ ILS: Israel Tax Authority מספר הקצאה typically requires the customer ח.פ / עוסק מורשה (Tax ID).'
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export async function testMorningSandboxConnection(): Promise<MorningConnectionTestResult> {
  try {
    const callable = httpsCallable<Record<string, never>, MorningConnectionTestResult>(
      functions,
      'testMorningConnection'
    );
    const response = await callable({});
    return response.data;
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : '';
    const message = typeof err?.message === 'string' ? err.message : '';

    if (code === 'functions/unauthenticated') {
      return {
        connected: false,
        environment: 'sandbox',
        verifiedAt: new Date().toISOString(),
        summary: 'Firebase sign-in required.',
        guidance:
          'Sign in with your authorised IPCS Google account so your identity can be verified on the server.',
        business: null,
      };
    }

    if (code === 'functions/permission-denied') {
      return {
        connected: false,
        environment: 'sandbox',
        verifiedAt: new Date().toISOString(),
        summary: 'Access denied: only authorised IPCS staff can run this test.',
        guidance:
          'Ask an IPCS administrator to confirm your account is approved in Google Team Approvals.',
        business: null,
      };
    }

    if (code === 'functions/not-found') {
      return {
        connected: false,
        environment: 'sandbox',
        verifiedAt: new Date().toISOString(),
        summary: 'The Morning connection test Cloud Function is not deployed yet.',
        guidance:
          'Set MORNING_API_KEY and MORNING_API_SECRET in Firebase Functions secrets and deploy functions to project tour-flowpro-ipcs.',
        business: null,
      };
    }

    if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
      return {
        connected: false,
        environment: 'sandbox',
        verifiedAt: new Date().toISOString(),
        summary: 'Unable to reach the Morning connection test function.',
        guidance:
          'Confirm the Cloud Function is deployed to tour-flowpro-ipcs and check your network connection, then try again.',
        business: null,
      };
    }

    return {
      connected: false,
      environment: 'sandbox',
      verifiedAt: new Date().toISOString(),
      summary: 'Morning connection test could not be completed.',
      guidance:
        message && !message.toLowerCase().includes('bearer') && !message.toLowerCase().includes('secret')
          ? `${message} Make sure MORNING_API_KEY and MORNING_API_SECRET are configured and Cloud Functions are deployed to tour-flowpro-ipcs.`
          : 'Make sure MORNING_API_KEY and MORNING_API_SECRET are configured in Firebase secrets and Cloud Functions are deployed to tour-flowpro-ipcs.',
      business: null,
    };
  }
}

export async function verifyMorningAccountAndWorkflows(): Promise<MorningAccountVerificationState> {
  try {
    const callable = httpsCallable<{ action: string }, any>(functions, 'morningAccountingAction');
    const res = await callable({ action: 'verifyAccountAndWorkflows' });
    const d = res.data || {};
    if (!d.ok) {
      return {
        connectionVerified: false,
        environment: d.environment === 'production' ? 'production' : 'sandbox',
        verifiedAt: new Date().toISOString(),
        clientsSearchVerified: false,
        documentsSearchVerified: false,
        previewEndpointVerified: false,
        allocationSupportVerified: false,
        verifiedDocumentTypes: [],
        liveIssuingUnlocked: false,
        summary: d.error || 'Morning account verification failed.',
        guidance:
          d.guidance ||
          'Confirm your Morning API secrets and Cloud Functions deployment before testing live workflows.',
      };
    }

    return {
      connectionVerified: Boolean(d.connectionVerified),
      environment: d.environment === 'production' ? 'production' : 'sandbox',
      verifiedAt: d.verifiedAt || new Date().toISOString(),
      businessName: d.business?.name,
      businessId: d.business?.id,
      businessTaxId: d.business?.taxId,
      businessCurrency: d.business?.currency,
      clientsSearchVerified: Boolean(d.clientsSearchVerified),
      documentsSearchVerified: Boolean(d.documentsSearchVerified),
      previewEndpointVerified: Boolean(d.previewEndpointVerified),
      allocationSupportVerified: Boolean(d.allocationSupportVerified),
      allocationDetails: d.allocationDetails,
      verifiedDocumentTypes: Array.isArray(d.verifiedDocumentTypes) ? d.verifiedDocumentTypes : [],
      liveIssuingUnlocked: Boolean(d.liveIssuingUnlocked),
      summary: d.summary || 'Morning account verified.',
      guidance: d.guidance,
    };
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : '';
    const message = typeof err?.message === 'string' ? err.message.trim() : '';
    const isAuthIssue =
      code === 'functions/unauthenticated' || code === 'functions/permission-denied';
    return {
      connectionVerified: false,
      environment: 'production',
      verifiedAt: new Date().toISOString(),
      clientsSearchVerified: false,
      documentsSearchVerified: false,
      previewEndpointVerified: false,
      allocationSupportVerified: false,
      verifiedDocumentTypes: [],
      liveIssuingUnlocked: false,
      summary:
        code === 'functions/unauthenticated'
          ? 'Google sign-in is required to verify the live Morning connection.'
          : code === 'functions/permission-denied'
          ? 'Access denied: only approved IPCS staff Google accounts can run Morning verification.'
          : code === 'functions/not-found'
          ? 'Morning Accounting Cloud Function (morningAccountingAction) is not deployed yet on tour-flowpro-ipcs.'
          : `Unable to reach Morning Accounting verification service${code ? ` (${code})` : ''}.`,
      guidance: isAuthIssue
        ? 'Sign in with your approved IPCS Google account (josh@pizazzisrael.com) rather than local username/password, then click Verify Live Connection.'
        : message && !message.toLowerCase().includes('bearer') && !message.toLowerCase().includes('secret')
        ? `${message} Make sure Cloud Run invoker access is enabled for morningAccountingAction on tour-flowpro-ipcs.`
        : 'Live issuing remains disabled. Make sure Firebase Cloud Functions are deployed and reachable on tour-flowpro-ipcs.',
    };
  }
}

export async function searchMorningClients(
  query: string
): Promise<{ ok: boolean; clients: MorningRemoteClient[]; error?: string }> {
  try {
    const callable = httpsCallable<{ action: string; query: string }, any>(
      functions,
      'morningAccountingAction'
    );
    const res = await callable({ action: 'searchClients', query });
    if (!res.data?.ok) {
      return {
        ok: false,
        clients: [],
        error: res.data?.error || 'Could not load Morning customers.',
      };
    }
    return {
      ok: true,
      clients: Array.isArray(res.data.clients) ? res.data.clients : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      clients: [],
      error:
        err?.code === 'functions/not-found'
          ? 'Morning Accounting Cloud Function is not deployed yet. Enter customer details manually.'
          : 'Failed to search Morning customers.',
    };
  }
}

export async function searchMorningDocuments(
  types?: number[]
): Promise<{ ok: boolean; documents: MorningRemoteDocument[]; error?: string }> {
  try {
    const callable = httpsCallable<{ action: string; types?: number[] }, any>(
      functions,
      'morningAccountingAction'
    );
    const res = await callable({ action: 'searchDocuments', types });
    if (!res.data?.ok) {
      return {
        ok: false,
        documents: [],
        error: res.data?.error || 'Could not fetch existing Morning documents.',
      };
    }
    return {
      ok: true,
      documents: Array.isArray(res.data.documents) ? res.data.documents : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      documents: [],
      error:
        err?.code === 'functions/not-found'
          ? 'Morning Accounting Cloud Function is not deployed yet.'
          : 'Failed to search Morning documents.',
    };
  }
}

export async function previewMorningDocumentRemote(
  document: MorningDocumentDraftInput
): Promise<{
  ok: boolean;
  previewPdfUrl?: string;
  previewBase64Pdf?: string;
  error?: string;
}> {
  try {
    const callable = httpsCallable<{ action: string; document: MorningDocumentDraftInput }, any>(
      functions,
      'morningAccountingAction'
    );
    const res = await callable({ action: 'previewDocument', document });
    if (!res.data?.ok) {
      return {
        ok: false,
        error: res.data?.error || 'Morning API preview is unavailable.',
      };
    }
    return {
      ok: true,
      previewPdfUrl: res.data.previewPdfUrl,
      previewBase64Pdf: res.data.previewBase64Pdf,
    };
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.code === 'functions/not-found'
          ? 'Morning preview Cloud Function is not deployed yet. Showing structured local preview.'
          : 'Unable to reach Morning preview endpoint.',
    };
  }
}

export async function issueMorningDocumentRemote(
  document: MorningDocumentDraftInput,
  options: { confirmIssue: boolean; allocationVerified: boolean }
): Promise<{
  ok: boolean;
  officialMorningId?: string;
  officialNumber?: string;
  pdfUrl?: string;
  originalPdfUrl?: string;
  allocationNumber?: string;
  issuedAt?: string;
  environment?: 'sandbox' | 'production';
  error?: string;
}> {
  try {
    const callable = httpsCallable<
      {
        action: string;
        confirmIssue: boolean;
        allocationVerified: boolean;
        document: MorningDocumentDraftInput;
      },
      any
    >(functions, 'morningAccountingAction');

    const res = await callable({
      action: 'issueDocument',
      confirmIssue: options.confirmIssue,
      allocationVerified: options.allocationVerified,
      document,
    });

    if (!res.data?.ok) {
      return {
        ok: false,
        error: res.data?.error || 'Morning could not issue the document.',
      };
    }

    return {
      ok: true,
      officialMorningId: res.data.officialMorningId,
      officialNumber: res.data.officialNumber,
      pdfUrl: res.data.pdfUrl,
      originalPdfUrl: res.data.originalPdfUrl,
      allocationNumber: res.data.allocationNumber,
      issuedAt: res.data.issuedAt,
      environment: res.data.environment === 'production' ? 'production' : 'sandbox',
    };
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.code === 'functions/not-found'
          ? 'Morning Accounting Cloud Function is not deployed yet on tour-flowpro-ipcs.'
          : 'Failed to reach Morning issuing endpoint.',
    };
  }
}
