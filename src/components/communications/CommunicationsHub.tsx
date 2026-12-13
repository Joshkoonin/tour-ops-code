import React, { useCallback, useEffect, useState } from 'react';
import {
  Mail,
  Inbox,
  Send,
  FileEdit,
  Archive,
  Star,
  Layers,
  Search,
  RefreshCw,
  Plus,
  Paperclip,
  Settings,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  MailOpen,
  X,
  Link2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  connectGmailWithPopup,
  getGmailConnectionStatus,
  getGmailThread,
  GmailConnectionStatus,
  GmailFolder,
  GmailMessageDetail,
  GmailThreadDetail,
  GmailThreadSummary,
  listGmailThreads,
  modifyGmailThread,
} from '../../firebase/gmailService';
import {
  buildReplyAllRecipients,
  extractDisplayName,
  formatSubjectPrefix,
  plainTextToSafeHtml,
  sanitizeEmailHtml,
} from '../../utils/emailSanitizer';
import { ComposerInitialData, EmailComposerModal } from './EmailComposerModal';
import { ThreadViewer } from './ThreadViewer';
import {
  clearNewEmailIndicator,
  publishMailUnreadState,
} from '../../hooks/useMailNotifications';

function formatListDate(internalDate: number): string {
  const d = new Date(internalDate);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export const CommunicationsHub: React.FC = () => {
  const { firebaseUser, setActiveView } = useApp();
  const isGoogleSsoSignedIn = Boolean(firebaseUser && firebaseUser.email);

  const [connStatus, setConnStatus] = useState<GmailConnectionStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);

  const [folder, setFolder] = useState<GmailFolder>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [filterUnreadOnly, setFilterUnreadOnly] = useState(false);
  const [filterHasAttachment, setFilterHasAttachment] = useState(false);

  const [threads, setThreads] = useState<GmailThreadSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ inboxUnread: number; draftsTotal: number }>({
    inboxUnread: 0,
    draftsTotal: 0,
  });
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<GmailThreadDetail | null>(null);
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [isMutatingThread, setIsMutatingThread] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerData, setComposerData] = useState<ComposerInitialData | null>(null);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const buildEffectiveQuery = useCallback(
    (base: string, unread: boolean, hasAtt: boolean) => {
      const parts = [base.trim()];
      if (unread) parts.push('is:unread');
      if (hasAtt) parts.push('has:attachment');
      return parts.filter(Boolean).join(' ').trim();
    },
    []
  );

  const fetchStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    const res = await getGmailConnectionStatus();
    setConnStatus(res);
    setIsLoadingStatus(false);
    return res;
  }, []);

  const fetchThreads = useCallback(
    async (opts: {
      targetFolder?: GmailFolder;
      query?: string;
      pageToken?: string;
      append?: boolean;
    } = {}) => {
      const f = opts.targetFolder ?? folder;
      const q = opts.query ?? buildEffectiveQuery(activeQuery, filterUnreadOnly, filterHasAttachment);
      if (opts.append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingList(true);
      }

      const res = await listGmailThreads({
        folder: f,
        query: q,
        pageToken: opts.pageToken,
        maxResults: 25,
      });

      if (opts.append) {
        setIsLoadingMore(false);
      } else {
        setIsLoadingList(false);
      }

      if (!res.ok) {
        if (res.code === 'REAUTH_REQUIRED' || res.code === 'NOT_CONNECTED') {
          await fetchStatus();
        }
        setBanner({ type: 'error', message: res.error || 'Could not load emails.' });
        return;
      }

      setThreads((prev) => (opts.append ? [...prev, ...res.threads] : res.threads));
      setNextPageToken(res.nextPageToken);
      if (res.counts) {
        setCounts(res.counts);
        const firstUnread =
          f === 'INBOX' ? res.threads.find((t) => t.isUnread) || null : undefined;
        publishMailUnreadState({
          connected: true,
          unreadCount: res.counts.inboxUnread,
          ...(firstUnread !== undefined
            ? {
                latestUnread: firstUnread
                  ? {
                      threadId: firstUnread.threadId,
                      from: firstUnread.from,
                      fromName: extractDisplayName(firstUnread.from) || firstUnread.from,
                      subject: firstUnread.subject,
                      snippet: firstUnread.snippet,
                      internalDate: firstUnread.internalDate,
                    }
                  : null,
              }
            : {}),
          clearNewFlag: true,
        });
      }
    },
    [folder, activeQuery, filterUnreadOnly, filterHasAttachment, buildEffectiveQuery, fetchStatus]
  );

  const openThread = useCallback(
    async (threadId: string, options?: { openDraftDirectly?: boolean; draftId?: string }) => {
      setSelectedThreadId(threadId);
      setIsLoadingThread(true);
      setBanner(null);

      const res = await getGmailThread(threadId);
      setIsLoadingThread(false);

      if (!res.ok || !res.thread) {
        setBanner({ type: 'error', message: res.error || 'Could not load thread.' });
        return;
      }

      setActiveThread(res.thread);

      // Automatically mark unread thread as read when opened (unless viewing Drafts)
      if (res.thread.isUnread && !options?.openDraftDirectly) {
        modifyGmailThread(threadId, 'markRead').then((modRes) => {
          if (modRes.ok) {
            setThreads((prev) =>
              prev.map((t) => (t.threadId === threadId ? { ...t, isUnread: false } : t))
            );
            setActiveThread((prev) => (prev && prev.id === threadId ? { ...prev, isUnread: false } : prev));
            setCounts((prev) => {
              const nextUnread = Math.max(0, prev.inboxUnread - 1);
              publishMailUnreadState({ connected: true, unreadCount: nextUnread, clearNewFlag: true });
              return { ...prev, inboxUnread: nextUnread };
            });
          }
        });
      }

      // If opened from Drafts folder, open the composer pre-filled with that draft
      if (options?.openDraftDirectly) {
        const draftMsg =
          res.thread.messages.find((m) => m.draftId && (!options.draftId || m.draftId === options.draftId)) ||
          res.thread.messages.find((m) => m.isDraft);
        if (draftMsg) {
          setComposerData({
            mode: 'draft',
            draftId: draftMsg.draftId || options.draftId,
            to: draftMsg.to,
            cc: draftMsg.cc,
            bcc: draftMsg.bcc,
            subject: draftMsg.subject === '(No subject)' ? '' : draftMsg.subject,
            bodyText: draftMsg.bodyText || '',
            threadId: draftMsg.threadId,
            inReplyTo: draftMsg.inReplyToHeader,
            references: draftMsg.referencesHeader,
          });
          setComposerOpen(true);
        }
      }
    },
    []
  );

  // Initial status check & clear top-bar new-email alert when Mail view opens
  useEffect(() => {
    clearNewEmailIndicator();
    if (!isGoogleSsoSignedIn) {
      setIsLoadingStatus(false);
      return;
    }
    fetchStatus();
  }, [isGoogleSsoSignedIn, firebaseUser?.uid, fetchStatus]);

  // Load threads whenever connected & folder/query changes
  useEffect(() => {
    if (connStatus?.connected) {
      fetchThreads();
    }
  }, [connStatus?.connected, folder, activeQuery, filterUnreadOnly, filterHasAttachment, fetchThreads]);

  const handleConnectInline = async () => {
    setBanner(null);
    setIsConnecting(true);
    try {
      const res = await connectGmailWithPopup();
      if (res.ok) {
        setBanner({ type: 'success', message: res.message });
        await fetchStatus();
      } else {
        setBanner({ type: 'error', message: res.message });
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleFolderSwitch = (nextFolder: GmailFolder) => {
    setFolder(nextFolder);
    setSelectedThreadId(null);
    setActiveThread(null);
    setNextPageToken(null);
  };

  const handleModifySelectedThread = async (
    operation: 'archive' | 'moveToInbox' | 'markRead' | 'markUnread' | 'star' | 'unstar' | 'trash'
  ) => {
    if (!activeThread) return;
    setIsMutatingThread(true);
    const res = await modifyGmailThread(activeThread.id, operation);
    setIsMutatingThread(false);

    if (!res.ok) {
      setBanner({ type: 'error', message: res.error || 'Could not update thread.' });
      return;
    }

    if (operation === 'archive' || operation === 'trash') {
      setThreads((prev) => prev.filter((t) => t.threadId !== activeThread.id));
      setSelectedThreadId(null);
      setActiveThread(null);
      setBanner({
        type: 'success',
        message: operation === 'archive' ? 'Conversation archived.' : 'Conversation moved to Trash.',
      });
      fetchThreads();
      return;
    }

    await openThread(activeThread.id);
    fetchThreads();
  };

  const handleQuickRowAction = async (
    e: React.MouseEvent,
    threadId: string,
    operation: 'archive' | 'markRead' | 'markUnread'
  ) => {
    e.stopPropagation();
    const res = await modifyGmailThread(threadId, operation);
    if (!res.ok) {
      setBanner({ type: 'error', message: res.error || 'Could not update thread.' });
      return;
    }
    if (operation === 'archive') {
      setThreads((prev) => prev.filter((t) => t.threadId !== threadId));
      if (selectedThreadId === threadId) {
        setSelectedThreadId(null);
        setActiveThread(null);
      }
      fetchThreads();
    } else {
      const nextUnread = operation === 'markUnread';
      setThreads((prev) =>
        prev.map((t) => (t.threadId === threadId ? { ...t, isUnread: nextUnread } : t))
      );
      setCounts((prev) => {
        const nextCount = nextUnread
          ? prev.inboxUnread + 1
          : Math.max(0, prev.inboxUnread - 1);
        publishMailUnreadState({ connected: true, unreadCount: nextCount, clearNewFlag: true });
        return { ...prev, inboxUnread: nextCount };
      });
    }
  };

  const openComposeNew = () => {
    setComposerData({ mode: 'compose' });
    setComposerOpen(true);
  };

  const buildQuotedHtml = (msg: GmailMessageDetail): string => {
    if (msg.bodyHtml) {
      return sanitizeEmailHtml(msg.bodyHtml, {
        allowRemoteImages: false,
        inlineImages: msg.inlineImages,
      }).html;
    }
    return plainTextToSafeHtml(msg.bodyText || msg.snippet || '');
  };

  const openReply = (msg: GmailMessageDetail) => {
    const targetTo = (msg.replyTo || '').trim() || msg.from;
    const refs = [msg.referencesHeader, msg.messageIdHeader].filter(Boolean).join(' ').trim();
    setComposerData({
      mode: 'reply',
      to: targetTo,
      subject: formatSubjectPrefix(msg.subject, 'Re:'),
      threadId: msg.threadId,
      inReplyTo: msg.messageIdHeader,
      references: refs,
      quotedLabel: `On ${msg.date}, ${msg.from} wrote:`,
      quotedHtml: buildQuotedHtml(msg),
    });
    setComposerOpen(true);
  };

  const openReplyAll = (msg: GmailMessageDetail) => {
    const myEmail = connStatus?.gmailEmail || firebaseUser?.email || '';
    const recipients = buildReplyAllRecipients({
      myEmail,
      from: msg.from,
      replyTo: msg.replyTo,
      to: msg.to,
      cc: msg.cc,
    });
    const refs = [msg.referencesHeader, msg.messageIdHeader].filter(Boolean).join(' ').trim();
    setComposerData({
      mode: 'replyAll',
      to: recipients.to,
      cc: recipients.cc,
      subject: formatSubjectPrefix(msg.subject, 'Re:'),
      threadId: msg.threadId,
      inReplyTo: msg.messageIdHeader,
      references: refs,
      quotedLabel: `On ${msg.date}, ${msg.from} wrote:`,
      quotedHtml: buildQuotedHtml(msg),
    });
    setComposerOpen(true);
  };

  const openForward = (msg: GmailMessageDetail) => {
    const forwardedAttachments = msg.attachments
      .filter((a) => !a.isInline)
      .map((a) => ({
        filename: a.filename,
        mimeType: a.mimeType,
        size: a.size,
        sourceMessageId: msg.id,
        sourceAttachmentId: a.attachmentId,
      }));
    setComposerData({
      mode: 'forward',
      to: '',
      subject: formatSubjectPrefix(msg.subject, 'Fwd:'),
      quotedLabel: `---------- Forwarded message ----------\nFrom: ${msg.from}\nDate: ${msg.date}\nSubject: ${msg.subject}\nTo: ${msg.to}`,
      quotedHtml: buildQuotedHtml(msg),
      forwardedAttachments,
    });
    setComposerOpen(true);
  };

  const openEditDraft = (msg: GmailMessageDetail) => {
    setComposerData({
      mode: 'draft',
      draftId: msg.draftId,
      to: msg.to,
      cc: msg.cc,
      bcc: msg.bcc,
      subject: msg.subject === '(No subject)' ? '' : msg.subject,
      bodyText: msg.bodyText || '',
      threadId: msg.threadId,
      inReplyTo: msg.inReplyToHeader,
      references: msg.referencesHeader,
    });
    setComposerOpen(true);
  };

  const folderItems: Array<{
    id: GmailFolder;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'INBOX', label: 'Inbox', icon: Inbox, count: counts.inboxUnread > 0 ? counts.inboxUnread : undefined },
    { id: 'SENT', label: 'Sent', icon: Send },
    { id: 'DRAFTS', label: 'Drafts', icon: FileEdit, count: counts.draftsTotal > 0 ? counts.draftsTotal : undefined },
    { id: 'STARRED', label: 'Starred', icon: Star },
    { id: 'ARCHIVE', label: 'Archived', icon: Archive },
    { id: 'ALL', label: 'All Mail', icon: Layers },
  ];

  // 1. Not signed in via Google Workspace SSO
  if (!isGoogleSsoSignedIn) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Google Workspace Sign-In Required</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Mail connects privately to each employee&apos;s own Google Workspace Gmail account
            (<strong>josh@pizazzisrael.com</strong> or <strong>hagar@pizazzisrael.com</strong>). Please sign in
            with Google Workspace SSO to access your mailbox.
          </p>
        </div>
      </div>
    );
  }

  // 2. Loading initial connection status
  if (isLoadingStatus) {
    return (
      <div className="h-[calc(100vh-4rem)] flex flex-col items-center justify-center gap-3 text-slate-500">
        <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
        <span className="text-xs font-semibold">Checking Gmail connection for {firebaseUser?.email}...</span>
      </div>
    );
  }

  // 3. Not connected yet (or needs re-auth)
  if (!connStatus?.connected) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-5 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold">TourOps Mail</h1>
                <p className="text-xs text-slate-300">Individual Google Workspace Gmail Integration</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            {banner && (
              <div
                className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-start gap-2 border ${
                  banner.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {banner.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <span>{banner.message}</span>
              </div>
            )}

            {connStatus && !connStatus.ok && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-900 space-y-1">
                <div className="font-bold">{connStatus.error}</div>
                {connStatus.guidance && <div className="text-rose-800">{connStatus.guidance}</div>}
              </div>
            )}

            {connStatus?.reauthRequired && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 font-medium">
                Your previous Gmail authorization expired or was revoked. Please reconnect{' '}
                <strong>{firebaseUser?.email}</strong> below.
              </div>
            )}

            <div className="space-y-2">
              <h2 className="text-lg font-extrabold text-slate-900">
                Connect your Gmail mailbox ({firebaseUser?.email})
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Read, search, compose, reply, reply-all, forward, manage drafts, download attachments, and archive
                emails directly inside TourOps 360.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-600">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Private &amp; Isolated Per Employee</span>
              </div>
              <p className="leading-relaxed">
                Each IPCS employee authorizes their own Gmail account independently. Your emails and encrypted OAuth
                tokens are accessible only to you.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleConnectInline}
                disabled={isConnecting}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-xs cursor-pointer"
              >
                {isConnecting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                    <span>Authorizing with Google...</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4 text-amber-400" />
                    <span>Connect My Gmail Account</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveView('settings')}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-slate-500" />
                <span>Open Settings &amp; Signature</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Connected Full Communications Workspace
  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-slate-50 overflow-hidden">
      {/* Top Status / Notification Strip */}
      {banner && (
        <div
          className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 border-b shrink-0 ${
            banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Pane Mail Layout */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Pane 1: Folder Navigation Rail */}
        <aside className="hidden md:flex w-52 bg-white border-r border-slate-200 flex-col shrink-0 p-3 gap-3">
          <button
            type="button"
            onClick={openComposeNew}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Compose Email</span>
          </button>

          <nav className="space-y-1 flex-1 overflow-y-auto">
            {folderItems.map((item) => {
              const Icon = item.icon;
              const isActive = folder === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleFolderSwitch(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                        isActive ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Connected Mailbox Footer */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="px-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                My Mailbox
              </div>
              <div className="text-[11px] font-mono text-slate-700 truncate" title={connStatus.gmailEmail || ''}>
                {connStatus.gmailEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Gmail &amp; Signature</span>
            </button>
          </div>
        </aside>

        {/* Pane 2: Searchable Thread List */}
        <section
          className={`${
            selectedThreadId ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-[370px] xl:w-[410px] bg-white border-r border-slate-200 flex-col shrink-0 min-h-0`}
        >
          {/* Mobile Folder Bar & Compose */}
          <div className="md:hidden px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <select
              value={folder}
              onChange={(e) => handleFolderSwitch(e.target.value as GmailFolder)}
              className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800"
            >
              {folderItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                  {item.count ? ` (${item.count})` : ''}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={openComposeNew}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Compose</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('settings')}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 cursor-pointer"
                title="Gmail Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search Bar & Filters */}
          <div className="p-3 border-b border-slate-200 space-y-2 shrink-0 bg-slate-50/50">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search Gmail (e.g. hotel, from:supplier)..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500/25 focus:border-amber-500"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => fetchThreads()}
                disabled={isLoadingList}
                className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer"
                title="Refresh mailbox"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin text-amber-500' : ''}`} />
              </button>
            </form>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setFilterUnreadOnly((v) => !v)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                  filterUnreadOnly
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Unread
              </button>
              <button
                type="button"
                onClick={() => setFilterHasAttachment((v) => !v)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  filterHasAttachment
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Paperclip className="w-3 h-3" />
                <span>Attachments</span>
              </button>
              {(activeQuery || filterUnreadOnly || filterHasAttachment) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setActiveQuery('');
                    setFilterUnreadOnly(false);
                    setFilterHasAttachment(false);
                  }}
                  className="text-[11px] font-bold text-amber-700 hover:underline px-1 cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Thread Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {isLoadingList ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
                <span>Loading {folder.toLowerCase()}...</span>
              </div>
            ) : threads.length === 0 ? (
              <div className="py-12 px-6 text-center text-slate-500 space-y-1.5">
                <p className="text-xs font-bold text-slate-700">No messages found</p>
                <p className="text-[11px] text-slate-400">
                  {activeQuery || filterUnreadOnly || filterHasAttachment
                    ? 'Try clearing or adjusting your search filters.'
                    : `Your ${folder.toLowerCase()} folder is currently empty.`}
                </p>
              </div>
            ) : (
              <>
                {threads.map((item) => {
                  const isSelected = selectedThreadId === item.threadId;
                  const primaryLabel =
                    folder === 'SENT' || folder === 'DRAFTS'
                      ? `To: ${extractDisplayName(item.to) || item.to || '(No recipient)'}`
                      : extractDisplayName(item.from) || item.from || 'Unknown';

                  return (
                    <div
                      key={item.draftId || item.threadId}
                      onClick={() =>
                        openThread(item.threadId, {
                          openDraftDirectly: folder === 'DRAFTS',
                          draftId: item.draftId,
                        })
                      }
                      className={`group px-4 py-3 cursor-pointer transition-colors relative ${
                        isSelected
                          ? 'bg-amber-50/80 border-l-3 border-l-amber-500'
                          : item.isUnread
                          ? 'bg-white hover:bg-slate-50'
                          : 'bg-slate-50/40 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.isUnread && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                          )}
                          <span
                            className={`text-xs truncate ${
                              item.isUnread
                                ? 'font-extrabold text-slate-950'
                                : 'font-semibold text-slate-700'
                            }`}
                          >
                            {primaryLabel}
                          </span>
                          {item.messageCount > 1 && (
                            <span className="text-[10px] font-bold text-slate-500 bg-slate-200/70 px-1.5 py-0.2 rounded">
                              {item.messageCount}
                            </span>
                          )}
                          {item.isDraft && (
                            <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded">
                              Draft
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                          {formatListDate(item.internalDate)}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <div
                          className={`text-xs truncate ${
                            item.isUnread
                              ? 'font-bold text-slate-900'
                              : 'font-medium text-slate-700'
                          }`}
                        >
                          {item.subject}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.hasAttachments && (
                            <Paperclip className="w-3 h-3 text-slate-400" />
                          )}
                          {item.isStarred && (
                            <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-500 truncate mt-0.5 pr-12">
                        {item.snippet}
                      </p>

                      {/* Quick Row Hover Actions */}
                      {folder !== 'DRAFTS' && (
                        <div className="hidden group-hover:flex items-center gap-1 absolute right-2.5 bottom-2 bg-white/95 border border-slate-200 rounded-lg px-1 py-0.5 shadow-xs">
                          {folder === 'INBOX' && (
                            <button
                              type="button"
                              onClick={(e) => handleQuickRowAction(e, item.threadId, 'archive')}
                              className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
                              title="Archive"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) =>
                              handleQuickRowAction(
                                e,
                                item.threadId,
                                item.isUnread ? 'markRead' : 'markUnread'
                              )
                            }
                            className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
                            title={item.isUnread ? 'Mark read' : 'Mark unread'}
                          >
                            {item.isUnread ? (
                              <MailOpen className="w-3.5 h-3.5" />
                            ) : (
                              <Mail className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {nextPageToken && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => fetchThreads({ pageToken: nextPageToken, append: true })}
                      disabled={isLoadingMore}
                      className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingMore ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Loading more...</span>
                        </>
                      ) : (
                        <span>Load Older Threads</span>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Pane 3: Complete Thread Reader */}
        <section
          className={`${
            selectedThreadId ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 min-h-0 flex-col`}
        >
          <ThreadViewer
            thread={activeThread}
            isLoading={isLoadingThread}
            myEmail={connStatus.gmailEmail || firebaseUser?.email || ''}
            onBackMobile={() => {
              setSelectedThreadId(null);
              setActiveThread(null);
            }}
            onRefresh={() => {
              if (selectedThreadId) openThread(selectedThreadId);
            }}
            onReply={openReply}
            onReplyAll={openReplyAll}
            onForward={openForward}
            onEditDraft={openEditDraft}
            onModifyThread={handleModifySelectedThread}
            isMutating={isMutatingThread}
          />
        </section>
      </div>

      {/* Compose / Reply / Reply-All / Forward / Edit Draft Modal */}
      <EmailComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        initialData={composerData}
        senderEmail={connStatus.gmailEmail || firebaseUser?.email || ''}
        signature={connStatus.signature}
        onSent={(info) => {
          setBanner({
            type: 'success',
            message: info.deduplicated
              ? 'Email was already sent (duplicate send prevented).'
              : 'Email sent via Gmail.',
          });
          fetchThreads();
          if (info.threadId && selectedThreadId === info.threadId) {
            openThread(info.threadId);
          }
        }}
        onDraftChanged={() => {
          fetchThreads();
          if (selectedThreadId) {
            openThread(selectedThreadId);
          }
        }}
      />
    </div>
  );
};
