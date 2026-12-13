export const APPS_SCRIPT_INVOICE_URL =
  'https://script.google.com/macros/s/AKfycbwVU8jxp0FbCRRnlAqjGht1eDmsjZQvpEOqXpUrxoCj4DPauzQmaFjhPgsnj59Hcqw/exec';

export interface AppsScriptInvoicePayload {
  clientName: string;
  clientEmail: string;
  description: string;
  amount: number;
}

export interface AppsScriptInvoiceResult {
  ok: boolean;
  status: number | null;
  responseText: string;
  formattedResponse: string;
  error?: string;
  payload: AppsScriptInvoicePayload;
  invoiceNumber?: string;
  timestamp: string;
}

export async function sendInvoiceToAppsScript(
  payload: AppsScriptInvoicePayload,
  invoiceNumber?: string
): Promise<AppsScriptInvoiceResult> {
  const sanitizedPayload: AppsScriptInvoicePayload = {
    clientName: String(payload.clientName || ''),
    clientEmail: String(payload.clientEmail || ''),
    description: String(payload.description || ''),
    amount: Number(payload.amount) || 0,
  };

  try {
    const response = await fetch(APPS_SCRIPT_INVOICE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
      },
      body: JSON.stringify(sanitizedPayload),
      redirect: 'follow',
    });

    const rawText = await response.text();
    let formattedResponse = rawText.trim() || '(Empty response body)';

    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText);
        formattedResponse = JSON.stringify(parsed, null, 2);
      } catch {
        // Response is plain text rather than JSON; display verbatim safely
        formattedResponse = rawText;
      }
    }

    return {
      ok: response.ok,
      status: response.status,
      responseText: rawText,
      formattedResponse,
      error: response.ok ? undefined : `Server returned HTTP ${response.status}`,
      payload: sanitizedPayload,
      invoiceNumber,
      timestamp: new Date().toISOString(),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network request failed';
    return {
      ok: false,
      status: null,
      responseText: '',
      formattedResponse: message,
      error: message,
      payload: sanitizedPayload,
      invoiceNumber,
      timestamp: new Date().toISOString(),
    };
  }
}
