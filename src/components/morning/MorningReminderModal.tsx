import React, { useState, useEffect } from 'react';
import { X, Bell, FileText, DollarSign, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CurrencyCode,
  MorningDocumentRecord,
  MorningPaymentReminder,
  Task,
} from '../../types';

interface MorningReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedDocument?: MorningDocumentRecord | null;
}

export const MorningReminderModal: React.FC<MorningReminderModalProps> = ({
  isOpen,
  onClose,
  preselectedDocument = null,
}) => {
  const { morningDocuments, addMorningReminder, addTask, staff, currentUser, formatMoney } = useApp();

  const [sourceType, setSourceType] = useState<
    'morning-document' | 'standalone-deposit' | 'standalone-balance'
  >(preselectedDocument ? 'morning-document' : 'standalone-deposit');

  const [selectedDocId, setSelectedDocId] = useState<string>(preselectedDocument?.id || '');
  const [title, setTitle] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [clientEmail, setClientEmail] = useState<string>('');
  const [currency, setCurrency] = useState<CurrencyCode>('ILS');
  const [totalDue, setTotalDue] = useState<number>(0);
  const [dueDate, setDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().split('T')[0];
  });
  const [assignedStaffId, setAssignedStaffId] = useState<string>(
    currentUser?.id || staff[0]?.id || ''
  );
  const [createStaffTask, setCreateStaffTask] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAssignedStaffId(currentUser?.id || staff[0]?.id || '');
    setCreateStaffTask(true);
    if (preselectedDocument) {
      setSourceType('morning-document');
      setSelectedDocId(preselectedDocument.id);
      setTitle(
        `${preselectedDocument.hebrewName} #${preselectedDocument.officialNumber || preselectedDocument.id}`
      );
      setClientName(preselectedDocument.client.name);
      setClientEmail(preselectedDocument.client.email || '');
      setCurrency(preselectedDocument.currency);
      setTotalDue(preselectedDocument.balanceDue > 0 ? preselectedDocument.balanceDue : preselectedDocument.totalAmount);
      setDueDate(
        preselectedDocument.dueDate ||
          (() => {
            const d = new Date();
            d.setDate(d.getDate() + 14);
            return d.toISOString().split('T')[0];
          })()
      );
      setNotes('');
    } else {
      setSourceType('standalone-deposit');
      setSelectedDocId('');
      setTitle('');
      setClientName('');
      setClientEmail('');
      setCurrency('ILS');
      setTotalDue(0);
      setNotes('');
    }
  }, [isOpen, preselectedDocument, currentUser?.id, staff]);

  if (!isOpen) return null;

  const eligibleDocs = morningDocuments.filter(
    (d) => d.type !== 400 && d.type !== 330 && d.paymentStatus !== 'Paid'
  );

  const handleSelectDocument = (docId: string) => {
    setSelectedDocId(docId);
    const doc = morningDocuments.find((d) => d.id === docId);
    if (!doc) return;
    setTitle(`${doc.hebrewName} #${doc.officialNumber || doc.id}`);
    setClientName(doc.client.name);
    setClientEmail(doc.client.email || '');
    setCurrency(doc.currency);
    setTotalDue(doc.balanceDue > 0 ? doc.balanceDue : doc.totalAmount);
    if (doc.dueDate) {
      setDueDate(doc.dueDate);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (sourceType === 'morning-document' && !selectedDocId) {
      setError('Select a Morning document or switch to a standalone Deposit / Balance Due reminder.');
      return;
    }
    if (!clientName.trim()) {
      setError('Client name is required.');
      return;
    }
    if ((Number(totalDue) || 0) <= 0) {
      setError('Amount due must be greater than 0.');
      return;
    }
    if (!dueDate) {
      setError('Due date is required.');
      return;
    }

    const linkedDoc =
      sourceType === 'morning-document'
        ? morningDocuments.find((d) => d.id === selectedDocId)
        : undefined;

    const defaultTitle =
      sourceType === 'standalone-deposit'
        ? `Deposit Due — ${clientName.trim()}`
        : sourceType === 'standalone-balance'
        ? `Balance Due — ${clientName.trim()}`
        : linkedDoc
        ? `${linkedDoc.hebrewName} #${linkedDoc.officialNumber || linkedDoc.id}`
        : `Morning Payment Reminder`;

    const nowIso = new Date().toISOString();
    const numericTotal = Math.round((Number(totalDue) + Number.EPSILON) * 100) / 100;
    const assignedMember = staff.find((s) => s.id === assignedStaffId);
    const remId = `mrem-${Date.now()}`;
    const taskId = createStaffTask && assignedStaffId ? `task-morn-${Date.now()}` : undefined;

    const reminder: MorningPaymentReminder = {
      id: remId,
      companyName: 'IPCS Holdings Limited',
      sourceType,
      morningDocumentId: linkedDoc?.id,
      morningDocumentNumber: linkedDoc?.officialNumber,
      morningDocumentHebrewType: linkedDoc?.hebrewName,
      title: title.trim() || defaultTitle,
      clientName: clientName.trim(),
      clientEmail: clientEmail.trim() || undefined,
      currency,
      totalDue: numericTotal,
      paidAmount: 0,
      balanceDue: numericTotal,
      dueDate,
      assignedStaffId: assignedStaffId || undefined,
      assignedStaffName: assignedMember?.name || undefined,
      linkedTaskId: taskId,
      status: 'Open',
      notes: notes.trim() || undefined,
      paymentHistory: [],
      createdAt: nowIso,
      createdBy: currentUser?.name || 'IPCS Staff',
    };

    setIsSaving(true);
    try {
      await addMorningReminder(reminder);
      if (taskId && assignedStaffId) {
        const task: Task = {
          id: taskId,
          title: `Payment Follow-Up: ${reminder.title}`,
          description: [
            `Follow up on IPCS Holdings Limited payment reminder (${reminder.title}).`,
            `Client: ${reminder.clientName}${reminder.clientEmail ? ` (${reminder.clientEmail})` : ''}`,
            `Amount Due: ${formatMoney(numericTotal, currency)}`,
            notes.trim() ? `Notes: ${notes.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          assignedStaffId,
          priority: 'High',
          status: 'Todo',
          dueDate,
          isReminder: true,
          category: 'Payment',
          staffEmailReminderEnabled: true,
          staffEmailReminderStatus: 'Scheduled',
          linkedMorningReminderId: remId,
        };
        await addTask(task);
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-bold">New Morning Payment Reminder</h2>
              <p className="text-[11px] text-slate-400">
                IPCS Holdings Limited &bull; Track Deposits, Balances &amp; Partial Payments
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
          {/* Source Type Selector */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSourceType('morning-document')}
              className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                sourceType === 'morning-document'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5 mx-auto mb-1" />
              <span>Morning Doc</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceType('standalone-deposit');
                setSelectedDocId('');
              }}
              className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                sourceType === 'standalone-deposit'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5 mx-auto mb-1" />
              <span>Deposit Due</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceType('standalone-balance');
                setSelectedDocId('');
              }}
              className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                sourceType === 'standalone-balance'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5 mx-auto mb-1" />
              <span>Balance Due</span>
            </button>
          </div>

          {sourceType === 'morning-document' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link to Morning Document *
              </label>
              <select
                value={selectedDocId}
                onChange={(e) => handleSelectDocument(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Choose an open Morning document --</option>
                {eligibleDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.hebrewName} #{doc.officialNumber || doc.id} &bull; {doc.client.name} ({formatMoney(doc.balanceDue, doc.currency)} open)
                  </option>
                ))}
              </select>
              {eligibleDocs.length === 0 && (
                <p className="text-[11px] text-amber-700 mt-1">
                  No open unpaid Morning invoices recorded yet. Use Deposit Due or Balance Due for standalone reminders.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reminder Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                sourceType === 'standalone-deposit'
                  ? 'e.g. Q4 Retainer Deposit'
                  : sourceType === 'standalone-balance'
                  ? 'e.g. Final Settlement Balance'
                  : 'e.g. חשבונית מס #1042 Follow-up'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Client Name *
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Customer / company name"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Client Email
              </label>
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="accounts@client.com"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ILS">ILS (₪)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount Due *
              </label>
              <input
                type="number"
                min={0.01}
                step={0.01}
                value={totalDue || ''}
                onChange={(e) => setTotalDue(Number(e.target.value) || 0)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg text-right tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Follow-Up / Due Date *
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Assign Follow-Up to Staff Member</span>
                </span>
              </label>
              <select
                value={assignedStaffId}
                onChange={(e) => setAssignedStaffId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Unassigned --</option>
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name} ({member.role})
                  </option>
                ))}
              </select>
            </div>

            {assignedStaffId && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createStaffTask}
                  onChange={(e) => setCreateStaffTask(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Also create follow-up task in Staff Tasks &amp; Reminders</span>
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment terms, installment schedule, or internal notes..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
            />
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
              {isSaving ? 'Saving...' : 'Save Payment Reminder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
