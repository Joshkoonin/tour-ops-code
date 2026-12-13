import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, CreditCard } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  MorningDocumentRecord,
  MorningPaymentMethodCode,
  MorningPaymentReminder,
} from '../../types';
import { MORNING_PAYMENT_METHODS } from '../../firebase/morningService';

interface MorningRecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentRecord?: MorningDocumentRecord | null;
  reminderRecord?: MorningPaymentReminder | null;
}

export const MorningRecordPaymentModal: React.FC<MorningRecordPaymentModalProps> = ({
  isOpen,
  onClose,
  documentRecord = null,
  reminderRecord = null,
}) => {
  const { recordMorningPayment, formatMoney } = useApp();

  const currency = reminderRecord?.currency || documentRecord?.currency || 'ILS';
  const currentBalance =
    reminderRecord?.balanceDue ?? documentRecord?.balanceDue ?? 0;

  const [amount, setAmount] = useState<number>(currentBalance);
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [methodCode, setMethodCode] = useState<MorningPaymentMethodCode>(4);
  const [reference, setReference] = useState<string>('');
  const [linkedReceiptNum, setLinkedReceiptNum] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const bal = reminderRecord?.balanceDue ?? documentRecord?.balanceDue ?? 0;
    setAmount(bal);
    setDate(new Date().toISOString().split('T')[0]);
    setMethodCode(4);
    setReference('');
    setLinkedReceiptNum('');
    setNotes('');
    setError(null);
  }, [isOpen, documentRecord, reminderRecord]);

  if (!isOpen || (!documentRecord && !reminderRecord)) return null;

  const numericAmount = Math.max(0, Number(amount) || 0);
  const projectedRemaining = Math.max(
    0,
    Math.round((currentBalance - numericAmount + Number.EPSILON) * 100) / 100
  );
  const willCloseBalance = projectedRemaining <= 0.005;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (numericAmount <= 0) {
      setError('Payment amount must be greater than 0.');
      return;
    }
    if (!date) {
      setError('Payment date is required.');
      return;
    }

    setIsSaving(true);
    try {
      await recordMorningPayment({
        reminderId: reminderRecord?.id,
        morningDocumentId: documentRecord?.id || reminderRecord?.morningDocumentId,
        amount: numericAmount,
        date,
        methodCode,
        reference: reference.trim() || undefined,
        linkedMorningReceiptNumber: linkedReceiptNum.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-bold">Record Payment / Partial Payment</h2>
              <p className="text-[11px] text-slate-400">
                {reminderRecord
                  ? `${reminderRecord.title} • ${reminderRecord.clientName}`
                  : documentRecord
                  ? `${documentRecord.hebrewName} #${documentRecord.officialNumber || documentRecord.id} • ${documentRecord.client.name}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-600 font-medium">Current Balance Due</span>
            <span className="font-mono text-sm font-bold text-slate-950">
              {formatMoney(currentBalance, currency)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Amount ({currency}) *
              </label>
              <input
                type="number"
                min={0.01}
                step={0.01}
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg text-right tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date Received *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAmount(Math.round((currentBalance / 2 + Number.EPSILON) * 100) / 100)}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              50% Deposit ({formatMoney(currentBalance / 2, currency)})
            </button>
            <button
              type="button"
              onClick={() => setAmount(currentBalance)}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Full Balance ({formatMoney(currentBalance, currency)})
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Payment Method
            </label>
            <select
              value={methodCode}
              onChange={(e) => setMethodCode(Number(e.target.value) as MorningPaymentMethodCode)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {MORNING_PAYMENT_METHODS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.hebrewLabel} ({m.englishLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference / Wire #
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. WIRE-9041"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Morning קבלה # (Optional)
              </label>
              <input
                type="text"
                value={linkedReceiptNum}
                onChange={(e) => setLinkedReceiptNum(e.target.value)}
                placeholder="e.g. 50019"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional payment note"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          {/* Remaining Balance & Auto-Closure Preview */}
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 tabular-nums ${
              willCloseBalance
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {willCloseBalance
                  ? 'Balance reaches 0 — associated reminder(s) will auto-close.'
                  : 'Partial payment — reminder remains open for remaining balance.'}
              </span>
            </div>
            <span className="font-mono font-bold shrink-0">
              {formatMoney(projectedRemaining, currency)}
            </span>
          </div>

          {error && (
            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
