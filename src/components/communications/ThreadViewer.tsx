import React, { useEffect, useState } from 'react';
import {
  Archive,
  Inbox,
  MailOpen,
  Mail,
  Reply,
  ReplyAll,
  Forward,
  Paperclip,
  Download,
  RefreshCw,
  ShieldAlert,
  Image as ImageIcon,
  Star,
  Trash2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ArrowLeft,
} from 'lucide-react';
import {
  downloadGmailAttachment,
  GmailMessageDetail,
  GmailThreadDetail,
} from '../../firebase/gmailService';
import {
  extractDisplayName,
  formatBytes,
  sanitizeEmailHtml,
} from '../../utils/emailSanitizer';

interface ThreadViewerProps {
  thread: GmailThreadDetail | null;
  isLoading: boolean;
  myEmail: string;
  onBackMobile?: () => void;
  onRefresh: () => void;
  onReply: (message: GmailMessageDetail) => void;
  onReplyAll: (message: GmailMessageDetail) => void;
  onForward: (message: GmailMessageDetail) => void;
  onEditDraft: (message: GmailMessageDetail) => void;
  onModifyThread: (operation: 'archive' | 'moveToInbox' | 'markRead' | 'markUnread' | 'star' | 'unstar' | 'trash') => Promise<void>;
  isMutating: boolean;
}

