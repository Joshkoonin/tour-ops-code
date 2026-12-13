import React from 'react';
import { CheckCircle2, AlertTriangle, RefreshCw, X, Receipt } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const AppsScriptResponseBanner: React.FC = () => {
  const {
    appsScriptInvoiceResult,
    isSendingAppsScriptInvoice,
    clearAppsScriptInvoiceResult,
  } = useApp();

  if (!isSendingAppsScriptInvoice && !appsScriptInvoiceResult) {
    return null;
  }

  if (isSendingAppsScriptInvoice && !appsScriptInvoiceResult) {
    return (
      <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-amber-950 text-xs flex items-center gap-3 shadow-xs">
        <RefreshCw className="w-4 h-4 text-amber-700 animate-spin shrink-0" />
        <div>
          <div className="font-extrabold">Sending invoice to Morning / Google Apps Script...</div>
          <div className="text-amber-800 mt-0.5">Waiting for response from the invoice endpoint.</div>
        </div>
      </div>
    );
  }

  if (!appsScriptInvoiceResult) return null;

  const isSuccess = appsScriptInvoiceResult.ok;

  return (
    <div
      className={`p-4 rounded-2xl border text-xs space-y-3 shadow-xs ${
        isSuccess
          ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
          : 'bg-rose-50/90 border-rose-300 text-rose-950'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {isSuccess ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm">
                {isSuccess ? 'Invoice Endpoint Response Received' : 'Invoice Endpoint Request Failed'}
              </span>
              {appsScriptInvoiceResult.invoiceNumber && (
                <span className="px-2 py-0.5 rounded-md bg-white/80 border border-slate-200 font-mono font-bold text-[11px] text-slate-800 inline-flex items-center gap-1">
                  <Receipt className="w-3 h-3" />
                  <span>#{appsScriptInvoiceResult.invoiceNumber}</span>
                </span>
              )}
              {appsScriptInvoiceResult.status !== null && (
                <span className="px-2 py-0.5 rounded-md bg-white/80 border border-slate-200 font-mono text-[11px] text-slate-700">
                  HTTP {appsScriptInvoiceResult.status}
                </span>
              )}
              {isSendingAppsScriptInvoice && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Updating...
                </span>
              )}
            </div>
            <div className="text-[11px] opacity-80">
              Sent for <strong>{appsScriptInvoiceResult.payload.clientName || 'VIP Client'}</strong>
              {appsScriptInvoiceResult.payload.clientEmail ? ` (${appsScriptInvoiceResult.payload.clientEmail})` : ''} &bull; Amount:{' '}
              <span className="font-mono font-bold">{appsScriptInvoiceResult.payload.amount}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={clearAppsScriptInvoiceResult}
          className="p-1 rounded-lg hover:bg-black/5 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          title="Dismiss response"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="bg-white/95 border border-slate-200 rounded-xl p-3 space-y-1">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          Response Body
        </div>
        <pre className="text-[11px] font-mono text-slate-900 whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
          {appsScriptInvoiceResult.formattedResponse}
        </pre>
      </div>
    </div>
  );
};
