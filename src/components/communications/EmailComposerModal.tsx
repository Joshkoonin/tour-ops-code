import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Send,
  Paperclip,
  Trash2,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Users,
  FileText,
  FileSignature,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  deleteGmailDraft,
  generateEmailClientRequestId,
  GmailOutgoingAttachment,
  GmailSignatureSettings,
  saveGmailDraft,
  sendGmailMessage,
} from '../../firebase/gmailService';
import {
  formatBytes,
  plainTextToSafeHtml,
  sanitizeEmailHtml,
  sanitizeSignatureHtml,
} from '../../utils/emailSanitizer';

export type ComposerMode = 'compose' | 'reply' | 'replyAll' | 'forward' | 'draft';

export interface ComposerInitialData {
  mode: ComposerMode;
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  bodyText?: string;
  quotedHtml?: string;
  quotedLabel?: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  draftId?: string;
  forwardedAttachments?: GmailOutgoingAttachment[];
}

interface EmailComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData: ComposerInitialData | null;
  senderEmail: string;
  signature: GmailSignatureSettings;
  onSent: (info: { threadId?: string; messageId?: string; deduplicated?: boolean }) => void;
  onDraftChanged: () => void;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 18 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}"`));
    reader.readAsDataURL(file);
  });
}

export const EmailComposerModal: React.FC<EmailComposerModalProps> = ({
  isOpen,
  onClose,
  initialData,
  senderEmail,
  signature,
  onSent,
  onDraftChanged,
}) => {
  const { clients, suppliers } = useApp();

  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [includeSignature, setIncludeSignature] = useState(true);
  const [includeQuoted, setIncludeQuoted] = useState(true);
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [attachments, setAttachments] = useState<GmailOutgoingAttachment[]>([]);
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [contactSearch, setContactSearch] = useState('');

  // Duplicate-send prevention: stable UUID per compose session (regenerated only when opening a new email)
  const clientRequestIdRef = useRef<string>(generateEmailClientRequestId());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !initialData) return;
    clientRequestIdRef.current = generateEmailClientRequestId();
    setTo(initialData.to || '');
    setCc(initialData.cc || '');
    setBcc(initialData.bcc || '');
    setShowCcBcc(Boolean(initialData.cc || initialData.bcc));
    setSubject(initialData.subject || '');
    setBodyText(initialData.bodyText || '');
    setDraftId(initialData.draftId);
    setIncludeSignature(initialData.mode !== 'draft' && Boolean(signature.enabled && (signature.text || signature.html)));
    setIncludeQuoted(Boolean(initialData.quotedHtml));
    setAttachments(initialData.forwardedAttachments ? [...initialData.forwardedAttachments] : []);
    setConfirmSendOpen(false);
    setError(null);
    setDraftSavedAt(null);
    setShowContactPicker(false);
  }, [isOpen, initialData, signature.enabled, signature.text, signature.html]);

  const directoryContacts = useMemo(() => {
    const list: Array<{ name: string; email: string; type: 'Client' | 'Supplier' }> = [];
    const seen = new Set<string>();
    for (const c of clients) {
      if (c.email && c.email.includes('@')) {
        const key = c.email.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ name: c.name, email: c.email.trim(), type: 'Client' });
        }
      }
    }
    for (const s of suppliers) {
      if (s.email && s.email.includes('@')) {
        const key = s.email.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ name: s.name, email: s.email.trim(), type: 'Supplier' });
        }
      }
    }
    const q = contactSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 20);
    return list
      .filter((item) => item.name.toLowerCase().includes(q) || item.email.toLowerCase().includes(q))
      .slice(0, 20);
  }, [clients, suppliers, contactSearch]);

  if (!isOpen || !initialData) return null;

  const totalAttachmentBytes = attachments.reduce((sum, a) => sum + (Number(a.size) || 0), 0);

  const buildFinalBodies = (): { bodyHtml: string; bodyText: string } => {
    const mainHtml = `<div style="font-family: Arial, sans-serif; font-size: 14px; color: #0f172a; line-height: 1.6;">${plainTextToSafeHtml(
      bodyText
    )}</div>`;

    const partsHtml: string[] = [mainHtml];
    const partsText: string[] = [bodyText];

    if (includeSignature && (signature.html || signature.text)) {
      const cleanSigHtml = sanitizeSignatureHtml(
        signature.html ||
          `<div style="font-family: Arial, sans-serif; font-size: 13px; color: #334155;">${plainTextToSafeHtml(
            signature.text
          )}</div>`
      );
      partsHtml.push(
        `<div style="margin-top: 18px; padding-top: 12px; border-top: 1px solid #e2e8f0;">${cleanSigHtml}</div>`
      );
      if (signature.text) {
        partsText.push(`\n--\n${signature.text}`);
      }
    }

    if (includeQuoted && initialData.quotedHtml) {
      const label = initialData.quotedLabel || 'Original message:';
      partsHtml.push(
        `<div style="margin-top: 20px; padding-left: 12px; border-left: 2px solid #cbd5e1; color: #475569;">` +
          `<div style="font-size: 12px; color: #64748b; margin-bottom: 8px;">${plainTextToSafeHtml(label)}</div>` +
          `${initialData.quotedHtml}` +
          `</div>`
      );
    }

    return {
      bodyHtml: partsHtml.join(''),
      bodyText: partsText.join('\n'),
    };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setError(null);

    let runningTotal = totalAttachmentBytes;
    const added: GmailOutgoingAttachment[] = [];

    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" exceeds the 15 MB single-file limit.`);
        return;
      }
      if (runningTotal + file.size > MAX_TOTAL_BYTES) {
        setError('Total attachment size cannot exceed 18 MB per email.');
        return;
      }
      try {
        const contentBase64 = await readFileAsBase64(file);
        added.push({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          contentBase64,
        });
        runningTotal += file.size;
      } catch (err: any) {
        setError(err?.message || 'Failed to read attached file.');
        return;
      }
    }

    setAttachments((prev) => [...prev, ...added]);
  };

  const handleAddContactToField = (email: string) => {
    setTo((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return email;
      if (trimmed.toLowerCase().includes(email.toLowerCase())) return prev;
      return `${trimmed}, ${email}`;
    });
    setShowContactPicker(false);
    setContactSearch('');
  };

  const handleSaveDraft = async () => {
    setError(null);
    setIsSavingDraft(true);
    try {
      const { bodyHtml, bodyText: finalText } = buildFinalBodies();
      const res = await saveGmailDraft({
        draftId,
        to: to.trim(),
        cc: cc.trim(),
        bcc: bcc.trim(),
        subject: subject.trim(),
        bodyHtml,
        bodyText: finalText,
        threadId: initialData.threadId,
        inReplyTo: initialData.inReplyTo,
        references: initialData.references,
        attachments,
      });

      if (!res.ok) {
        setError(res.error || 'Could not save draft.');
        return;
      }

      if (res.draftId) {
        setDraftId(res.draftId);
      }
      setDraftSavedAt(new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
      onDraftChanged();
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!draftId) {
      onClose();
      return;
    }
    setError(null);
    setIsDeletingDraft(true);
    try {
      const res = await deleteGmailDraft(draftId);
      if (!res.ok) {
        setError(res.error || 'Could not delete draft.');
        return;
      }
      onDraftChanged();
      onClose();
    } finally {
      setIsDeletingDraft(false);
    }
  };

  const handleRequestSend = () => {
    setError(null);
    if (!to.trim()) {
      setError('Please enter at least one recipient in the To field.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const handleConfirmedSend = async () => {
    if (isSending) return;
    setError(null);
    setIsSending(true);
    try {
      const { bodyHtml, bodyText: finalText } = buildFinalBodies();
      const res = await sendGmailMessage({
        to: to.trim(),
        cc: cc.trim(),
        bcc: bcc.trim(),
        subject: subject.trim() || '(No subject)',
        bodyHtml,
        bodyText: finalText,
        threadId: initialData.threadId,
        inReplyTo: initialData.inReplyTo,
        references: initialData.references,
        draftId,
        clientRequestId: clientRequestIdRef.current,
        attachments,
      });

      if (!res.ok) {
        setError(res.error || 'Failed to send email.');
        setConfirmSendOpen(false);
        return;
      }

      onSent({
        threadId: res.threadId,
        messageId: res.messageId,
        deduplicated: res.deduplicated,
      });
      onClose();
    } finally {
      setIsSending(false);
    }
  };

  const modeTitle: Record<ComposerMode, string> = {
    compose: 'New Message',
    reply: 'Reply',
    replyAll: 'Reply All',
    forward: 'Forward Message',
    draft: 'Edit Draft',
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={() => {
        if (!isSending) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-extrabold tracking-tight">{modeTitle[initialData.mode]}</span>
            <span className="text-[11px] font-mono text-slate-300 truncate hidden sm:inline">
              from {senderEmail}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {draftSavedAt && (
              <span className="text-[11px] text-emerald-300 flex items-center gap-1 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved {draftSavedAt}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isSending}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close composer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-900 font-medium flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-700 font-bold hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Header Fields */}
        <div className="px-5 py-3 border-b border-slate-200 space-y-2 shrink-0 bg-slate-50/40">
          {/* To Row */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500 w-14 shrink-0">To</label>
            <input
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com (comma-separated for multiple)"
              className="flex-1 text-xs bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => setShowContactPicker((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              title="Pick from TourOps Clients & Suppliers"
            >
              <Users className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden sm:inline">Contacts</span>
            </button>
            {!showCcBcc && (
              <button
                type="button"
                onClick={() => setShowCcBcc(true)}
                className="text-[11px] font-bold text-slate-500 hover:text-slate-900 px-1.5 cursor-pointer"
              >
                Cc / Bcc
              </button>
            )}
          </div>

          {/* TourOps Contact Directory Picker */}
          {showContactPicker && (
            <div className="ml-16 bg-white border border-slate-200 rounded-xl p-2.5 shadow-md space-y-2">
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search TourOps clients & suppliers by name or email..."
                className="w-full text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-amber-500"
              />
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                {directoryContacts.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-2 text-center">No matching contacts</div>
                ) : (
                  directoryContacts.map((c) => (
                    <button
                      key={c.email}
                      type="button"
                      onClick={() => handleAddContactToField(c.email)}
                      className="w-full text-left px-2 py-1.5 hover:bg-amber-50 flex items-center justify-between text-xs cursor-pointer rounded"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-800">{c.name}</span>{' '}
                        <span className="text-slate-500 font-mono text-[11px]">&lt;{c.email}&gt;</span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 ml-2 shrink-0">{c.type}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Cc / Bcc */}
          {showCcBcc && (
            <>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-500 w-14 shrink-0">Cc</label>
                <input
                  type="text"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className="flex-1 text-xs bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-500 w-14 shrink-0">Bcc</label>
                <input
                  type="text"
                  value={bcc}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="bcc@example.com"
                  className="flex-1 text-xs bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
                />
              </div>
            </>
          )}

          {/* Subject */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500 w-14 shrink-0">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject"
              className="flex-1 text-xs font-semibold bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
            />
          </div>
        </div>

        {/* Body & Attachments Scroll Area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <textarea
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            rows={10}
            placeholder="Write your message..."
            className="w-full text-sm text-slate-900 border border-slate-200 rounded-xl p-3.5 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 leading-relaxed resize-y min-h-[190px]"
          />

          {/* Signature Toggle & Preview */}
          {(signature.text || signature.html) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <FileSignature className="w-3.5 h-3.5 text-amber-600" />
                  <span>Include my personal signature</span>
                </span>
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => setIncludeSignature(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
              </label>
              {includeSignature && (
                <div
                  className="text-xs text-slate-600 pt-2 border-t border-slate-200/80"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeSignatureHtml(
                      signature.html || plainTextToSafeHtml(signature.text)
                    ),
                  }}
                />
              )}
            </div>
          )}

          {/* Quoted Thread Context */}
          {initialData.quotedHtml && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold text-slate-700">
                  {initialData.quotedLabel || 'Include quoted thread context'}
                </span>
                <input
                  type="checkbox"
                  checked={includeQuoted}
                  onChange={(e) => setIncludeQuoted(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
              </label>
              {includeQuoted && (
                <div
                  className="max-h-32 overflow-y-auto text-xs text-slate-500 pt-2 border-t border-slate-200/80"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeEmailHtml(initialData.quotedHtml, {
                      allowRemoteImages: false,
                    }).html,
                  }}
                />
              )}
            </div>
          )}

          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Attachments ({attachments.length})</span>
                <span>{formatBytes(totalAttachmentBytes)} / 18 MB</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.filename}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="font-medium truncate max-w-[200px]">{att.filename}</span>
                    {att.size ? (
                      <span className="text-[11px] text-slate-500">({formatBytes(att.size)})</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Explicit Send Confirmation Bar */}
        {confirmSendOpen && (
          <div className="px-5 py-3 bg-amber-50 border-t border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-amber-950">
              <span className="font-extrabold">Confirm Send:</span> Send{' '}
              <strong>&ldquo;{subject.trim() || '(No subject)'}&rdquo;</strong> to{' '}
              <span className="font-mono">{to.trim()}</span>
              {attachments.length > 0 ? ` with ${attachments.length} attachment(s)` : ''}?
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmedSend}
                disabled={isSending}
                className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 text-amber-400" />
                    <span>Confirm &amp; Send</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSendOpen(false)}
                disabled={isSending}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSending}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-slate-500" />
              <span>Attach Files</span>
            </button>

            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSavingDraft || isSending}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSavingDraft ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{draftId ? 'Update Draft' : 'Save Draft'}</span>
            </button>

            {draftId && (
              <button
                type="button"
                onClick={handleDeleteDraft}
                disabled={isDeletingDraft || isSending}
                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingDraft ? 'Deleting...' : 'Delete Draft'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSending}
              className="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-200/70 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRequestSend}
              disabled={isSending || confirmSendOpen}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Email</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