function formatMessageDate(dateHeader: string, internalDate: number): string {
  const d = new Date(internalDate || dateHeader);
  if (Number.isNaN(d.getTime())) return dateHeader;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ThreadViewer: React.FC<ThreadViewerProps> = ({
  thread,
  isLoading,
  onBackMobile,
  onRefresh,
  onReply,
  onReplyAll,
  onForward,
  onEditDraft,
  onModifyThread,
  isMutating,
}) => {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [allowRemoteImagesByMsg, setAllowRemoteImagesByMsg] = useState<Record<string, boolean>>({});
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [confirmTrash, setConfirmTrash] = useState(false);

  useEffect(() => {
    setConfirmTrash(false);
    setDownloadError(null);
    setAllowRemoteImagesByMsg({});
    if (thread && thread.messages.length > 0) {
      const initial = new Set<string>();
      // Expand the latest message and any unread or draft messages automatically
      const lastMsg = thread.messages[thread.messages.length - 1];
      initial.add(lastMsg.id);
      for (const m of thread.messages) {
        if (m.isUnread || m.isDraft) {
          initial.add(m.id);
        }
      }
      setExpandedIds(initial);
    } else {
      setExpandedIds(new Set());
    }
  }, [thread?.id]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleDownloadAttachment = async (
    msgId: string,
    attachmentId: string,
    filename: string,
    mimeType: string
  ) => {
    const key = `${msgId}:${attachmentId}`;
    setDownloadingKey(key);
    setDownloadError(null);
    try {
      const res = await downloadGmailAttachment({
        messageId: msgId,
        attachmentId,
        filename,
        mimeType,
      });
      if (!res.ok) {
        setDownloadError(res.error || 'Failed to download attachment.');
      }
    } finally {
      setDownloadingKey(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 gap-3">
        <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
        <span className="text-xs font-semibold">Loading email thread...</span>
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-500 space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
          <Mail className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-bold text-slate-800">Select an email thread</h3>
        <p className="text-xs text-slate-500 max-w-xs">
          Choose a conversation from the list to read the complete thread, inspect attachments, or reply.
        </p>
      </div>
    );
  }

  const latestNonDraft =
    [...thread.messages].reverse().find((m) => !m.isDraft) ||
    thread.messages[thread.messages.length - 1];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-white h-full overflow-hidden">
      {/* Top Action Toolbar */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
              aria-label="Back to thread list"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          {thread.isInInbox ? (
            <button
              type="button"
              onClick={() => onModifyThread('archive')}
              disabled={isMutating}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Archive thread"
            >
              <Archive className="w-3.5 h-3.5 text-slate-500" />
              <span>Archive</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onModifyThread('moveToInbox')}
              disabled={isMutating}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Move back to Inbox"
            >
              <Inbox className="w-3.5 h-3.5 text-slate-500" />
              <span>Move to Inbox</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onModifyThread(thread.isUnread ? 'markRead' : 'markUnread')}
            disabled={isMutating}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title={thread.isUnread ? 'Mark as read' : 'Mark as unread'}
          >
            {thread.isUnread ? (
              <>
                <MailOpen className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Mark Read</span>
              </>
            ) : (
              <>
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Mark Unread</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onModifyThread(thread.isStarred ? 'unstar' : 'star')}
            disabled={isMutating}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
              thread.isStarred
                ? 'bg-amber-50 border-amber-300 text-amber-500'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-400 hover:text-amber-500'
            }`}
            title={thread.isStarred ? 'Remove star' : 'Star thread'}
          >
            <Star className={`w-3.5 h-3.5 ${thread.isStarred ? 'fill-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setConfirmTrash(true)}
            disabled={isMutating}
            className="p-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
            title="Move thread to Trash"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {latestNonDraft && (
            <>
              <button
                type="button"
                onClick={() => onReply(latestNonDraft)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Reply className="w-3.5 h-3.5 text-amber-400" />
                <span>Reply</span>
              </button>
              <button
                type="button"
                onClick={() => onReplyAll(latestNonDraft)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ReplyAll className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden md:inline">Reply All</span>
              </button>
              <button
                type="button"
                onClick={() => onForward(latestNonDraft)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Forward className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden md:inline">Forward</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 cursor-pointer"
            title="Refresh thread"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Confirm Trash Bar */}
      {confirmTrash && (
        <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3 text-xs shrink-0">
          <span className="text-rose-950 font-semibold">
            Move this conversation to Gmail Trash?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setConfirmTrash(false);
                await onModifyThread('trash');
              }}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
            >
              Move to Trash
            </button>
            <button
              type="button"
              onClick={() => setConfirmTrash(false)}
              className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {downloadError && (
        <div className="px-5 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 font-medium flex items-center justify-between shrink-0">
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Subject Header & Messages Scroll */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="space-y-1.5 pb-3 border-b border-slate-200">
          <h2 className="text-lg font-extrabold text-slate-900 leading-snug break-words">
            {thread.subject || '(No subject)'}
          </h2>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              {thread.messages.length} message{thread.messages.length === 1 ? '' : 's'} in thread
            </span>
            {thread.isInInbox && (
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                Inbox
              </span>
            )}
            {!thread.isInInbox && (
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[10px]">
                Archived
              </span>
            )}
          </div>
        </div>

        {/* Chronological Message Cards */}
        <div className="space-y-3">
          {thread.messages.map((msg) => {
            const isExpanded = expandedIds.has(msg.id);
            const allowRemote = Boolean(allowRemoteImagesByMsg[msg.id]);
            const sanitized = msg.bodyHtml
              ? sanitizeEmailHtml(msg.bodyHtml, {
                  allowRemoteImages: allowRemote,
                  inlineImages: msg.inlineImages,
                })
              : null;
            const visibleAttachments = msg.attachments.filter((a) => !a.isInline || !msg.inlineImages[a.contentId || '']);

            return (
              <article
                key={msg.id}
                className={`rounded-xl border transition-all ${
                  msg.isDraft
                    ? 'border-amber-300 bg-amber-50/30'
                    : isExpanded
                    ? 'border-slate-200 bg-white shadow-2xs'
                    : 'border-slate-200/80 bg-slate-50/60 hover:bg-slate-50'
                }`}
              >
                {/* Message Header Row */}
                <div
                  onClick={() => toggleExpanded(msg.id)}
                  className="px-4 py-3 flex items-start justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {extractDisplayName(msg.from) || msg.from || 'Unknown sender'}
                      </span>
                      {msg.isDraft && (
                        <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-black uppercase">
                          Draft
                        </span>
                      )}
                      {msg.isUnread && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" title="Unread" />
                      )}
                      {visibleAttachments.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Paperclip className="w-3 h-3" />
                          {visibleAttachments.length}
                        </span>
                      )}
                    </div>

                    {isExpanded ? (
                      <div className="text-[11px] text-slate-500 mt-1 space-y-0.5 break-all">
                        <div>
                          <span className="font-semibold text-slate-600">From:</span> {msg.from}
                        </div>
                        {msg.to && (
                          <div>
                            <span className="font-semibold text-slate-600">To:</span> {msg.to}
                          </div>
                        )}
                        {msg.cc && (
                          <div>
                            <span className="font-semibold text-slate-600">Cc:</span> {msg.cc}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 truncate mt-0.5">{msg.snippet}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      {formatMessageDate(msg.date, msg.internalDate)}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {/* Expanded Message Body */}
                {isExpanded && (
                  <div className="px-4 pb-4 space-y-3 border-t border-slate-100 pt-3">
                    {/* Draft Edit Bar */}
                    {msg.isDraft && msg.draftId && (
                      <div className="rounded-lg bg-amber-100/70 border border-amber-300 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-amber-950">
                          This message is an unsent Gmail draft.
                        </span>
                        <button
                          type="button"
                          onClick={() => onEditDraft(msg)}
                          className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                          <span>Edit Draft</span>
                        </button>
                      </div>
                    )}

                    {/* Tracking Image & Remote Content Privacy Notice */}
                    {sanitized &&
                      (sanitized.blockedRemoteImages > 0 || sanitized.blockedTrackingPixels > 0) && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                              Privacy protection:{' '}
                              {sanitized.blockedRemoteImages > 0 && (
                                <strong>
                                  {sanitized.blockedRemoteImages} remote image
                                  {sanitized.blockedRemoteImages === 1 ? '' : 's'} blocked
                                </strong>
                              )}
                              {sanitized.blockedRemoteImages > 0 && sanitized.blockedTrackingPixels > 0
                                ? ' and '
                                : ''}
                              {sanitized.blockedTrackingPixels > 0 && (
                                <strong>
                                  {sanitized.blockedTrackingPixels} tracking pixel
                                  {sanitized.blockedTrackingPixels === 1 ? '' : 's'} stripped
                                </strong>
                              )}
                              .
                            </span>
                          </div>
                          {sanitized.blockedRemoteImages > 0 && !allowRemote && (
                            <button
                              type="button"
                              onClick={() =>
                                setAllowRemoteImagesByMsg((prev) => ({ ...prev, [msg.id]: true }))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>Load Remote Images</span>
                            </button>
                          )}
                        </div>
                      )}

                    {/* Sanitized Email Content */}
                    <div className="overflow-x-auto text-sm text-slate-800 leading-relaxed break-words">
                      {sanitized && sanitized.html ? (
                        <div
                          className="prose prose-sm max-w-none prose-a:text-sky-700 prose-a:underline prose-blockquote:border-slate-300 prose-blockquote:text-slate-600"
                          dangerouslySetInnerHTML={{ __html: sanitized.html }}
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 leading-relaxed">
                          {msg.bodyText || msg.snippet || '(Empty message)'}
                        </pre>
                      )}
                    </div>

                    {/* Attachments */}
                    {visibleAttachments.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Attachments ({visibleAttachments.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {visibleAttachments.map((att) => {
                            const key = `${msg.id}:${att.attachmentId}`;
                            const isDl = downloadingKey === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  handleDownloadAttachment(
                                    msg.id,
                                    att.attachmentId,
                                    att.filename,
                                    att.mimeType
                                  )
                                }
                                disabled={isDl}
                                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-xs text-slate-800 transition-colors cursor-pointer disabled:opacity-60"
                              >
                                {isDl ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
                                ) : (
                                  <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                )}
                                <span className="font-semibold truncate max-w-[200px]">
                                  {att.filename}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {formatBytes(att.size)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Per-Message Reply / Reply All / Forward Footer */}
                    {!msg.isDraft && (
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onReply(msg)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>Reply</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onReplyAll(msg)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ReplyAll className="w-3.5 h-3.5" />
                          <span>Reply All</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onForward(msg)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Forward className="w-3.5 h-3.5" />
                          <span>Forward</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
