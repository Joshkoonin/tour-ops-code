import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Mail,
  Send,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import { Itinerary, ItineraryGuideConfig } from '../../types';
import {
  buildGuideLiveLink,
  generateStrongGuidePassword,
  getItineraryGuideConfig,
  isValidGuideEmail,
  removeItineraryGuideAccess,
  setupItineraryGuideAccess,
} from '../../firebase/guideService';

interface GuideAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: Itinerary;
  staffEmail: string;
  staffName: string;
  onTripGuideUpdated: (updates: { hasGuideAccess: boolean; guideSalt?: string }) => Promise<void> | void;
  onPreviewGuidePortal: (tripId: string) => void;
}

export const GuideAccessModal: React.FC<GuideAccessModalProps> = ({
  isOpen,
  onClose,
  trip,
  staffEmail,
  staffName,
  onTripGuideUpdated,
  onPreviewGuidePortal,
}) => {
  const [config, setConfig] = useState<ItineraryGuideConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  const [guideNameInput, setGuideNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [lastIssuedPassword, setLastIssuedPassword] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedDispatch, setCopiedDispatch] = useState(false);

  useEffect(() => {
    if (!isOpen || !trip?.id) return;
    let mounted = true;
    setIsLoadingConfig(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setLastIssuedPassword(null);

    getItineraryGuideConfig(trip.id)
      .then((loaded) => {
        if (!mounted) return;
        setConfig(loaded);
        setGuideNameInput(loaded?.guideName || trip.guideName || '');
        setEmailInput(loaded?.guideEmail || '');
        setPasswordInput('');
      })
      .finally(() => {
        if (mounted) setIsLoadingConfig(false);
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, trip?.id, trip?.guideName]);

  if (!isOpen) return null;

  const guideLink = buildGuideLiveLink(trip.id);

  const handleSaveGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);

    if (!isValidGuideEmail(emailInput)) {
      setErrorMsg('Please enter a valid guide email address.');
      return;
    }
    if (!passwordInput || passwordInput.length < 6) {
      setErrorMsg('Guide password must be at least 6 characters.');
      return;
    }

    setIsSaving(true);
    try {
      const issuedPassword = passwordInput;
      const result = await setupItineraryGuideAccess({
        tripId: trip.id,
        email: emailInput,
        password: issuedPassword,
        guideName: guideNameInput.trim() || trip.guideName || 'Tour Guide',
        existingConfig: config,
        updatedBy: staffName || staffEmail,
      });

      setConfig(result.config);
      setLastIssuedPassword(issuedPassword);
      setPasswordInput('');
      await onTripGuideUpdated({
        hasGuideAccess: true,
        guideSalt: result.guideSalt,
      });

      setNoticeMsg(
        `Guide credentials saved for ${result.config.guideEmail}. Share the Guide Live Link below — they will only see this tour (with zero pricing) plus all Participant Information & Rooming Lists.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save guide credentials.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRevokeGuide = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsSaving(true);
    try {
      await removeItineraryGuideAccess({ tripId: trip.id, existingConfig: config });
      setConfig(null);
      setEmailInput('');
      setPasswordInput('');
      setLastIssuedPassword(null);
      await onTripGuideUpdated({
        hasGuideAccess: false,
        guideSalt: undefined,
      });
      setNoticeMsg('Guide portal access has been revoked for this tour.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to revoke guide credentials.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(guideLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyDispatch = () => {
    const recipientName = config?.guideName || guideNameInput.trim() || 'Guide';
    const lines = [
      `Hi ${recipientName},`,
      '',
      `Here is your dedicated Guide Portal live link for "${trip.title}" (${trip.code}):`,
      guideLink,
      '',
      `Login Email: ${config?.guideEmail || emailInput.trim()}`,
    ];
    if (lastIssuedPassword) {
      lines.push(`Password: ${lastIssuedPassword}`);
    } else {
      lines.push(`Password: (Use the password issued to you)`);
    }
    lines.push(
      '',
      'Inside the Guide Portal you will find the live daily schedule, venue addresses, contact phone numbers, activity notes, full participant information (dietary, medical, Shabbat, passports & insurance), and hotel rooming lists.'
    );
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedDispatch(true);
    setTimeout(() => setCopiedDispatch(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/30 text-teal-300 flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">
                Tour Guide Credentials &amp; Live Link
              </h3>
              <p className="text-xs text-slate-400">
                {trip.code} &bull; {trip.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Access Scope Info Box */}
          <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-2xl text-xs text-teal-950 space-y-1">
            <div className="font-extrabold flex items-center gap-1.5 text-teal-900">
              <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
              <span>What the Tour Guide Can &amp; Cannot See</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-teal-900/90">
              <li>
                <strong>Scoped strictly to this tour:</strong> Cannot access other trips or staff tools.
              </li>
              <li>
                <strong>Zero pricing visibility:</strong> All client prices, agency costs, room rates, and invoices are completely hidden.
              </li>
              <li>
                <strong>Full operational access:</strong> Sees daily schedule, activity addresses, contact phone numbers, activity notes, hotel contacts, plus all Participant Information (passports, insurance, dietary, Shabbat, medical) and Hotel Rooming Lists.
              </li>
            </ul>
          </div>

          {isLoadingConfig ? (
            <p className="text-xs text-slate-500">Loading guide access settings...</p>
          ) : (
            <>
              {/* Active Guide Banner + Live Link */}
              {config && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <div className="text-xs font-extrabold text-emerald-950">
                          Active Guide Login: {config.guideName ? `${config.guideName} (` : ''}
                          {config.guideEmail}
                          {config.guideName ? ')' : ''}
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          Credentials are stored securely as a salted hash. Set a new password below to rotate access.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRevokeGuide}
                      disabled={isSaving}
                      className="px-3 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Revoke Access</span>
                    </button>
                  </div>

                  {/* Guide Live Link Box */}
                  <div className="p-3 bg-white rounded-xl border border-emerald-200 space-y-2">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                      <Link2 className="w-3 h-3 text-teal-600" />
                      <span>Dedicated Guide Live Link</span>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={guideLink}
                        onFocus={(e) => e.target.select()}
                        className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="px-3 py-1.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied Link</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleCopyDispatch}
                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedDispatch ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied Invite Message!</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Copy Invite Message (WhatsApp / Email)</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPreviewGuidePortal(trip.id);
                        }}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-teal-600" />
                        <span>Open Guide Portal</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Credentials Form */}
              <form
                onSubmit={handleSaveGuide}
                className="space-y-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    {config ? 'Update Guide Credentials or Reset Password' : 'Issue Tour Guide Credentials'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordInput(generateStrongGuidePassword());
                      setShowPassword(true);
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-teal-50 text-teal-700 border border-teal-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Generate Password</span>
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
                    <User className="w-3 h-3 text-teal-600" />
                    <span>Guide Name (Optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="e.g. Avi Mizrahi"
                    value={guideNameInput}
                    onChange={(e) => setGuideNameInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-teal-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
                      <Mail className="w-3 h-3 text-teal-600" />
                      <span>Guide Email Address *</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="guide@example.com"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
                      <KeyRound className="w-3 h-3 text-teal-600" />
                      <span>{config ? 'New Guide Password *' : 'Guide Password *'}</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Minimum 6 characters"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        autoComplete="new-password"
                        className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono outline-none focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {errorMsg}
                  </div>
                )}

                {noticeMsg && (
                  <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-start gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{noticeMsg}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  {!config && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPreviewGuidePortal(trip.id);
                      }}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      Preview Guide Portal
                    </button>
                  )}
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-extrabold rounded-xl shadow-xs transition-colors cursor-pointer"
                    >
                      {isSaving
                        ? 'Saving...'
                        : config
                        ? 'Update Guide Credentials'
                        : 'Issue Guide Credentials & Link'}
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
