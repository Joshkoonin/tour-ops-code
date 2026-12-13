import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
  Lock,
  ExternalLink,
  Bell,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Search,
  Trash2,
  ArrowRight,
  Building2,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  MorningDocumentRecord,
  MorningDocumentTypeCode,
  MorningPaymentReminder,
} from '../../types';
import {
  MORNING_DOCUMENT_CATALOG,
  getMorningWebUrl,
  verifyMorningAccountAndWorkflows,
} from '../../firebase/morningService';
import { MorningDocumentWizardModal } from './MorningDocumentWizardModal';
import { MorningReminderModal } from './MorningReminderModal';
import { MorningRecordPaymentModal } from './MorningRecordPaymentModal';

type AccountingTab = 'documents' | 'reminders' | 'audit';
type ReminderFilter = 'active' | 'closed' | 'all';

export const MorningAccountingScreen: React.FC = () => {
  const {
    morningDocuments,
    morningReminders,
    morningVerification,
    setMorningVerification,
    morningDataWarning,
    clearMorningDataWarning,
    deleteMorningDocument,
    closeMorningReminder,
    deleteMorningReminder,
    staff,
    setActiveView,
    formatMoney,
    convertCurrency,
    firebaseUser,
    signInWithGoogle,
    approvedMember,
    isSystemAdmin,
    isDataLoaded,
  } = useApp();

  const [activeTab, setActiveTab] = useState<AccountingTab>('documents');
  const [isVerifying, setIsVerifying] = useState(false);

  // Documents filters
  const [docSearch, setDocSearch] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<MorningDocumentTypeCode | 'all'>('all');

  // Reminders filter
  const [reminderFilter, setReminderFilter] = useState<ReminderFilter>('active');
  const [reminderStaffFilter, setReminderStaffFilter] = useState<string>('all');

  // Modals
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [reminderPreselectedDoc, setReminderPreselectedDoc] =
    useState<MorningDocumentRecord | null>(null);
  const [paymentModalDoc, setPaymentModalDoc] = useState<MorningDocumentRecord | null>(null);
  const [paymentModalReminder, setPaymentModalReminder] =
    useState<MorningPaymentReminder | null>(null);

  const normalizedEmail = (firebaseUser?.email || '').trim().toLowerCase();
  const isBootstrappedAdmin = normalizedEmail === 'josh@pizazzisrael.com';
  const isAuthorisedStaff = Boolean(
    firebaseUser &&
      approvedMember?.status !== 'pending' &&
      approvedMember?.status !== 'rejected' &&
      (isBootstrappedAdmin || approvedMember?.status === 'approved' || isSystemAdmin)
  );

  const morningPortalUrl = getMorningWebUrl(morningVerification.environment);
  const autoVerifyAttemptedRef = useRef(false);

  const handleRunVerification = async () => {
    if (isVerifying) return;
    setIsVerifying(true);
    try {
      const nextState = await verifyMorningAccountAndWorkflows();
      setMorningVerification(nextState);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleConfirmShaamActive = () => {
    const mergedTypes = Array.from(
      new Set<MorningDocumentTypeCode>([
        ...(morningVerification.verifiedDocumentTypes || []),
        400,
        300,
        10,
        305,
        320,
        330,
      ])
    );
    setMorningVerification({
      ...morningVerification,
      allocationSupportVerified: true,
      allocationDetails:
        'Staff confirmed SHAAM (מספר הקצאה) authorization is active inside Morning Business Settings.',
      verifiedDocumentTypes: mergedTypes,
      guidance:
        'Connection, workflows, and Tax Authority (מספר הקצאה) readiness confirmed for IPCS Holdings Limited.',
    });
  };

  useEffect(() => {
    if (
      !autoVerifyAttemptedRef.current &&
      isDataLoaded &&
      isAuthorisedStaff &&
      (!morningVerification.verifiedAt || !morningVerification.liveIssuingUnlocked)
    ) {
      autoVerifyAttemptedRef.current = true;
      void handleRunVerification();
    }
  }, [isDataLoaded, isAuthorisedStaff, morningVerification.verifiedAt, morningVerification.liveIssuingUnlocked]);

  // Filtered Documents
  const filteredDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return morningDocuments.filter((doc) => {
      if (docTypeFilter !== 'all' && doc.type !== docTypeFilter) return false;
      if (!q) return true;
      return (
        doc.hebrewName.toLowerCase().includes(q) ||
        doc.englishName.toLowerCase().includes(q) ||
        doc.client.name.toLowerCase().includes(q) ||
        (doc.officialNumber || '').toLowerCase().includes(q) ||
        (doc.allocationNumber || '').toLowerCase().includes(q) ||
        (doc.description || '').toLowerCase().includes(q)
      );
    });
  }, [morningDocuments, docSearch, docTypeFilter]);

  // Filtered Reminders
  const filteredReminders = useMemo(() => {
    return morningReminders.filter((rem) => {
      if (reminderFilter === 'active' && rem.status === 'Closed') return false;
      if (reminderFilter === 'closed' && rem.status !== 'Closed') return false;
      if (reminderStaffFilter !== 'all' && rem.assignedStaffId !== reminderStaffFilter) {
        return false;
      }
      return true;
    });
  }, [morningReminders, reminderFilter, reminderStaffFilter]);

  // KPI Metrics (in ILS base via existing FX engine)
  const kpis = useMemo(() => {
    const issuedCount = morningDocuments.length;
    const openDocBalanceILS = morningDocuments
      .filter((d) => d.paymentStatus === 'Unpaid' || d.paymentStatus === 'Partially Paid')
      .reduce((sum, d) => sum + convertCurrency(d.balanceDue, d.currency, 'ILS'), 0);

    const openReminders = morningReminders.filter((r) => r.status !== 'Closed');
    const openReminderBalanceILS = openReminders.reduce(
      (sum, r) => sum + convertCurrency(r.balanceDue, r.currency, 'ILS'),
      0
    );

    const collectedDocsILS = morningDocuments.reduce(
      (sum, d) => sum + convertCurrency(d.paidAmount, d.currency, 'ILS'),
      0
    );
    const collectedStandaloneILS = morningReminders
      .filter((r) => !r.morningDocumentId)
      .reduce((sum, r) => sum + convertCurrency(r.paidAmount, r.currency, 'ILS'), 0);

    return {
      issuedCount,
      openDocBalanceILS,
      openRemindersCount: openReminders.length,
      openReminderBalanceILS,
      totalCollectedILS: collectedDocsILS + collectedStandaloneILS,
    };
  }, [morningDocuments, morningReminders, convertCurrency]);

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Building2 className="w-3.5 h-3.5 text-slate-700" />
            <span>IPCS Holdings Limited</span>
            <span>&bull;</span>
            <span>Dedicated Morning (Green Invoice) Workflow</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Morning Accounting
          </h1>
          <p className="text-sm text-slate-600">
            Issue Hebrew accounting documents starting blank, track partial payments and reminders, and manage מספר הקצאה verification separately from generic TourOps tour invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRunVerification}
            disabled={isVerifying || !isAuthorisedStaff}
            title={
              !isAuthorisedStaff
                ? 'Sign in with your approved IPCS Google account to verify Morning connection'
                : 'Verify Morning API connection, endpoints, and מספר הקצאה readiness'
            }
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
            <span>{isVerifying ? 'Verifying...' : 'Verify Connection & Workflows'}</span>
          </button>

          <a
            href={morningPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Open Morning</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            type="button"
            onClick={() => setIsWizardOpen(true)}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>New Morning Document</span>
          </button>
        </div>
      </div>

      {/* Warning Notice if Firestore rules / storage fallback active */}
      {morningDataWarning && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{morningDataWarning}</span>
          </div>
          <button
            type="button"
            onClick={clearMorningDataWarning}
            className="text-amber-900 font-bold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Connection, Live Issuing Lock & מספר הקצאה Status Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            {morningVerification.connectionVerified ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span className="font-semibold text-slate-900">
              Connection ({morningVerification.environment}):{' '}
              {morningVerification.connectionVerified
                ? morningVerification.businessName || 'Verified'
                : 'Not Verified Yet'}
            </span>
          </div>

          <span className="text-slate-300 hidden sm:inline">|</span>

          <div className="flex items-center gap-2">
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                morningVerification.allocationSupportVerified
                  ? 'text-emerald-600'
                  : 'text-amber-600'
              }`}
            />
            <span className="text-slate-700">
              מספר הקצאה:{' '}
              <strong>
                {morningVerification.allocationSupportVerified
                  ? 'Verified Ready'
                  : 'Unverified — Tax Invoice Issuing Locked'}
              </strong>
            </span>
          </div>

          <span className="text-slate-300 hidden sm:inline">|</span>

          <div className="text-slate-600">
            Live Issuing:{' '}
            <strong
              className={
                morningVerification.liveIssuingUnlocked ? 'text-emerald-700' : 'text-amber-800'
              }
            >
              {morningVerification.liveIssuingUnlocked ? 'Enabled' : 'Disabled Until Tested'}
            </strong>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveView('invoicing')}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>View Generic TourOps Invoices</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Actionable Verification / SHAAM Banner directly visible on main screen */}
      {(!morningVerification.liveIssuingUnlocked || !morningVerification.allocationSupportVerified) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {!firebaseUser
                  ? 'Google Sign-In Required for Live Morning Issuing'
                  : !morningVerification.liveIssuingUnlocked
                  ? morningVerification.summary || 'Morning API connection needs live verification'
                  : 'Morning Connected — Confirm SHAAM / מספר הקצאה for Tax Invoices'}
              </span>
            </div>
            <p className="text-amber-900">
              {!firebaseUser
                ? 'You are viewing a local session without Google Workspace SSO. Sign in with your approved Google account (josh@pizazzisrael.com) so Firebase Cloud Functions can authorize live Morning access.'
                : morningVerification.guidance || ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!firebaseUser ? (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>Sign in with Google</span>
              </button>
            ) : (
              (!morningVerification.connectionVerified || !morningVerification.liveIssuingUnlocked) && (
                <button
                  type="button"
                  onClick={handleRunVerification}
                  disabled={isVerifying || !isAuthorisedStaff}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isVerifying ? 'animate-spin' : ''}`} />
                  <span>{isVerifying ? 'Verifying...' : 'Verify Live Connection'}</span>
                </button>
              )
            )}
            {morningVerification.connectionVerified &&
              morningVerification.liveIssuingUnlocked &&
              !morningVerification.allocationSupportVerified && (
                <button
                  type="button"
                  onClick={handleConfirmShaamActive}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Confirm SHAAM / מספר הקצאה Active</span>
                </button>
              )}
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Official Morning Documents</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums font-mono">
            {kpis.issuedCount}
          </div>
          <div className="text-[11px] text-slate-500">Issued for IPCS Holdings Limited</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Unpaid / Partial Invoices</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums font-mono">
            {formatMoney(kpis.openDocBalanceILS, 'ILS')}
          </div>
          <div className="text-[11px] text-slate-500">Issued invoices never start paid</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Open Payment Reminders</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums font-mono">
            {kpis.openRemindersCount}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {formatMoney(kpis.openReminderBalanceILS, 'ILS')} remaining due
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="text-xs font-semibold text-slate-500">Collected Tracked Total</div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums font-mono">
            {formatMoney(kpis.totalCollectedILS, 'ILS')}
          </div>
          <div className="text-[11px] text-slate-500">Documents &amp; standalone reminders</div>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'documents'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Morning Documents (מסמכים) &bull; {morningDocuments.length}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reminders')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'reminders'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Payment Reminders (תזכורות) &bull; {kpis.openRemindersCount} Open
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Verification &amp; מספר הקצאה
          </button>
        </div>

        {activeTab === 'reminders' && (
          <button
            type="button"
            onClick={() => {
              setReminderPreselectedDoc(null);
              setIsReminderModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            <span>New Payment Reminder</span>
          </button>
        )}
      </div>

      {/* TAB 1: MORNING DOCUMENTS */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Search customer, official #, Hebrew type, or מספר הקצאה..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={docTypeFilter}
                onChange={(e) =>
                  setDocTypeFilter(
                    e.target.value === 'all'
                      ? 'all'
                      : (Number(e.target.value) as MorningDocumentTypeCode)
                  )
                }
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl font-medium"
              >
                <option value="all">All Document Types</option>
                {MORNING_DOCUMENT_CATALOG.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.hebrewName} ({item.englishName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredDocuments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  No Morning documents recorded yet for IPCS Holdings Limited
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Start with <strong>New Morning Document</strong> to choose a Hebrew document type (חשבונית מס, קבלה, חשבונית מס / קבלה, חשבונית זיכוי, חשבון עסקה, הצעת מחיר) and fill a blank form.
                </p>
              </div>
              <div className="pt-1 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsWizardOpen(true)}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>New Morning Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReminderPreselectedDoc(null);
                    setIsReminderModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Add Standalone Payment Reminder</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Document Type</th>
                      <th className="px-4 py-3">Official # &amp; הקצאה</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Balance Due</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredDocuments.map((doc) => {
                      const canCollectPayment =
                        doc.type !== 400 && doc.type !== 330 && doc.balanceDue > 0.005;

                      return (
                        <tr key={doc.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div dir="rtl" className="font-bold text-slate-900 text-sm inline-block">
                              {doc.hebrewName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {doc.englishName} &bull; {doc.environment}
                            </div>
                          </td>

                          <td className="px-4 py-3 font-mono">
                            <div className="font-bold text-slate-900">
                              {doc.officialNumber ? `#${doc.officialNumber}` : 'Unissued'}
                            </div>
                            {doc.allocationNumber && (
                              <div className="text-[11px] text-emerald-700">
                                הקצאה: {doc.allocationNumber}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{doc.client.name}</div>
                            {doc.client.taxId && (
                              <div className="text-[11px] text-slate-500 font-mono">
                                Tax ID: {doc.client.taxId}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3 font-mono text-slate-700">
                            <div>{doc.date}</div>
                            {doc.dueDate && (
                              <div className="text-[11px] text-slate-500">Due {doc.dueDate}</div>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            {formatMoney(doc.totalAmount, doc.currency)}
                          </td>

                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                            {doc.type === 330 ? '—' : formatMoney(doc.balanceDue, doc.currency)}
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                                doc.paymentStatus === 'Paid'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : doc.paymentStatus === 'Partially Paid'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : doc.paymentStatus === 'Not Applicable'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {doc.paymentStatus}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {doc.pdfUrl && (
                                <a
                                  href={doc.pdfUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <span>PDF</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}

                              {canCollectPayment && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPaymentModalDoc(doc)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <CreditCard className="w-3 h-3 text-amber-400" />
                                    <span>Record Payment</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReminderPreselectedDoc(doc);
                                      setIsReminderModalOpen(true);
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    title="Create payment reminder for this Morning document"
                                  >
                                    <Bell className="w-3 h-3" />
                                    <span>Remind</span>
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Delete local record for ${doc.hebrewName} (${doc.client.name})? Official Morning documents issued in Morning remain in your Morning account.`
                                    )
                                  ) {
                                    deleteMorningDocument(doc.id);
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Delete record from TourOps list"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PAYMENT REMINDERS & PARTIAL PAYMENTS */}
      {activeTab === 'reminders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(['active', 'closed', 'all'] as ReminderFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setReminderFilter(f)}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    reminderFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {f === 'active' ? 'Open & Partial' : f === 'closed' ? 'Closed' : 'All'}
                </button>
              ))}

              <select
                value={reminderStaffFilter}
                onChange={(e) => setReminderStaffFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold"
              >
                <option value="all">All Staff</option>
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-xs text-slate-500">
              Recording payments updates document balances and automatically closes reminders when balance reaches 0.
            </div>
          </div>

          {filteredReminders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Bell className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">No reminders in this filter</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Set a payment reminder against a Morning document or create a standalone deposit or balance due reminder for IPCS Holdings Limited.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReminderPreselectedDoc(null);
                  setIsReminderModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-amber-400" />
                <span>New Payment Reminder</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredReminders.map((rem) => {
                const paidPct =
                  rem.totalDue > 0
                    ? Math.min(100, Math.round((rem.paidAmount / rem.totalDue) * 100))
                    : 0;

                return (
                  <div
                    key={rem.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            {rem.sourceType === 'morning-document'
                              ? `${rem.morningDocumentHebrewType || 'Morning Doc'} #${rem.morningDocumentNumber || rem.morningDocumentId}`
                              : rem.sourceType === 'standalone-deposit'
                              ? 'Standalone Deposit Due'
                              : 'Standalone Balance Due'}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                            {rem.title}
                          </h3>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {rem.clientName} {rem.clientEmail ? `• ${rem.clientEmail}` : ''}
                          </div>
                          {(rem.assignedStaffName || rem.assignedStaffId) && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                              <UserCheck className="w-3 h-3 text-slate-600" />
                              <span>
                                Follow-Up:{' '}
                                {rem.assignedStaffName ||
                                  staff.find((s) => s.id === rem.assignedStaffId)?.name ||
                                  'Assigned Staff'}
                              </span>
                            </div>
                          )}
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            rem.status === 'Closed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : rem.status === 'Partially Paid'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {rem.status}
                        </span>
                      </div>

                      {/* Progress Bar & Amounts */}
                      <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2 tabular-nums text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Due Date: <strong className="font-mono text-slate-800">{rem.dueDate}</strong></span>
                          <span className="text-slate-600">
                            Total: <strong className="font-mono text-slate-900">{formatMoney(rem.totalDue, rem.currency)}</strong>
                          </span>
                        </div>

                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              rem.status === 'Closed' ? 'bg-emerald-600' : 'bg-slate-900'
                            }`}
                            style={{ width: `${paidPct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">
                            Paid: <strong className="font-mono text-emerald-700">{formatMoney(rem.paidAmount, rem.currency)}</strong> ({paidPct}%)
                          </span>
                          <span className="text-slate-900 font-bold">
                            Balance: <span className="font-mono">{formatMoney(rem.balanceDue, rem.currency)}</span>
                          </span>
                        </div>
                      </div>

                      {rem.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                          {rem.notes}
                        </p>
                      )}

                      {rem.paymentHistory.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                            Payment History ({rem.paymentHistory.length})
                          </div>
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/50 text-[11px] tabular-nums">
                            {rem.paymentHistory.map((p) => (
                              <div key={p.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                <div className="truncate text-slate-700">
                                  <span className="font-mono">{p.date}</span> &bull; {p.methodLabel}
                                  {p.linkedMorningReceiptNumber ? ` • קבלה #${p.linkedMorningReceiptNumber}` : ''}
                                </div>
                                <span className="font-mono font-bold text-slate-900 shrink-0">
                                  {formatMoney(p.amount, p.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      {rem.status !== 'Closed' ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPaymentModalReminder(rem)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                            <span>Record Payment</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => closeMorningReminder(rem.id)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            Close Reminder
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Closed {rem.closedAt ? rem.closedAt.split('T')[0] : ''}</span>
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete reminder "${rem.title}"?`)) {
                            deleteMorningReminder(rem.id);
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete reminder"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: API VERIFICATION & מספר הקצאה AUDIT */}
      {activeTab === 'audit' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Morning Account Verification &amp; מספר הקצאה Readiness
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Live issuing stays disabled until your IPCS Morning account passes OAuth, endpoint checks, preview testing, and SHAAM מספר הקצאה verification.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunVerification}
                disabled={isVerifying || !isAuthorisedStaff}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isVerifying ? 'animate-spin' : ''}`} />
                <span>{isVerifying ? 'Checking Morning API...' : 'Run Account Verification'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="text-slate-500">1. OAuth &amp; Business Profile</div>
                <div className="font-bold text-slate-900 mt-1">
                  {morningVerification.connectionVerified
                    ? `Verified (${morningVerification.businessName || morningVerification.environment})`
                    : 'Pending Live Test'}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="text-slate-500">2. Customer Lookup (/clients/search)</div>
                <div className="font-bold text-slate-900 mt-1">
                  {morningVerification.clientsSearchVerified ? 'Verified Working' : 'Pending Live Test'}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="text-slate-500">3. Preview Endpoint (/documents/preview)</div>
                <div className="font-bold text-slate-900 mt-1">
                  {morningVerification.previewEndpointVerified ? 'Verified Working' : 'Pending Live Test'}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="text-slate-500">4. מספר הקצאה (SHAAM)</div>
                <div className="font-bold text-slate-900 mt-1">
                  {morningVerification.allocationSupportVerified
                    ? 'Verified Authorized'
                    : 'Unverified — Tax Invoices Locked'}
                </div>
              </div>
            </div>

            {morningVerification.summary && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="font-bold text-slate-900">{morningVerification.summary}</div>
                {morningVerification.guidance && (
                  <div className="text-slate-600">{morningVerification.guidance}</div>
                )}
                {morningVerification.allocationDetails && (
                  <div className="text-slate-700 pt-1">
                    <strong>מספר הקצאה detail:</strong> {morningVerification.allocationDetails}
                  </div>
                )}
                {morningVerification.connectionVerified &&
                  morningVerification.liveIssuingUnlocked &&
                  !morningVerification.allocationSupportVerified && (
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-slate-700">
                        Verified in your Morning Business Settings that SHAAM (רשות המיסים / מספר הקצאה) is connected for IPCS Holdings Limited?
                      </span>
                      <button
                        type="button"
                        onClick={handleConfirmShaamActive}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Confirm SHAAM / מספר הקצאה Active
                      </button>
                    </div>
                  )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Document Types Coverage Matrix
              </h3>
              <a
                href={morningPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
              >
                <span>Open Morning Web Portal for Manual / Unsupported Tasks</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="px-4 py-2.5">Hebrew Name</th>
                    <th className="px-4 py-2.5">Type Code</th>
                    <th className="px-4 py-2.5">Morning API Spec</th>
                    <th className="px-4 py-2.5">IPCS Account Test</th>
                    <th className="px-4 py-2.5">Live Guardrail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MORNING_DOCUMENT_CATALOG.map((item) => {
                    const accountTested = morningVerification.verifiedDocumentTypes.includes(
                      item.code
                    );
                    return (
                      <tr key={item.code}>
                        <td className="px-4 py-3">
                          <span dir="rtl" className="font-bold text-slate-900">
                            {item.hebrewName}
                          </span>{' '}
                          <span className="text-slate-500">({item.englishName})</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">{item.code}</td>
                        <td className="px-4 py-3 text-emerald-700 font-semibold">
                          Verified in REST API v1
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold ${
                              accountTested
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {accountTested ? 'Account Tested' : 'Needs Live Account Test'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {item.requiresAllocationCheck
                            ? 'Requires מספר הקצאה verification + preview confirmation'
                            : 'Requires connection + preview confirmation'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <MorningDocumentWizardModal
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
      />

      <MorningReminderModal
        isOpen={isReminderModalOpen}
        onClose={() => {
          setIsReminderModalOpen(false);
          setReminderPreselectedDoc(null);
        }}
        preselectedDocument={reminderPreselectedDoc}
      />

      <MorningRecordPaymentModal
        isOpen={Boolean(paymentModalDoc || paymentModalReminder)}
        onClose={() => {
          setPaymentModalDoc(null);
          setPaymentModalReminder(null);
        }}
        documentRecord={paymentModalDoc}
        reminderRecord={paymentModalReminder}
      />
    </div>
  );
};
