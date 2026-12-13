import { httpsCallable } from 'firebase/functions';
import { functions } from './config';

export interface WhatsAppConnectionStatusResult {
  ok: boolean;
  configured?: boolean;
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  error?: string;
  guidance?: string;
}

export interface WhatsAppSendTestResult {
  ok: boolean;
  toPhone?: string;
  messageId?: string;
  error?: string;
  guidance?: string;
}

export interface WhatsAppDispatchDetail {
  bookingId: string;
  supplierName: string;
  phone: string;
  status: 'sent' | 'failed' | 'skipped';
  message: string;
}

export interface WhatsAppDispatchRunResult {
  ok: boolean;
  tomorrowStr?: string;
  testMode?: boolean;
  checkedCount?: number;
  sentCount?: number;
  failedCount?: number;
  skippedCount?: number;
  details?: WhatsAppDispatchDetail[];
  error?: string;
  guidance?: string;
}

function mapCallableError(err: any, fallbackError: string): { error: string; guidance?: string } {
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = typeof err?.message === 'string' ? err.message : '';

  if (code === 'functions/unauthenticated') {
    return {
      error: 'Google sign-in is required to test or trigger automated WhatsApp messages.',
      guidance: 'Sign in with your approved IPCS Google account (josh@pizazzisrael.com).',
    };
  }
  if (code === 'functions/permission-denied') {
    return {
      error: 'Access denied: only approved IPCS staff can run automated WhatsApp actions.',
    };
  }
  if (code === 'functions/not-found') {
    return {
      error: 'WhatsApp automation Cloud Functions are not deployed yet on tour-flowpro-ipcs.',
      guidance: 'Run "npm run deploy:whatsapp" after configuring your Meta WhatsApp credentials.',
    };
  }
  if (code === 'functions/unavailable' || code === 'functions/internal') {
    return {
      error: `${fallbackError} (${code}).`,
      guidance:
        'Ensure WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set, functions are deployed, and Cloud Run invoker access is enabled on supplierwhatsappaction.',
    };
  }
  return {
    error: message || fallbackError,
  };
}

export async function checkWhatsAppConnectionStatus(): Promise<WhatsAppConnectionStatusResult> {
  try {
    const callable = httpsCallable<{ action: string }, WhatsAppConnectionStatusResult>(
      functions,
      'supplierWhatsAppAction'
    );
    const res = await callable({ action: 'checkStatus' });
    return res.data;
  } catch (err: any) {
    return {
      ok: false,
      ...mapCallableError(err, 'Unable to reach WhatsApp automation service.'),
    };
  }
}

export async function sendWhatsAppTestMessageRemote(params: {
  toPhone: string;
  templateMode: 'custom_template' | 'hello_world';
  templateName?: string;
  templateLang?: string;
}): Promise<WhatsAppSendTestResult> {
  try {
    const callable = httpsCallable<
      {
        action: string;
        toPhone: string;
        templateMode: 'custom_template' | 'hello_world';
        templateName?: string;
        templateLang?: string;
      },
      WhatsAppSendTestResult
    >(functions, 'supplierWhatsAppAction');
    const res = await callable({
      action: 'sendTestMessage',
      ...params,
    });
    return res.data;
  } catch (err: any) {
    return {
      ok: false,
      ...mapCallableError(err, 'Failed to send test WhatsApp message.'),
    };
  }
}

export async function triggerTomorrowWhatsAppDispatchNow(): Promise<WhatsAppDispatchRunResult> {
  try {
    const callable = httpsCallable<{ action: string }, WhatsAppDispatchRunResult>(
      functions,
      'supplierWhatsAppAction'
    );
    const res = await callable({ action: 'runTomorrowQueueNow' });
    return res.data;
  } catch (err: any) {
    return {
      ok: false,
      ...mapCallableError(err, 'Failed to run tomorrow’s automated WhatsApp dispatch.'),
    };
  }
}
