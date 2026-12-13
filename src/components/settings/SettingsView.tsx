import React, { useEffect, useState } from 'react';
import {
  Mail,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Link2,
  Unlink,
  Save,
  Lock,
  Sparkles,
  FileSignature,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  connectGmailWithPopup,
  disconnectGmailAccount,
  getGmailConnectionStatus,
  GmailConnectionStatus,
  saveGmailSignature,
} from '../../firebase/gmailService';
import { plainTextToSafeHtml, sanitizeSignatureHtml } from '../../utils/emailSanitizer';
import { refreshMailNotificationsNow } from '../../hooks/useMailNotifications';

export const SettingsView: React.FC = () => {
  const { currentUser, firebaseUser, setActiveView } = useApp();

  const [status, setStatus] = useState<GmailConnectionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);

  // Signature state
  const [sigEnabled, setSigEnabled] = useState(false);
  const [sigText, setSigText] = useState('');
  const [sigMode, setSigMode] = useState<'plain' | 'html'>('plain');
  const [sigHtml, setSigHtml] = useState('');
  const [isSavingSig, setIsSavingSig] = useState(false);

  // Feedback banners
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const isGoogleSsoSignedIn = Boolean(firebaseUser && firebaseUser.email);

  const loadStatus = async () => {
    setIsLoading(true);
    const res = await getGmailConnectionStatus();
    setStatus(res);
    setSigEnabled(Boolean(res.signature?.enabled));
    setSigText(res.signature?.text || '');
    setSigHtml(res.signature?.html || '');
    if (res.signature?.html && !res.signature?.text) {
      setSigMode('html');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    if (isGoogleSsoSignedIn) {
      loadStatus();
    } else {
      setIsLoading(false);
    }
  }, [firebaseUser?.uid]);

  const handleConnectGmail = async () => {
    setFeedback(null);
    setIsConnecting(true);
    try {
      const result = await connectGmailWithPopup();
      if (result.ok) {
        setFeedback({ type: 'success', message: result.message });
        await loadStatus();
        void refreshMailNotificationsNow(true);
      } else {
        setFeedback({ type: 'error', message: result.message });
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setFeedback(null);
    setIsDisconnecting(true);
    try {
      const res = await disconnectGmailAccount();
      if (res.ok) {
        setShowDisconnectConfirm(false);
        setFeedback({
          type: 'success',
          message: 'Your Gmail account has been disconnected and encrypted OAuth tokens were removed from the server.',
        });
        await loadStatus();
        void refreshMailNotificationsNow(true);
      } else {
        setFeedback({ type: 'error', message: res.error || 'Could not disconnect Gmail account.' });
      }
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleInsertIpcsTemplate = () => {
    const name = currentUser?.name || firebaseUser?.displayName || 'Team Member';
    const role = currentUser?.role || 'Tour Operations';
    const email = firebaseUser?.email || currentUser?.email || '';
    const phone = currentUser?.phone || '';

    const plain = [
      'Best regards,',
      name,
      `${role} | IPCS TourOps`,
      ...(phone ? [`Tel: ${phone}`] : []),
      ...(email ? [email] : []),
    ].join('\n');

    const html = [
      `<div style="font-family: Arial, sans-serif; font-size: 13px; color: #1e293b; line-height: 1.5;">`,
      `<div>Best regards,</div>`,
      `<div style="margin-top: 6px; font-weight: 700; color: #0f172a;">${name}</div>`,
      `<div style="color: #475569;">${role} &middot; IPCS</div>`,
      ...(phone ? [`<div style="color: #475569;">Tel: ${phone}</div>`] : []),
      ...(email
        ? [`<div><a href="mailto:${email}" style="color: #0369a1; text-decoration: none;">${email}</a></div>`]
        : []),
      `</div>`,
    ].join('');

    setSigEnabled(true);
    setSigText(plain);
    setSigHtml(html);
  };

  const handleSaveSignature = async () => {
    setFeedback(null);
    setIsSavingSig(true);
    try {
      const finalHtml =
        sigMode === 'html'
          ? sanitizeSignatureHtml(sigHtml)
          : sigText.trim()
          ? `<div style="font-family: Arial, sans-serif; font-size: 13px; color: #1e293b; line-height: 1.5;">${plainTextToSafeHtml(
              sigText
            )}</div>`
          : '';
      const finalText = sigText;

      const res = await saveGmailSignature({
        enabled: sigEnabled,
        text: finalText,
        html: finalHtml,
      });

      if (res.ok) {
        setSigHtml(finalHtml);
        setFeedback({ type: 'success', message: 'Your individual email signature has been saved.' });
      } else {
        setFeedback({ type: 'error', message: res.error || 'Could not save signature.' });
      }
    } finally {
      setIsSavingSig(false);
    }
  };

  const previewHtml = sanitizeSignatureHtml(
    sigMode === 'html'
      ? sigHtml
      : sigText.trim()
      ? `<div style="font-family: Arial, sans-serif; font-size: 13px; color: #1e293b; line-height: 1.5;">${plainTextToSafeHtml(
          sigText
        )}</div>`
      : ''
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Account &amp; Gmail Settings
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Connect your personal Google Workspace Gmail mailbox and configure your individual email signature.
          </p>
        </div>

        {status?.connected && (
          <button
            type="button"
            onClick={() => setActiveView('communications')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Mail className="w-4 h-4 text-amber-400" />
            <span>Open Mail</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 border text-sm flex items-start gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 font-medium">{feedback.message}</div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Guard when user logged in via local password rather than Google Workspace SSO */}
      {!isGoogleSsoSignedIn ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-amber-950 font-bold text-base">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <span>Google Workspace Sign-In Required</span>
          </div>
          <p className="text-sm text-amber-900 leading-relaxed">
            You are currently viewing TourOps 360 with a local session. To securely connect your individual Gmail
            account (<strong>josh@pizazzisrael.com</strong> or <strong>hagar@pizazzisrael.com</strong>), please log
            out and sign in using your company Google Workspace account.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Gmail OAuth Connection */}
          <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Google Workspace Gmail</h2>
                  <p className="text-xs text-slate-500">Individual employee mailbox connection</p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadStatus}
                disabled={isLoading}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
                title="Refresh connection status"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="p-6 space-y-5 flex-1">
              {/* Signed-in Employee Identity */}
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Signed-In Employee Account
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {currentUser?.name || firebaseUser?.displayName || 'IPCS Staff'}
                </div>
                <div className="text-xs font-mono text-slate-600">{firebaseUser?.email}</div>
              </div>

              {/* Connection Status Block */}
              {isLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Checking your Gmail connection status...</span>
                </div>
              ) : status && !status.ok ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-1.5">
                  <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>Gmail Service Unavailable</span>
                  </div>
                  <p className="text-xs text-rose-800">{status.error}</p>
                  {status.guidance && <p className="text-xs text-rose-700">{status.guidance}</p>}
                </div>
              ) : status?.connected ? (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Connected</span>
                    </span>
                    <span className="text-[11px] font-mono text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                      {status.gmailEmail}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-emerald-900/80 pt-1 border-t border-emerald-200/70">
                    <div>
                      <span className="block text-emerald-700 font-semibold">Connected</span>
                      <span>
                        {status.connectedAt
                          ? new Date(status.connectedAt).toLocaleDateString(undefined, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })
                          : 'Active'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-emerald-700 font-semibold">Last Token Sync</span>
                      <span>
                        {status.lastSyncedAt
                          ? new Date(status.lastSyncedAt).toLocaleTimeString(undefined, {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Just now'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : status?.reauthRequired ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                  <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Re-Authorization Needed</span>
                  </div>
                  <p className="text-xs text-amber-900">
                    Your previous Gmail authorization expired or was revoked. Reconnect{' '}
                    <strong>{firebaseUser?.email}</strong> to resume mailbox access.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 space-y-1.5">
                  <div className="text-xs font-bold text-slate-800">Not Connected</div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Connect <strong>{firebaseUser?.email}</strong> to read, search, compose, reply, forward, and
                    archive emails directly inside TourOps 360.
                  </p>
                </div>
              )}

              {/* Security & Isolation Assurance */}
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 space-y-2 text-xs text-slate-600">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Private Mailbox Isolation &amp; Security</span>
                </div>
                <ul className="space-y-1.5 list-disc list-inside text-[11px] leading-relaxed">
                  <li>Only <strong>{firebaseUser?.email}</strong> can access your connected mailbox.</li>
                  <li>OAuth refresh tokens are encrypted with AES-256-GCM on the server and never sent to browsers.</li>
                  <li>You can disconnect and revoke access at any time with one click.</li>
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 space-y-3">
                {!status?.connected ? (
                  <button
                    type="button"
                    onClick={handleConnectGmail}
                    disabled={isConnecting || isLoading}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    {isConnecting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                        <span>Waiting for Google Authorization...</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4 text-amber-400" />
                        <span>Connect My Gmail Account ({firebaseUser?.email})</span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConnectGmail}
                        disabled={isConnecting}
                        className="flex-1 py-2 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                        <span>Re-Authorize</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDisconnectConfirm(true)}
                        disabled={isDisconnecting}
                        className="flex-1 py-2 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Disconnect Gmail</span>
                      </button>
                    </div>

                    {showDisconnectConfirm && (
                      <div className="rounded-xl bg-rose-50 border border-rose-300 p-3.5 space-y-2.5">
                        <p className="text-xs text-rose-950 font-semibold">
                          Disconnect {status.gmailEmail} from TourOps 360? This revokes the app&apos;s OAuth token and
                          deletes stored server credentials. Your emails in Gmail remain untouched.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleDisconnectGmail}
                            disabled={isDisconnecting}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isDisconnecting ? 'Disconnecting...' : 'Confirm Disconnect'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDisconnectConfirm(false)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Right Column: Individual Email Signature */}
          <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center">
                  <FileSignature className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Individual Email Signature</h2>
                  <p className="text-xs text-slate-500">Appended automatically when you compose or reply</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleInsertIpcsTemplate}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Use IPCS Template</span>
              </button>
            </div>

            <div className="p-6 space-y-4 flex-1 flex flex-col">
              {/* Toggle */}
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors">
                <div>
                  <div className="text-xs font-bold text-slate-900">Automatically include my signature</div>
                  <div className="text-[11px] text-slate-500">
                    Saved privately for {firebaseUser?.email}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={sigEnabled}
                  onChange={(e) => setSigEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                />
              </label>

              {/* Mode Switch */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setSigMode('plain')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    sigMode === 'plain' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Plain Text
                </button>
                <button
                  type="button"
                  onClick={() => setSigMode('html')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    sigMode === 'html' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Formatted HTML
                </button>
              </div>

              {sigMode === 'plain' ? (
                <textarea
                  value={sigText}
                  onChange={(e) => setSigText(e.target.value)}
                  rows={6}
                  placeholder={`Best regards,\n${currentUser?.name || 'Your Name'}\nIPCS TourOps\n${firebaseUser?.email || ''}`}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 font-sans"
                />
              ) : (
                <textarea
                  value={sigHtml}
                  onChange={(e) => setSigHtml(e.target.value)}
                  rows={6}
                  placeholder="<b>Your Name</b><br />Tour Operations | IPCS"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500 font-mono"
                />
              )}

              {/* Live Preview */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>Sanitized Signature Preview</span>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 min-h-[84px] text-xs text-slate-700">
                  {previewHtml ? (
                    <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                  ) : (
                    <span className="text-slate-400 italic">No signature configured yet.</span>
                  )}
                </div>
              </div>

              <div className="pt-2 mt-auto">
                <button
                  type="button"
                  onClick={handleSaveSignature}
                  disabled={isSavingSig || isLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  {isSavingSig ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Saving Signature...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Save My Email Signature</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
