import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import { Itinerary, ItineraryReviewComment, ItineraryReviewerConfig } from '../../types';
import {
  addItineraryReviewComment,
  deleteItineraryReviewComment,
  getItineraryReviewerConfig,
  removeItineraryReviewer,
  setupItineraryReviewer,
  subscribeReviewCommentsForStaff,
  toggleResolveReviewComment,
} from '../../firebase/reviewerService';
import {
  generateStrongReviewerPassword,
  validateReviewerSetupFields,
} from './ReviewerSetupFields';

interface ItineraryReviewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: Itinerary;
  staffEmail: string;
  staffName: string;
  onTripReviewerUpdated: (updates: { hasReviewer: boolean; reviewerSalt?: string }) => Promise<void> | void;
}

export const ItineraryReviewerModal: React.FC<ItineraryReviewerModalProps> = ({
  isOpen,
  onClose,
  trip,
  staffEmail,
  staffName,
  onTripReviewerUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'comments' | 'access'>('comments');
  const [config, setConfig] = useState<ItineraryReviewerConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configNotice, setConfigNotice] = useState<string | null>(null);

  const [comments, setComments] = useState<ItineraryReviewComment[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<'general' | string>('general');
  const [isPosting, setIsPosting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !trip?.id) return;
    let mounted = true;
    setIsLoadingConfig(true);
    getItineraryReviewerConfig(trip.id)
      .then((loaded) => {
        if (!mounted) return;
        setConfig(loaded);
        setEmailInput(loaded?.reviewerEmail || '');
        setPasswordInput('');
        setActiveTab(loaded ? 'comments' : 'access');
      })
      .finally(() => {
        if (mounted) setIsLoadingConfig(false);
      });

    const unsub = subscribeReviewCommentsForStaff(trip.id, (items) => {
      if (mounted) setComments(items);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [isOpen, trip?.id]);

  if (!isOpen) return null;

  const handleSaveReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setConfigNotice(null);

    const validationError = validateReviewerSetupFields(emailInput, passwordInput);
    if (validationError) {
      setConfigError(validationError);
      return;
    }
    if (!emailInput.trim() || !passwordInput) {
      setConfigError('Enter both a reviewer email address and a password (at least 6 characters).');
      return;
    }

    setIsSavingConfig(true);
    try {
      const result = await setupItineraryReviewer({
        tripId: trip.id,
        email: emailInput,
        password: passwordInput,
        existingConfig: config,
        updatedBy: staffName || staffEmail,
      });
      setConfig(result.config);
      setPasswordInput('');
      await onTripReviewerUpdated({
        hasReviewer: true,
        reviewerSalt: result.reviewerSalt,
      });
      setConfigNotice(
        `Reviewer access saved for ${result.config.reviewerEmail}. They can now sign in via "Login as Reviewer" on the live link.`
      );
    } catch (err: any) {
      setConfigError(err?.message || 'Failed to save reviewer access.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleRemoveReviewer = async () => {
    setConfigError(null);
    setConfigNotice(null);
    setIsSavingConfig(true);
    try {
      await removeItineraryReviewer({ tripId: trip.id, existingConfig: config });
      setConfig(null);
      setEmailInput('');
      setPasswordInput('');
      await onTripReviewerUpdated({
        hasReviewer: false,
        reviewerSalt: undefined,
      });
      setConfigNotice('Reviewer login has been removed for this itinerary.');
    } catch (err: any) {
      setConfigError(err?.message || 'Failed to remove reviewer access.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handlePostStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    setCommentError(null);
    if (!replyText.trim()) return;
    if (!config?.commentKey) {
      setCommentError('Set up a reviewer first before posting a staff reply.');
      return;
    }

    setIsPosting(true);
    try {
      let scope: 'general' | 'activity' = 'general';
      let dayId: string | undefined;
      let dayNumber: number | undefined;
      let activityId: string | undefined;
      let activityTitle: string | undefined;

      if (replyTarget !== 'general') {
        for (const day of trip.days) {
          const found = day.activities.find((a) => a.id === replyTarget);
          if (found) {
            scope = 'activity';
            dayId = day.id;
            dayNumber = day.dayNumber;
            activityId = found.id;
            activityTitle = found.title;
            break;
          }
        }
      }

      await addItineraryReviewComment({
        tripId: trip.id,
        scope,
        dayId,
        dayNumber,
        activityId,
        activityTitle,
        authorType: 'staff',
        authorEmail: staffEmail || 'staff@tourops360.com',
        authorName: staffName || 'Staff Member',
        content: replyText,
        commentKey: config.commentKey,
      });
      setReplyText('');
    } catch (err: any) {
      setCommentError(err?.message || 'Failed to post reply.');
    } finally {
      setIsPosting(false);
    }
  };

  const generalComments = comments.filter((c) => c.scope === 'general');
  const activityComments = comments.filter((c) => c.scope === 'activity');
  const openCount = comments.filter((c) => !c.resolved).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">
                Reviewer Access &amp; Private Comments
              </h3>
              <p className="text-xs text-slate-400">
                {trip.title} &bull; Visible only to the assigned reviewer and logged-in staff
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

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('comments')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'comments'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Reviewer Comments ({comments.length})</span>
            {openCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                {openCount} open
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('access')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'access'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Reviewer Credentials</span>
            {config && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                Active
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeTab === 'access' ? (
            <div className="space-y-4">
              {isLoadingConfig ? (
                <p className="text-xs text-slate-500">Loading reviewer configuration...</p>
              ) : (
                <>
                  {config && (
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <UserCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                        <div>
                          <div className="text-xs font-extrabold text-emerald-950">
                            Assigned Reviewer: {config.reviewerEmail}
                          </div>
                          <div className="text-[11px] text-emerald-700">
                            Password is stored securely as a salted hash. Enter a new password below to rotate credentials.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveReviewer}
                        disabled={isSavingConfig}
                        className="px-3 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove Reviewer</span>
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleSaveReviewer} className="space-y-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        {config ? 'Update Reviewer Email or Reset Password' : 'Assign Reviewer to Itinerary'}
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordInput(generateStrongReviewerPassword());
                          setShowPassword(true);
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>Generate Password</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
                          <Mail className="w-3 h-3 text-indigo-600" />
                          <span>Reviewer Email Address</span>
                        </label>
                        <input
                          type="email"
                          required
                          placeholder="reviewer@organization.com"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
                          <KeyRound className="w-3 h-3 text-indigo-600" />
                          <span>{config ? 'New Reviewer Password' : 'Reviewer Password'}</span>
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
                            className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono outline-none focus:border-indigo-500"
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

                    {configError && (
                      <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                        {configError}
                      </div>
                    )}
                    {configNotice && (
                      <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{configNotice}</span>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingConfig}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold rounded-xl transition-colors cursor-pointer"
                      >
                        {isSavingConfig ? 'Saving...' : config ? 'Update Reviewer Credentials' : 'Save Reviewer Access'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {comments.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-2xl">
                  <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">No reviewer comments yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {config
                      ? `When ${config.reviewerEmail} signs in via "Login as Reviewer" on the live link and leaves comments, they will appear here in real time.`
                      : 'Assign a reviewer under the Reviewer Credentials tab to enable private commenting on the live link.'}
                  </p>
                </div>
              ) : (
                <>
                  {generalComments.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        General Itinerary Comments ({generalComments.length})
                      </h4>
                      {generalComments.map((c) => (
                        <div
                          key={c.id}
                          className={`p-3.5 rounded-2xl border ${
                            c.resolved
                              ? 'bg-slate-50 border-slate-200 opacity-75'
                              : c.authorType === 'staff'
                              ? 'bg-amber-50/60 border-amber-200'
                              : 'bg-indigo-50/60 border-indigo-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                  c.authorType === 'staff'
                                    ? 'bg-amber-200 text-amber-950'
                                    : 'bg-indigo-600 text-white'
                                }`}
                              >
                                {c.authorType === 'staff' ? 'Staff' : 'Reviewer'}
                              </span>
                              <span className="text-xs font-bold text-slate-900">{c.authorName}</span>
                              <span className="text-[11px] text-slate-400">
                                {new Date(c.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleResolveReviewComment(c.id, !c.resolved)}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                  c.resolved
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {c.resolved ? 'Resolved' : 'Mark Resolved'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteItineraryReviewComment(c.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Delete comment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {c.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {activityComments.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        Item-Specific Comments ({activityComments.length})
                      </h4>
                      {activityComments.map((c) => (
                        <div
                          key={c.id}
                          className={`p-3.5 rounded-2xl border ${
                            c.resolved
                              ? 'bg-slate-50 border-slate-200 opacity-75'
                              : c.authorType === 'staff'
                              ? 'bg-amber-50/60 border-amber-200'
                              : 'bg-white border-indigo-200 shadow-2xs'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-amber-400 text-[10px] font-bold">
                                Day {c.dayNumber || '?'} &bull; {c.activityTitle || 'Itinerary Item'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                  c.authorType === 'staff'
                                    ? 'bg-amber-200 text-amber-950'
                                    : 'bg-indigo-600 text-white'
                                }`}
                              >
                                {c.authorType === 'staff' ? 'Staff' : 'Reviewer'}
                              </span>
                              <span className="text-xs font-bold text-slate-900">{c.authorName}</span>
                              <span className="text-[11px] text-slate-400">
                                {new Date(c.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleResolveReviewComment(c.id, !c.resolved)}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                  c.resolved
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {c.resolved ? 'Resolved' : 'Mark Resolved'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteItineraryReviewComment(c.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Delete comment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {c.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Staff Reply Form */}
              {config && (
                <form
                  onSubmit={handlePostStaffReply}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Post Staff Reply (Visible to Reviewer &amp; Staff)
                    </span>
                    <select
                      value={replyTarget}
                      onChange={(e) => setReplyTarget(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-700"
                    >
                      <option value="general">General (Top of Itinerary)</option>
                      {trip.days.map((day) =>
                        day.activities.map((act) => (
                          <option key={act.id} value={act.id}>
                            Day {day.dayNumber}: {act.title}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={3000}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply for the reviewer..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-500"
                  />
                  {commentError && (
                    <div className="text-xs font-semibold text-red-700">{commentError}</div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isPosting || !replyText.trim()}
                      className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isPosting ? 'Posting...' : 'Post Staff Reply'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
