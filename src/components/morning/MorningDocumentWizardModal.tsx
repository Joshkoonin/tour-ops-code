import React, { useState, useMemo } from 'react';
import {
  X,
  FileText,
  ArrowLeft,
  ArrowRight,
  Search,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ExternalLink,
  Eye,
  ShieldCheck,
  RefreshCw,
  UserPlus,
  Building2,
  Bell,
  Calendar,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CurrencyCode,
  MorningDocumentDraftInput,
  MorningDocumentRecord,
  MorningDocumentTypeCode,
  MorningIncomeLineItem,
  MorningPaymentLine,
  MorningPaymentMethodCode,
  MorningPaymentReminder,
  MorningRemoteClient,
  MorningRemoteDocument,
  MorningVatType,
  Task,
} from '../../types';
import {
  MORNING_DOCUMENT_CATALOG,
  MORNING_VAT_OPTIONS,
  MORNING_PAYMENT_METHODS,
  createBlankMorningDraft,
  calculateMorningDraftTotals,
  validateMorningDraft,
  getMorningDocumentSpec,
  getMorningPaymentMethodLabel,
  getMorningWebUrl,
  searchMorningClients,
  searchMorningDocuments,
  previewMorningDocumentRemote,
  issueMorningDocumentRemote,
  verifyMorningAccountAndWorkflows,
} from '../../firebase/morningService';

interface MorningDocumentWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onIssuedOrSaved?: (doc: MorningDocumentRecord) => void;
}

type WizardStep = 1 | 2 | 3 | 4; // 4 = issued success screen

export const MorningDocumentWizardModal: React.FC<MorningDocumentWizardModalProps> = ({
  isOpen,
  onClose,
  onIssuedOrSaved,
}) => {
  const {
    morningVerification,
    setMorningVerification,
    morningDocuments,
    addMorningDocument,
    addMorningReminder,
    addTask,
    staff,
    currentUser,
    formatMoney,
  } = useApp();

  const [step, setStep] = useState<WizardStep>(1);
  const [selectedType, setSelectedType] = useState<MorningDocumentTypeCode | null>(null);
  const [draft, setDraft] = useState<MorningDocumentDraftInput | null>(null);

  // Customer Search State
  const [clientQuery, setClientQuery] = useState('');
  const [isSearchingClients, setIsSearchingClients] = useState(false);
  const [clientResults, setClientResults] = useState<MorningRemoteClient[]>([]);
  const [clientSearchError, setClientSearchError] = useState<string | null>(null);

  // Remote Document Search State (Credit Notes / Linked Invoices)
  const [isSearchingRemoteDocs, setIsSearchingRemoteDocs] = useState(false);
  const [remoteDocs, setRemoteDocs] = useState<MorningRemoteDocument[]>([]);
  const [remoteDocError, setRemoteDocError] = useState<string | null>(null);
  const [manualLinkedDocId, setManualLinkedDocId] = useState('');

  // Preview & Issue State
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [remotePreviewUrl, setRemotePreviewUrl] = useState<string | undefined>(undefined);
  const [remotePreviewBase64, setRemotePreviewBase64] = useState<string | undefined>(undefined);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [confirmedIssue, setConfirmedIssue] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [issuedRecord, setIssuedRecord] = useState<MorningDocumentRecord | null>(null);
  const [isVerifyingInModal, setIsVerifyingInModal] = useState(false);

  // Post-Issue Payment Follow-Up Reminder State
  const [followUpStage, setFollowUpStage] = useState<'prompt' | 'form' | 'saved' | 'skipped'>('prompt');
  const [followUpStaffId, setFollowUpStaffId] = useState<string>('');
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [followUpTitle, setFollowUpTitle] = useState<string>('');
  const [followUpNotes, setFollowUpNotes] = useState<string>('');
  const [createStaffTask, setCreateStaffTask] = useState<boolean>(true);
  const [isSavingFollowUp, setIsSavingFollowUp] = useState<boolean>(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [savedFollowUpSummary, setSavedFollowUpSummary] = useState<string | null>(null);

  const computeOffsetDate = (baseIsoDate: string | undefined, daysOffset: number): string => {
    const base = baseIsoDate ? new Date(`${baseIsoDate}T12:00:00`) : new Date();
    const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
    validBase.setDate(validBase.getDate() + daysOffset);
    return validBase.toISOString().split('T')[0];
  };

  const resetAll = () => {
    setStep(1);
    setSelectedType(null);
    setDraft(null);
    setClientQuery('');
    setClientResults([]);
    setClientSearchError(null);
    setRemoteDocs([]);
    setRemoteDocError(null);
    setManualLinkedDocId('');
    setRemotePreviewUrl(undefined);
    setRemotePreviewBase64(undefined);
    setPreviewNotice(null);
    setConfirmedIssue(false);
    setIssueError(null);
    setIssuedRecord(null);
    setFollowUpStage('prompt');
    setFollowUpStaffId('');
    setFollowUpDate('');
    setFollowUpTitle('');
    setFollowUpNotes('');
    setCreateStaffTask(true);
    setIsSavingFollowUp(false);
    setFollowUpError(null);
    setSavedFollowUpSummary(null);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleSelectType = (code: MorningDocumentTypeCode) => {
    setSelectedType(code);
    setDraft(createBlankMorningDraft(code));
    setConfirmedIssue(false);
    setIssueError(null);
    setPreviewNotice(null);
    setRemotePreviewUrl(undefined);
    setRemotePreviewBase64(undefined);
    setManualLinkedDocId('');
    setStep(2);
  };

  const spec = useMemo(
    () => (draft ? getMorningDocumentSpec(draft.type) : null),
    [draft]
  );

  const totals = useMemo(
    () => (draft ? calculateMorningDraftTotals(draft) : null),
    [draft]
  );

  const validation = useMemo(
    () => (draft ? validateMorningDraft(draft) : { valid: false, errors: [], warnings: [] }),
    [draft]
  );

  if (!isOpen) return null;

  const morningPortalUrl = getMorningWebUrl(morningVerification.environment);

  const handleVerifyInModal = async () => {
    if (isVerifyingInModal) return;
    setIsVerifyingInModal(true);
    try {
      const nextState = await verifyMorningAccountAndWorkflows();
      setMorningVerification(nextState);
    } finally {
      setIsVerifyingInModal(false);
    }
  };

  const handleConfirmShaamInModal = () => {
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

  const handleSearchClients = async () => {
    setIsSearchingClients(true);
    setClientSearchError(null);
    const res = await searchMorningClients(clientQuery);
    setIsSearchingClients(false);
    if (!res.ok) {
      setClientSearchError(res.error || 'Unable to load Morning customers.');
      setClientResults([]);
      return;
    }
    setClientResults(res.clients);
    if (res.clients.length === 0) {
      setClientSearchError('No matching customers found in Morning. You can enter customer details manually.');
    }
  };

  const handlePickRemoteClient = (c: MorningRemoteClient) => {
    if (!draft) return;
    setDraft({
      ...draft,
      client: {
        mode: 'morning-search',
        morningClientId: c.id,
        name: c.name,
        taxId: c.taxId || '',
        email: c.emails[0] || '',
        phone: c.phone || '',
        address: c.address || '',
        city: c.city || '',
        country: c.country || 'IL',
        saveToMorning: false,
      },
    });
  };

  const handleLoadRemoteDocumentsForLink = async (types: number[]) => {
    setIsSearchingRemoteDocs(true);
    setRemoteDocError(null);
    const res = await searchMorningDocuments(types);
    setIsSearchingRemoteDocs(false);
    if (!res.ok) {
      setRemoteDocError(res.error || 'Could not load Morning documents.');
      setRemoteDocs([]);
      return;
    }
    setRemoteDocs(res.documents);
    if (res.documents.length === 0) {
      setRemoteDocError('No existing documents returned by Morning.');
    }
  };

  const handleSelectLinkedDoc = (docId: string, label: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      linkedDocumentIds: docId ? [docId] : [],
      linkedDocumentLabel: label,
    });
  };

  const handleCopyLinesFromLocalOriginal = (localDoc: MorningDocumentRecord) => {
    if (!draft) return;
    setDraft({
      ...draft,
      currency: localDoc.currency,
      vatType: localDoc.vatType,
      vatRatePercent: localDoc.vatRatePercent,
      client: {
        ...localDoc.client,
      },
      income:
        localDoc.income.length > 0
          ? localDoc.income.map((item, idx) => ({
              ...item,
              id: `mi-copy-${Date.now()}-${idx}`,
            }))
          : draft.income,
    });
  };

  const addLineItem = () => {
    if (!draft) return;
    const newItem: MorningIncomeLineItem = {
      id: `mi-${Date.now()}-${draft.income.length}`,
      description: '',
      quantity: 1,
      price: 0,
      vatType: draft.vatType,
    };
    setDraft({ ...draft, income: [...draft.income, newItem] });
  };

  const updateLineItem = (id: string, patch: Partial<MorningIncomeLineItem>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      income: draft.income.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const removeLineItem = (id: string) => {
    if (!draft || draft.income.length <= 1) return;
    setDraft({
      ...draft,
      income: draft.income.filter((item) => item.id !== id),
    });
  };

  const addPaymentLine = () => {
    if (!draft) return;
    const newPay: MorningPaymentLine = {
      id: `mp-${Date.now()}-${draft.payment.length}`,
      date: draft.date || new Date().toISOString().split('T')[0],
      type: 4,
      price: 0,
      currency: draft.currency,
      reference: '',
    };
    setDraft({ ...draft, payment: [...draft.payment, newPay] });
  };

  const updatePaymentLine = (id: string, patch: Partial<MorningPaymentLine>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      payment: draft.payment.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const removePaymentLine = (id: string) => {
    if (!draft || draft.payment.length <= 1) return;
    setDraft({
      ...draft,
      payment: draft.payment.filter((p) => p.id !== id),
    });
  };

  const handleGoToPreview = async () => {
    if (!draft || !validation.valid) return;
    setConfirmedIssue(false);
    setIssueError(null);
    setPreviewNotice(null);
    setRemotePreviewUrl(undefined);
    setRemotePreviewBase64(undefined);
    setStep(3);

    if (morningVerification.connectionVerified) {
      setIsPreviewLoading(true);
      const res = await previewMorningDocumentRemote(draft);
      setIsPreviewLoading(false);
      if (res.ok) {
        setRemotePreviewUrl(res.previewPdfUrl);
        setRemotePreviewBase64(res.previewBase64Pdf);
      } else {
        setPreviewNotice(res.error || 'Morning remote preview unavailable. Showing structured TourOps preview.');
      }
    } else {
      setPreviewNotice(
        'Morning connection is not verified yet, so the preview below is a structured pre-issue summary generated in TourOps.'
      );
    }
  };

  const liveBlockerReasons = (() => {
    if (!spec) return ['No document type selected.'];
    const reasons: string[] = [];
    if (!morningVerification.connectionVerified) {
      reasons.push('Morning API connection has not been verified yet.');
    }
    if (!morningVerification.liveIssuingUnlocked) {
      reasons.push('Live issuing stays locked until connection and preview workflow checks pass.');
    }
    if (spec.requiresAllocationCheck && !morningVerification.allocationSupportVerified) {
      reasons.push(
        `מספר הקצאה support has not been verified for IPCS Holdings Limited on ${morningVerification.environment}.`
      );
    }
    return reasons;
  })();

  const canIssueLive = liveBlockerReasons.length === 0 && validation.valid && confirmedIssue;

  const handleConfirmIssueLive = async () => {
    if (!draft || !spec || !totals || !canIssueLive || isIssuing) return;
    setIsIssuing(true);
    setIssueError(null);

    const res = await issueMorningDocumentRemote(draft, {
      confirmIssue: true,
      allocationVerified: morningVerification.allocationSupportVerified,
    });

    setIsIssuing(false);

    if (!res.ok) {
      setIssueError(res.error || 'Morning rejected the issuing request.');
      return;
    }

    const initialPaid = spec.marksPaidOnIssue ? totals.paymentsTotal : 0;
    const initialBalance = spec.marksPaidOnIssue
      ? Math.max(0, totals.totalAmount - initialPaid)
      : totals.totalAmount;
    const paymentStatus =
      draft.type === 330
        ? 'Not Applicable'
        : spec.marksPaidOnIssue
        ? initialBalance <= 0.005
          ? 'Paid'
          : 'Partially Paid'
        : 'Unpaid';

    const nowIso = new Date().toISOString();
    const record: MorningDocumentRecord = {
      id: `morn-${Date.now()}`,
      companyName: 'IPCS Holdings Limited',
      environment: res.environment || morningVerification.environment,
      issueState: 'issued-live',
      type: draft.type,
      hebrewName: spec.hebrewName,
      englishName: spec.englishName,
      officialMorningId: res.officialMorningId,
      officialNumber: res.officialNumber,
      pdfUrl: res.pdfUrl,
      originalPdfUrl: res.originalPdfUrl,
      allocationNumber: res.allocationNumber || draft.manualAllocationNumber || undefined,
      allocationStatus: spec.requiresAllocationCheck
        ? res.allocationNumber || draft.manualAllocationNumber
          ? 'verified-and-received'
          : 'unverified-pending'
        : 'not-required',
      date: draft.date,
      dueDate: draft.dueDate,
      lang: draft.lang,
      currency: draft.currency,
      client: draft.client,
      vatType: draft.vatType,
      vatRatePercent: draft.vatRatePercent,
      subtotalBeforeVat: totals.subtotalBeforeVat,
      vatAmount: totals.vatAmount,
      totalAmount: totals.totalAmount,
      paidAmount: initialPaid,
      balanceDue: initialBalance,
      paymentStatus,
      income: draft.income,
      paymentsReceivedOnIssue: draft.payment,
      paymentHistory: spec.marksPaidOnIssue
        ? draft.payment.map((p, idx) => ({
            id: `mpe-${Date.now()}-${idx}`,
            date: p.date,
            amount: p.price,
            currency: p.currency,
            methodCode: p.type,
            methodLabel: getMorningPaymentMethodLabel(p.type),
            reference: p.reference,
            notes: p.notes || `Recorded on ${spec.hebrewName} issue`,
            linkedMorningReceiptNumber: res.officialNumber,
            recordedBy: currentUser?.name || 'IPCS Staff',
            recordedAt: nowIso,
          }))
        : [],
      linkedDocumentIds: draft.linkedDocumentIds,
      linkedDocumentLabel: draft.linkedDocumentLabel,
      description: draft.description,
      remarks: draft.remarks,
      issuedAt: res.issuedAt || nowIso,
      createdAt: nowIso,
      createdBy: currentUser?.name || 'IPCS Staff',
    };

    await addMorningDocument(record);
    setIssuedRecord(record);
    const defaultStaffId = currentUser?.id || staff[0]?.id || '';
    const defaultDate = record.dueDate || computeOffsetDate(record.date, 7);
    setFollowUpStage('prompt');
    setFollowUpStaffId(defaultStaffId);
    setFollowUpDate(defaultDate);
    setFollowUpTitle(
      `Follow up payment: ${record.hebrewName} #${record.officialNumber || record.id} (${record.client.name})`
    );
    setFollowUpNotes('');
    setCreateStaffTask(true);
    setFollowUpError(null);
    setSavedFollowUpSummary(null);
    setStep(4);
    if (onIssuedOrSaved) {
      onIssuedOrSaved(record);
    }
  };

  const handleSavePostIssueReminder = async () => {
    if (!issuedRecord) return;
    setFollowUpError(null);

    if (!followUpStaffId) {
      setFollowUpError('Please select a staff member to assign this follow-up to.');
      return;
    }
    if (!followUpDate) {
      setFollowUpError('Please choose a follow-up date.');
      return;
    }

    const assignedMember = staff.find((s) => s.id === followUpStaffId);
    const assignedName = assignedMember?.name || currentUser?.name || 'IPCS Staff';
    const remId = `mrem-${Date.now()}`;
    const taskId = createStaffTask ? `task-morn-${Date.now()}` : undefined;
    const nowIso = new Date().toISOString();
    const amountOpen =
      issuedRecord.balanceDue > 0 ? issuedRecord.balanceDue : issuedRecord.totalAmount;

    const reminder: MorningPaymentReminder = {
      id: remId,
      companyName: 'IPCS Holdings Limited',
      sourceType: 'morning-document',
      morningDocumentId: issuedRecord.id,
      morningDocumentNumber: issuedRecord.officialNumber,
      morningDocumentHebrewType: issuedRecord.hebrewName,
      title:
        followUpTitle.trim() ||
        `${issuedRecord.hebrewName} #${issuedRecord.officialNumber || issuedRecord.id}`,
      clientName: issuedRecord.client.name,
      clientEmail: issuedRecord.client.email || undefined,
      currency: issuedRecord.currency,
      totalDue: amountOpen,
      paidAmount: 0,
      balanceDue: amountOpen,
      dueDate: followUpDate,
      assignedStaffId: followUpStaffId,
      assignedStaffName: assignedName,
      linkedTaskId: taskId,
      status: 'Open',
      notes: followUpNotes.trim() || undefined,
      paymentHistory: [],
      createdAt: nowIso,
      createdBy: currentUser?.name || 'IPCS Staff',
    };

    setIsSavingFollowUp(true);
    try {
      await addMorningReminder(reminder);
      if (taskId) {
        const task: Task = {
          id: taskId,
          title:
            followUpTitle.trim() ||
            `Payment Follow-Up: ${issuedRecord.hebrewName} #${issuedRecord.officialNumber || issuedRecord.id}`,
          description: [
            `Confirm payment received for IPCS Holdings Limited (${issuedRecord.hebrewName} #${issuedRecord.officialNumber || issuedRecord.id}).`,
            `Client: ${issuedRecord.client.name}${issuedRecord.client.email ? ` (${issuedRecord.client.email})` : ''}`,
            `Open Amount: ${formatMoney(amountOpen, issuedRecord.currency)}`,
            followUpNotes.trim() ? `Notes: ${followUpNotes.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          assignedStaffId: followUpStaffId,
          priority: 'High',
          status: 'Todo',
          dueDate: followUpDate,
          isReminder: true,
          category: 'Payment',
          staffEmailReminderEnabled: true,
          staffEmailReminderStatus: 'Scheduled',
          linkedMorningReminderId: remId,
        };
        await addTask(task);
      }

      setSavedFollowUpSummary(
        `Assigned payment follow-up to ${assignedName} for ${followUpDate}${taskId ? ' (added to Morning Payment Reminders and Staff Tasks).' : '.'}`
      );
      setFollowUpStage('saved');
    } finally {
      setIsSavingFollowUp(false);
    }
  };

  // Eligible original local documents for Credit Notes or Receipt linking
  const localTaxInvoices = morningDocuments.filter((d) => d.type === 305 || d.type === 320);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold">
              <span>IPCS Holdings Limited</span>
              <span>&bull;</span>
              <span>
                {step === 1 && 'Step 1 of 3: Choose Document Type'}
                {step === 2 && spec && `Step 2 of 3: ${spec.hebrewName} (${spec.englishName})`}
                {step === 3 && spec && `Step 3 of 3: Preview & Confirm (${spec.hebrewName})`}
                {step === 4 && 'Official Morning Document Issued'}
              </span>
            </div>
            <h2 className="text-base font-bold text-white truncate mt-0.5">
              {selectedType && spec ? `New Morning Document — ${spec.hebrewName}` : 'New Morning Document'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close wizard"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* STEP 1: CHOOSE DOCUMENT TYPE */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Select Morning Document Type (בחר סוג מסמך)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Every document opens with a blank form — no tour selection or prefill required.
                  </p>
                </div>
                <a
                  href={morningPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <span>Open Morning Directly</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {MORNING_DOCUMENT_CATALOG.map((item) => {
                  const accountVerified = morningVerification.verifiedDocumentTypes.includes(item.code);
                  const connectedWaitingShaam =
                    morningVerification.connectionVerified &&
                    morningVerification.liveIssuingUnlocked &&
                    item.requiresAllocationCheck &&
                    !morningVerification.allocationSupportVerified;

                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleSelectType(item.code)}
                      className="text-left p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-900 hover:bg-slate-50/60 transition-all group cursor-pointer flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div dir="rtl" className="text-base font-extrabold text-slate-900 group-hover:text-slate-950">
                              {item.hebrewName}
                            </div>
                            <div className="text-xs font-medium text-slate-500">
                              {item.englishName} &bull; API Code {item.code}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                              accountVerified
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {accountVerified
                              ? 'Live Ready'
                              : connectedWaitingShaam
                              ? 'Confirm מספר הקצאה'
                              : 'Needs Live Test'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">
                          {item.requiresPaymentsReceived && !item.requiresLineItems && 'Payments received'}
                          {item.requiresLineItems && !item.requiresPaymentsReceived && !item.requiresOriginalDocument && 'Line items + VAT'}
                          {item.requiresLineItems && item.requiresPaymentsReceived && 'Line items + VAT + Payment'}
                          {item.requiresOriginalDocument && 'Original doc + Line items'}
                        </span>
                        {connectedWaitingShaam || (item.requiresAllocationCheck && !morningVerification.allocationSupportVerified) ? (
                          <span className="text-amber-700 font-semibold">Requires מספר הקצאה</span>
                        ) : (
                          <span className="text-slate-700 font-semibold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                            Start Blank <ArrowRight className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {(!morningVerification.liveIssuingUnlocked || !morningVerification.allocationSupportVerified) && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {!morningVerification.liveIssuingUnlocked
                          ? 'Live Issuing Currently Locked (Preview & Draft Mode Active)'
                          : 'Non-Tax Documents Ready — Confirm מספר הקצאה for Tax Invoices'}
                      </div>
                      <p className="text-amber-900">
                        {morningVerification.summary ||
                          'Run verification to test your live Morning API connection and unlock live document issuing.'}
                        {morningVerification.guidance ? ` ${morningVerification.guidance}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleVerifyInModal}
                      disabled={isVerifyingInModal}
                      className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isVerifyingInModal ? 'animate-spin' : ''}`} />
                      <span>{isVerifyingInModal ? 'Verifying...' : 'Verify Live Connection'}</span>
                    </button>

                    {morningVerification.connectionVerified &&
                      morningVerification.liveIssuingUnlocked &&
                      !morningVerification.allocationSupportVerified && (
                        <button
                          type="button"
                          onClick={handleConfirmShaamInModal}
                          className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Confirm SHAAM / מספר הקצאה Active</span>
                        </button>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: TYPE-SPECIFIC BLANK FORM */}
          {step === 2 && draft && spec && totals && (
            <div className="space-y-6">
              {/* Top Type Switcher + Blank Reset Notice */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Change Type</span>
                  </button>
                  <span className="text-slate-300">|</span>
                  <span dir="rtl" className="text-sm font-extrabold text-slate-900">
                    {spec.hebrewName}
                  </span>
                  <span className="text-xs text-slate-500">({spec.englishName})</span>
                </div>

                <button
                  type="button"
                  onClick={() => setDraft(createBlankMorningDraft(draft.type))}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Clear Form to Blank
                </button>
              </div>

              {/* 1. Document Metadata */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Document Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Date *
                    </label>
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>

                  {spec.supportsDueDate && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {draft.type === 10 ? 'Valid Until Date' : 'Payment Due Date'}
                      </label>
                      <input
                        type="date"
                        value={draft.dueDate || ''}
                        onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Currency
                    </label>
                    <select
                      value={draft.currency}
                      onChange={(e) => {
                        const curr = e.target.value as CurrencyCode;
                        setDraft({
                          ...draft,
                          currency: curr,
                          payment: draft.payment.map((p) => ({ ...p, currency: curr })),
                        });
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="ILS">ILS (₪)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Document Language
                    </label>
                    <select
                      value={draft.lang}
                      onChange={(e) => setDraft({ ...draft, lang: e.target.value as 'he' | 'en' })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="he">Hebrew (עברית)</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* 2. Original / Linked Document Section (Required for חשבונית זיכוי 330, Optional for קבלה 400) */}
              {(spec.requiresOriginalDocument || draft.type === 400) && (
                <section className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {spec.requiresOriginalDocument
                          ? 'Original Morning Document to Credit (Required for חשבונית זיכוי)'
                          : 'Link to Open Morning Invoice (Optional for קבלה)'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Choose an issued invoice from TourOps records, load documents from Morning, or paste the Morning Document ID.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLoadRemoteDocumentsForLink([305, 320, 300])}
                      disabled={isSearchingRemoteDocs}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSearchingRemoteDocs ? 'animate-spin' : ''}`} />
                      <span>Load from Morning</span>
                    </button>
                  </div>

                  {remoteDocError && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {remoteDocError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Select Issued Document
                      </label>
                      <select
                        value={draft.linkedDocumentIds[0] || ''}
                        onChange={(e) => {
                          const id = e.target.value;
                          const localMatch = localTaxInvoices.find(
                            (d) => (d.officialMorningId || d.id) === id
                          );
                          const remoteMatch = remoteDocs.find((d) => d.id === id);
                          const label = localMatch
                            ? `${localMatch.hebrewName} #${localMatch.officialNumber || localMatch.id} — ${localMatch.client.name}`
                            : remoteMatch
                            ? `Doc #${remoteMatch.number || remoteMatch.id} — ${remoteMatch.clientName || ''}`
                            : id;
                          handleSelectLinkedDoc(id, label);
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">-- Choose document --</option>
                        {localTaxInvoices.map((d) => {
                          const targetId = d.officialMorningId || d.id;
                          return (
                            <option key={d.id} value={targetId}>
                              {d.hebrewName} #{d.officialNumber || 'Pending'} ({d.client.name} &bull; {d.totalAmount} {d.currency})
                            </option>
                          );
                        })}
                        {remoteDocs.map((rd) => (
                          <option key={rd.id} value={rd.id}>
                            Morning #{rd.number || rd.id} ({rd.clientName || 'Client'} &bull; {rd.amount} {rd.currency})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Or Enter Morning Document ID Manually
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={manualLinkedDocId}
                          onChange={(e) => {
                            setManualLinkedDocId(e.target.value);
                            handleSelectLinkedDoc(
                              e.target.value.trim(),
                              e.target.value.trim() ? `Morning ID ${e.target.value.trim()}` : ''
                            );
                          }}
                          placeholder="e.g. a8f1c9..."
                          className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Optional Copy Action for Credit Note (only if user clicks) */}
                  {spec.requiresOriginalDocument &&
                    draft.linkedDocumentIds[0] &&
                    (() => {
                      const localDoc = localTaxInvoices.find(
                        (d) => (d.officialMorningId || d.id) === draft.linkedDocumentIds[0]
                      );
                      if (!localDoc) return null;
                      return (
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs text-slate-600">
                            Selected: <strong>{draft.linkedDocumentLabel}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyLinesFromLocalOriginal(localDoc)}
                            className="text-xs font-semibold text-slate-900 underline hover:text-slate-700 cursor-pointer"
                          >
                            Copy customer &amp; line items from original invoice
                          </button>
                        </div>
                      );
                    })()}
                </section>
              )}

              {/* 3. Customer Section: Morning Search OR Manual */}
              <section className="p-4 rounded-xl border border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Customer (לקוח)
                  </h3>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          client: { ...draft.client, mode: 'morning-search' },
                        })
                      }
                      className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        draft.client.mode === 'morning-search'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Search Morning Customers
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          client: {
                            ...draft.client,
                            mode: 'manual',
                            morningClientId: undefined,
                          },
                        })
                      }
                      className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        draft.client.mode === 'manual'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Enter Customer Manually
                    </button>
                  </div>
                </div>

                {draft.client.mode === 'morning-search' && (
                  <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={clientQuery}
                          onChange={(e) => setClientQuery(e.target.value)}
                          placeholder="Search customer name in Morning..."
                          className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleSearchClients}
                        disabled={isSearchingClients}
                        className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {isSearchingClients ? 'Searching...' : 'Search Morning'}
                      </button>
                    </div>

                    {clientSearchError && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                        <span>{clientSearchError}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              client: { ...draft.client, mode: 'manual', morningClientId: undefined },
                            })
                          }
                          className="font-bold underline shrink-0 cursor-pointer"
                        >
                          Switch to Manual
                        </button>
                      </div>
                    )}

                    {clientResults.length > 0 && (
                      <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                        {clientResults.map((c) => {
                          const isSelected = draft.client.morningClientId === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handlePickRemoteClient(c)}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                                isSelected ? 'bg-amber-50 font-semibold' : ''
                              }`}
                            >
                              <div>
                                <div className="text-slate-900 font-semibold">{c.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {c.taxId ? `Tax ID: ${c.taxId}` : 'No Tax ID'}{' '}
                                  {c.emails[0] ? `• ${c.emails[0]}` : ''}
                                </div>
                              </div>
                              <span className="text-[11px] font-semibold text-slate-600">
                                {isSelected ? 'Selected' : 'Select'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Customer Name (שם לקוח) *
                    </label>
                    <input
                      type="text"
                      value={draft.client.name}
                      onChange={(e) =>
                        setDraft({ ...draft, client: { ...draft.client, name: e.target.value } })
                      }
                      placeholder="Full legal or client name"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tax ID / ח.פ / עוסק מורשה
                    </label>
                    <input
                      type="text"
                      value={draft.client.taxId || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, client: { ...draft.client, taxId: e.target.value } })
                      }
                      placeholder="9-digit Israeli ID / Co. #"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email (למשלוח המסמך)
                    </label>
                    <input
                      type="email"
                      value={draft.client.email || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, client: { ...draft.client, email: e.target.value } })
                      }
                      placeholder="billing@client.com"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={draft.client.phone || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, client: { ...draft.client, phone: e.target.value } })
                      }
                      placeholder="+972-..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Address &amp; City
                    </label>
                    <input
                      type="text"
                      value={draft.client.address || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, client: { ...draft.client, address: e.target.value } })
                      }
                      placeholder="Street address"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Country Code
                    </label>
                    <input
                      type="text"
                      value={draft.client.country || 'IL'}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          client: { ...draft.client, country: e.target.value.toUpperCase() },
                        })
                      }
                      placeholder="IL"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {draft.client.mode === 'manual' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.client.saveToMorning)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          client: { ...draft.client, saveToMorning: e.target.checked },
                        })
                      }
                      className="rounded border-slate-300"
                    />
                    <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                    <span>Save new customer record in Morning when issuing</span>
                  </label>
                )}
              </section>

              {/* 4. Line Items & VAT (305, 320, 330, 300, 10) */}
              {spec.requiresLineItems && (
                <section className="p-4 rounded-xl border border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Line Items &amp; VAT (שורות חיוב ומע״מ)
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-600">Default VAT:</label>
                        <select
                          value={draft.vatType}
                          onChange={(e) => {
                            const nextVat = Number(e.target.value) as MorningVatType;
                            setDraft({
                              ...draft,
                              vatType: nextVat,
                              income: draft.income.map((i) => ({ ...i, vatType: nextVat })),
                            });
                          }}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {MORNING_VAT_OPTIONS.map((v) => (
                            <option key={v.value} value={v.value}>
                              {v.hebrewLabel} — {v.englishLabel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <label className="text-xs font-semibold text-slate-600">VAT %:</label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          step={0.5}
                          value={draft.vatRatePercent}
                          onChange={(e) =>
                            setDraft({ ...draft, vatRatePercent: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-16 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg text-right tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {draft.income.map((item, idx) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200"
                      >
                        <div className="col-span-12 sm:col-span-5">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Description #{idx + 1}
                          </label>
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => updateLineItem(item.id, { description: e.target.value })}
                            placeholder="Service / consulting / item description"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Qty
                          </label>
                          <input
                            type="number"
                            min={0.01}
                            step={1}
                            value={item.quantity}
                            onChange={(e) =>
                              updateLineItem(item.id, { quantity: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-right tabular-nums"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            Unit Price ({draft.currency})
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            value={item.price}
                            onChange={(e) =>
                              updateLineItem(item.id, { price: Number(e.target.value) || 0 })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-right tabular-nums"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                            VAT Mode
                          </label>
                          <select
                            value={item.vatType}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                vatType: Number(e.target.value) as MorningVatType,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value={0}>+VAT</option>
                            <option value={1}>Incl. VAT</option>
                            <option value={2}>Exempt (0%)</option>
                          </select>
                        </div>

                        <div className="col-span-12 sm:col-span-1 flex justify-end sm:pt-4">
                          <button
                            type="button"
                            onClick={() => removeLineItem(item.id)}
                            disabled={draft.income.length <= 1}
                            className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                            title="Remove line item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <button
                      type="button"
                      onClick={addLineItem}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Line Item</span>
                    </button>

                    <div className="flex items-center gap-6 text-xs tabular-nums">
                      <div>
                        <span className="text-slate-500">Before VAT: </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(totals.subtotalBeforeVat, draft.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">VAT ({draft.vatRatePercent}%): </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(totals.vatAmount, draft.currency)}
                        </span>
                      </div>
                      <div className="text-sm">
                        <span className="text-slate-600 font-semibold">Total: </span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatMoney(totals.totalAmount, draft.currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* 5. Payments Already Received (400 קבלה & 320 חשבונית מס / קבלה) */}
              {spec.requiresPaymentsReceived && (
                <section className="p-4 rounded-xl border border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Payments Already Received (תקבולים שהתקבלו)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {draft.type === 400
                          ? 'Enter the exact payment details received from the client.'
                          : 'Payments received must equal the Tax Invoice / Receipt total.'}
                      </p>
                    </div>

                    {draft.type === 320 && draft.payment.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const firstId = draft.payment[0].id;
                          updatePaymentLine(firstId, { price: totals.totalAmount });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        Match Full Total ({formatMoney(totals.totalAmount, draft.currency)})
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {draft.payment.map((pay, idx) => (
                      <div
                        key={pay.id}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Payment Date #{idx + 1} *
                            </label>
                            <input
                              type="date"
                              value={pay.date}
                              onChange={(e) => updatePaymentLine(pay.id, { date: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Payment Method
                            </label>
                            <select
                              value={pay.type}
                              onChange={(e) =>
                                updatePaymentLine(pay.id, {
                                  type: Number(e.target.value) as MorningPaymentMethodCode,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              {MORNING_PAYMENT_METHODS.map((m) => (
                                <option key={m.code} value={m.code}>
                                  {m.hebrewLabel} ({m.englishLabel})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Amount ({draft.currency}) *
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              value={pay.price}
                              onChange={(e) =>
                                updatePaymentLine(pay.id, { price: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-right tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                              Reference / Asmachta
                            </label>
                            <input
                              type="text"
                              value={pay.reference || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { reference: e.target.value })}
                              placeholder="Ref / Auth #"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          </div>

                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => removePaymentLine(pay.id)}
                              disabled={draft.payment.length <= 1}
                              className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Method-specific subfields */}
                        {pay.type === 2 && (
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                            <input
                              type="text"
                              value={pay.chequeNum || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { chequeNum: e.target.value })}
                              placeholder="Check # (מספר צ׳ק)"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              value={pay.bankName || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { bankName: e.target.value })}
                              placeholder="Bank Name"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              value={pay.bankBranch || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { bankBranch: e.target.value })}
                              placeholder="Branch #"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              value={pay.bankAccount || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { bankAccount: e.target.value })}
                              placeholder="Account #"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          </div>
                        )}

                        {pay.type === 3 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <input
                              type="text"
                              maxLength={4}
                              value={pay.cardLast4 || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { cardLast4: e.target.value })}
                              placeholder="Last 4 digits (4 ספרות אחרונות)"
                              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                            />
                            <select
                              value={pay.dealType || 1}
                              onChange={(e) =>
                                updatePaymentLine(pay.id, {
                                  dealType: Number(e.target.value) as 1 | 2,
                                })
                              }
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              <option value={1}>Regular (תשלום רגיל)</option>
                              <option value={2}>Installments (תשלומים)</option>
                            </select>
                          </div>
                        )}

                        {pay.type === 4 && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                            <input
                              type="text"
                              value={pay.bankName || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { bankName: e.target.value })}
                              placeholder="Receiving / Sender Bank"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              value={pay.bankAccount || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { bankAccount: e.target.value })}
                              placeholder="Account / Wire Ref"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                            <input
                              type="text"
                              value={pay.notes || ''}
                              onChange={(e) => updatePaymentLine(pay.id, { notes: e.target.value })}
                              placeholder="Payment notes"
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={addPaymentLine}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Payment Row</span>
                    </button>

                    <div className="text-xs tabular-nums flex items-center gap-4">
                      <span>
                        Payments Total:{' '}
                        <strong className="font-mono text-slate-950">
                          {formatMoney(totals.paymentsTotal, draft.currency)}
                        </strong>
                      </span>
                      {draft.type === 320 && (
                        <span
                          className={`font-semibold ${
                            Math.abs(totals.paymentDifference) <= 0.05
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {Math.abs(totals.paymentDifference) <= 0.05
                            ? 'Matched'
                            : `Difference: ${formatMoney(totals.paymentDifference, draft.currency)}`}
                        </span>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* 6. מספר הקצאה Verification Panel (for 305, 320, 330) */}
              {spec.requiresAllocationCheck && (
                <section className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className={`w-4 h-4 ${
                          morningVerification.allocationSupportVerified
                            ? 'text-emerald-600'
                            : 'text-amber-600'
                        }`}
                      />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        מספר הקצאה (Israel Tax Authority Allocation Check)
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                        morningVerification.allocationSupportVerified
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {morningVerification.allocationSupportVerified
                        ? 'SHAAM Support Verified'
                        : 'Pending Verification — Live Issuing Locked'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">
                    For B2B tax invoices exceeding the statutory threshold (5,000+ ILS before VAT), Morning automatically requests a{' '}
                    <strong>מספר הקצאה</strong> from SHAAM when the customer Tax ID (ח.פ / ע.מ) is included and your Morning business is authorized.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.requestAllocationNumber}
                        onChange={(e) =>
                          setDraft({ ...draft, requestAllocationNumber: e.target.checked })
                        }
                        className="rounded border-slate-300"
                      />
                      <span>Request מספר הקצאה via Morning when required</span>
                    </label>

                    <div>
                      <input
                        type="text"
                        value={draft.manualAllocationNumber || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, manualAllocationNumber: e.target.value })
                        }
                        placeholder="Optional pre-issued מספר הקצאה"
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* 7. Subject / Description & Remarks */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Document Subject / Description (תיאור כללי)
                  </label>
                  <input
                    type="text"
                    value={draft.description || ''}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    placeholder="Optional summary title shown on document"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks / Footer Notes (הערות למסמך)
                  </label>
                  <input
                    type="text"
                    value={draft.remarks || ''}
                    onChange={(e) => setDraft({ ...draft, remarks: e.target.value })}
                    placeholder="Bank wire instructions or customer notes"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </section>

              {/* Validation Messages */}
              {validation.errors.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Complete Required Fields Before Preview</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {validation.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  {validation.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: PREVIEW & CONFIRM */}
          {step === 3 && draft && spec && totals && (
            <div className="space-y-5">
              {previewNotice && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
                  <Eye className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                  <span>{previewNotice}</span>
                </div>
              )}

              {isPreviewLoading && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-slate-900" />
                  <span>Generating Morning API document preview...</span>
                </div>
              )}

              {remotePreviewUrl && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-emerald-900">
                    Morning API preview document generated cleanly.
                  </span>
                  <a
                    href={remotePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <span>Open Morning Preview PDF</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {remotePreviewBase64 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100 h-72">
                  <iframe
                    title="Morning API Document Preview"
                    src={`data:application/pdf;base64,${remotePreviewBase64}`}
                    className="w-full h-full"
                  />
                </div>
              )}

              {/* Structured Document Preview Sheet */}
              <div className="border border-slate-300 rounded-xl bg-white p-6 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>IPCS Holdings Limited</span>
                    </div>
                    <h3 dir="rtl" className="text-xl font-extrabold text-slate-900 mt-1">
                      {spec.hebrewName}
                    </h3>
                    <div className="text-xs text-slate-500">
                      {spec.englishName} &bull; Morning Type {spec.code} &bull; Unissued Draft Preview
                    </div>
                  </div>

                  <div className="text-right text-xs space-y-1 tabular-nums">
                    <div>
                      <span className="text-slate-500">Date: </span>
                      <span className="font-mono font-semibold text-slate-900">{draft.date}</span>
                    </div>
                    {draft.dueDate && (
                      <div>
                        <span className="text-slate-500">Due / Valid Until: </span>
                        <span className="font-mono font-semibold text-slate-900">{draft.dueDate}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500">Currency / Lang: </span>
                      <span className="font-semibold text-slate-900">
                        {draft.currency} / {draft.lang.toUpperCase()}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-slate-500">Customer</div>
                    <div className="font-bold text-slate-900 text-sm mt-0.5">{draft.client.name}</div>
                    {draft.client.taxId && (
                      <div className="text-slate-600 font-mono">Tax ID: {draft.client.taxId}</div>
                    )}
                    {draft.client.email && <div className="text-slate-600">{draft.client.email}</div>}
                    {draft.client.address && (
                      <div className="text-slate-600">{draft.client.address}</div>
                    )}
                  </div>
                  <div>
                    {draft.linkedDocumentLabel && (
                      <div className="mb-2">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Linked Morning Document
                        </div>
                        <div className="font-semibold text-slate-800">{draft.linkedDocumentLabel}</div>
                      </div>
                    )}
                    {draft.description && (
                      <div>
                        <div className="text-[11px] font-bold uppercase text-slate-500">Subject</div>
                        <div className="text-slate-800">{draft.description}</div>
                      </div>
                    )}
                  </div>
                </div>

                {spec.requiresLineItems && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="px-3 py-2">Description</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Unit Price</th>
                          <th className="px-3 py-2">VAT</th>
                          <th className="px-3 py-2 text-right">Line Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {draft.income.map((item) => (
                          <tr key={item.id}>
                            <td className="px-3 py-2 text-slate-900 font-medium">{item.description}</td>
                            <td className="px-3 py-2 text-right font-mono">{item.quantity}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatMoney(item.price, draft.currency)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {item.vatType === 2 ? 'Exempt' : item.vatType === 1 ? 'Included' : `+${draft.vatRatePercent}%`}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold">
                              {formatMoney(item.quantity * item.price, draft.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {spec.requiresPaymentsReceived && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="px-3 py-2">Payment Date</th>
                          <th className="px-3 py-2">Method</th>
                          <th className="px-3 py-2">Details / Ref</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {draft.payment.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-mono">{p.date}</td>
                            <td className="px-3 py-2">{getMorningPaymentMethodLabel(p.type)}</td>
                            <td className="px-3 py-2 text-slate-600">
                              {[p.reference, p.chequeNum ? `Check #${p.chequeNum}` : '', p.cardLast4 ? `****${p.cardLast4}` : '']
                                .filter(Boolean)
                                .join(' • ') || '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold">
                              {formatMoney(p.price, draft.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-3 text-xs tabular-nums">
                  <div className="text-slate-600">
                    {!spec.marksPaidOnIssue && draft.type !== 330 ? (
                      <span>
                        Payment status on issue: <strong className="text-slate-900">Unpaid (Open Balance)</strong>
                      </span>
                    ) : draft.type === 330 ? (
                      <span>Credit Note offsets the linked original document</span>
                    ) : (
                      <span>
                        Payment recorded on receipt: <strong className="text-emerald-700">Paid</strong>
                      </span>
                    )}
                  </div>

                  <div className="text-right space-y-0.5">
                    {spec.requiresLineItems && (
                      <>
                        <div className="text-slate-600">
                          Subtotal before VAT:{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {formatMoney(totals.subtotalBeforeVat, draft.currency)}
                          </span>
                        </div>
                        <div className="text-slate-600">
                          VAT ({draft.vatRatePercent}%):{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {formatMoney(totals.vatAmount, draft.currency)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="text-sm font-bold text-slate-950">
                      Total Document Amount:{' '}
                      <span className="font-mono">{formatMoney(totals.totalAmount, draft.currency)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Safety Guardrail Box when Live Issuing Disabled */}
              {liveBlockerReasons.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>Live Issuing Disabled Until Verification Passes</span>
                    </div>
                    <a
                      href={morningPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline text-amber-900 hover:text-amber-950 whitespace-nowrap"
                    >
                      <span>Open Morning Portal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
                    {liveBlockerReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleVerifyInModal}
                      disabled={isVerifyingInModal}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isVerifyingInModal ? 'animate-spin' : ''}`} />
                      <span>{isVerifyingInModal ? 'Verifying...' : 'Verify Live Connection'}</span>
                    </button>
                    {morningVerification.connectionVerified &&
                      morningVerification.liveIssuingUnlocked &&
                      spec.requiresAllocationCheck &&
                      !morningVerification.allocationSupportVerified && (
                        <button
                          type="button"
                          onClick={handleConfirmShaamInModal}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Confirm SHAAM / מספר הקצאה Active</span>
                        </button>
                      )}
                  </div>
                </div>
              )}

              {issueError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{issueError}</span>
                </div>
              )}

              {/* Explicit User Confirmation Checkbox */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedIssue}
                  onChange={(e) => setConfirmedIssue(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I confirm all customer, line item, VAT, and payment details are accurate for{' '}
                  <strong>IPCS Holdings Limited</strong> and authorize Morning to issue this official{' '}
                  <strong>{spec.hebrewName}</strong>.
                </span>
              </label>
            </div>
          )}

          {/* STEP 4: ISSUED SUCCESS + PAYMENT FOLLOW-UP PROMPT */}
          {step === 4 && issuedRecord && (
            <div className="py-4 max-w-xl mx-auto text-center space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>

              <div className="space-y-1">
                <div dir="rtl" className="text-lg font-extrabold text-slate-900">
                  {issuedRecord.hebrewName} הונפק בהצלחה
                </div>
                <p className="text-xs text-slate-600">
                  Issued cleanly by Morning ({issuedRecord.environment}) for IPCS Holdings Limited.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-2 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Official Number:</span>
                  <span className="font-mono font-bold text-slate-950">
                    #{issuedRecord.officialNumber || issuedRecord.officialMorningId}
                  </span>
                </div>
                {issuedRecord.allocationNumber && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">מספר הקצאה:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {issuedRecord.allocationNumber}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer:</span>
                  <span className="font-semibold text-slate-900">{issuedRecord.client.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Amount:</span>
                  <span className="font-mono font-bold text-slate-950">
                    {formatMoney(issuedRecord.totalAmount, issuedRecord.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Status:</span>
                  <span className="font-semibold text-slate-900">{issuedRecord.paymentStatus}</span>
                </div>
              </div>

              {/* Post-Document Payment Follow-Up Reminder Prompt */}
              <div className="text-left rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Payment Follow-Up Reminder — Ensure This Document Is Paid
                    </div>
                    {followUpStage === 'prompt' && (
                      <p className="text-xs text-slate-700 mt-1">
                        {issuedRecord.paymentStatus === 'Paid'
                          ? 'This document already shows Paid, or you can still schedule a verification follow-up with a staff member.'
                          : 'Would you like to create a reminder to ensure this document is paid and assign the follow-up to a staff member on a specific date?'}
                      </p>
                    )}
                  </div>
                </div>

                {followUpStage === 'prompt' && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => setFollowUpStage('form')}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5 text-amber-400" />
                      <span>Yes, Create Payment Reminder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowUpStage('skipped')}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      No, Not Needed
                    </button>
                  </div>
                )}

                {followUpStage === 'form' && (
                  <div className="space-y-3 bg-white border border-amber-200 rounded-xl p-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                            <span>Assign Follow-Up To *</span>
                          </span>
                        </label>
                        <select
                          value={followUpStaffId}
                          onChange={(e) => setFollowUpStaffId(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">-- Select staff member --</option>
                          {staff.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name} ({member.role})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-500" />
                            <span>Follow-Up Date *</span>
                          </span>
                        </label>
                        <input
                          type="date"
                          value={followUpDate}
                          onChange={(e) => setFollowUpDate(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <div className="flex flex-wrap gap-1.5 mt-1.5 text-[11px]">
                          {[
                            { label: '+3 days', days: 3 },
                            { label: '+7 days', days: 7 },
                            { label: '+14 days', days: 14 },
                          ].map((preset) => (
                            <button
                              key={preset.days}
                              type="button"
                              onClick={() =>
                                setFollowUpDate(computeOffsetDate(issuedRecord.date, preset.days))
                              }
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                          {issuedRecord.dueDate && (
                            <button
                              type="button"
                              onClick={() => setFollowUpDate(issuedRecord.dueDate || '')}
                              className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold cursor-pointer"
                            >
                              Due Date
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Reminder Title
                      </label>
                      <input
                        type="text"
                        value={followUpTitle}
                        onChange={(e) => setFollowUpTitle(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Follow-Up Instructions / Notes
                      </label>
                      <textarea
                        rows={2}
                        value={followUpNotes}
                        onChange={(e) => setFollowUpNotes(e.target.value)}
                        placeholder="e.g. Verify bank transfer cleared or send friendly follow-up email..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
                      />
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createStaffTask}
                        onChange={(e) => setCreateStaffTask(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Also add to Staff Tasks &amp; Reminders board for this staff member</span>
                    </label>

                    {followUpError && (
                      <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {followUpError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setFollowUpStage('prompt')}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={handleSavePostIssueReminder}
                        disabled={isSavingFollowUp}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isSavingFollowUp ? 'Saving...' : 'Save & Assign Reminder'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {followUpStage === 'saved' && savedFollowUpSummary && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{savedFollowUpSummary}</span>
                  </div>
                )}

                {followUpStage === 'skipped' && (
                  <div className="pl-6 flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span>No payment reminder created for this document.</span>
                    <button
                      type="button"
                      onClick={() => setFollowUpStage('form')}
                      className="font-semibold text-slate-900 underline cursor-pointer"
                    >
                      Set Reminder Anyway
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {issuedRecord.pdfUrl && (
                  <a
                    href={issuedRecord.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span>Open Official Morning PDF</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {step !== 4 && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            <div>
              {step === 2 && (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Types</span>
                </button>
              )}
              {step === 3 && (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit Form</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>

              {step === 2 && (
                <button
                  type="button"
                  onClick={handleGoToPreview}
                  disabled={!validation.valid}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5 text-amber-400" />
                  <span>Preview Document</span>
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  onClick={handleConfirmIssueLive}
                  disabled={!canIssueLive || isIssuing}
                  className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title={
                    liveBlockerReasons.length > 0
                      ? liveBlockerReasons[0]
                      : 'Issue official document via Morning'
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isIssuing ? 'Issuing in Morning...' : 'Confirm & Issue in Morning'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
