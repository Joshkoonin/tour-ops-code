import React, { useState, useMemo } from 'react';
import {
  MessageSquare,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Send,
  Phone,
  RefreshCw,
  ExternalLink,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ShieldCheck,
  Settings2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Supplier, SupplierBooking } from '../../types';
import { isBookingEligibleForAutoReminder } from '../../utils/itinerarySupplierSync';
import {
  checkWhatsAppConnectionStatus,
  sendWhatsAppTestMessageRemote,
  triggerTomorrowWhatsAppDispatchNow,
  WhatsAppConnectionStatusResult,
  WhatsAppDispatchRunResult,
} from '../../firebase/whatsappService';

function getJerusalemDateStrings() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const now = new Date();
  const todayStr = fmt.format(now);
  const tomorrowStr = fmt.format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  return { todayStr, tomorrowStr };
}

const SUGGESTED_META_TEMPLATE_BODY = `Hi {{1}},

This is an automated reminder of your booked engagement with IPCS Holdings / TourOps tomorrow:

Tour: {{2}}
Date: {{3}}
Time: {{4}}
Service: {{5}}

Please reply to confirm you are set for tomorrow. Thank you!`;

export const SupplierRemindersHub: React.FC = () => {
  const {
    suppliers,
    supplierBookings,
    updateSupplierBooking,
    itineraries,
    currentUser,
    whatsappAutomationSettings,
    updateWhatsappAutomationSettings,
  } = useApp();

  const [selectedBookingForPreview, setSelectedBookingForPreview] = useState<SupplierBooking | null>(null);
  const [sentAlert, setSentAlert] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [viewMode, setViewMode] = useState<'tomorrow' | 'all'>('tomorrow');

  // Automated Meta WhatsApp Cloud API diagnostics & test state
  const [apiStatus, setApiStatus] = useState<WhatsAppConnectionStatusResult | null>(null);
  const [isCheckingApi, setIsCheckingApi] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isRunningQueue, setIsRunningQueue] = useState(false);
  const [lastDispatchResult, setLastDispatchResult] = useState<WhatsAppDispatchRunResult | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { todayStr, tomorrowStr } = useMemo(() => getJerusalemDateStrings(), []);

  const tomorrowBookings = useMemo(() => {
    return supplierBookings.filter(
      (b) => b.date === tomorrowStr && isBookingEligibleForAutoReminder(b, itineraries)
    );
  }, [supplierBookings, itineraries, tomorrowStr]);

  const allUpcomingBookings = useMemo(() => {
    return supplierBookings
      .filter((b) => b.date >= todayStr && isBookingEligibleForAutoReminder(b, itineraries))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [supplierBookings, itineraries, todayStr]);

  const currentViewBookings = viewMode === 'tomorrow' ? tomorrowBookings : allUpcomingBookings;

  const isTestMode = whatsappAutomationSettings.testMode;
  const testPhone = whatsappAutomationSettings.testPhoneNumber || '972532798437';

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const generateManualWhatsAppMessage = (booking: SupplierBooking, supplier?: Supplier) => {
    const trip = itineraries.find((t) => t.id === booking.tripId);
    const contactName = supplier?.contactPerson || supplier?.name || 'Partner';
    const tourInfo = trip ? `${trip.code} ${trip.tourName || trip.title}` : 'Private Tour';
    const timeInfo = booking.startTime
      ? `Time: ${booking.startTime}${booking.endTime ? ` - ${booking.endTime}` : ''}`
      : 'Time: As scheduled';

    return `Hi ${contactName},
A reminder of your booking with us tomorrow:

Tour: ${tourInfo}
Date: ${booking.date}
${timeInfo} (Israel time)
Service: ${booking.serviceDescription}
Please reply to confirm.

Thanks,
Josh Koonin
+972 53 279 8437`;
  };

  const handleOpenManualWhatsApp = (booking: SupplierBooking) => {
    const supplier = suppliers.find((s) => s.id === booking.supplierId);
    const msg = generateManualWhatsAppMessage(booking, supplier);
    const rawPhone = isTestMode ? testPhone : supplier?.whatsappNumber || supplier?.phone || '';
    const phone = rawPhone.replace(/[^0-9]/g, '');

    if (!phone) {
      setSentAlert({ type: 'error', text: 'No valid WhatsApp or phone number found on this supplier.' });
      return;
    }

    const link = document.createElement('a');
    link.href = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setSentAlert({
      type: 'info',
      text: `WhatsApp opened for ${supplier?.name || 'Supplier'} (${isTestMode ? 'TEST MODE' : 'LIVE'}). Press Send inside WhatsApp and mark sent if needed.`,
    });
  };

  const handleMarkAsSent = async (booking: SupplierBooking) => {
    if (isTestMode) {
      setSentAlert({
        type: 'error',
        text: 'Switch Delivery Mode to Live before marking a real supplier reminder as sent.',
      });
      return;
    }
    const updated: SupplierBooking = {
      ...booking,
      whatsappReminderStatus: 'Sent',
      whatsappReminderSentAt: new Date().toISOString(),
      whatsappReminderSentBy: currentUser?.name || 'Operations',
      whatsappReminderError: '',
    };
    await updateSupplierBooking(updated);
    setSelectedBookingForPreview(updated);
    setSentAlert({
      type: 'success',
      text: `Reminder marked as sent by ${updated.whatsappReminderSentBy}.`,
    });
  };

  const handleUndoSent = async (booking: SupplierBooking) => {
    const updated: SupplierBooking = {
      ...booking,
      whatsappReminderStatus: 'Scheduled',
      whatsappReminderSentAt: undefined,
      whatsappReminderSentBy: undefined,
      whatsappReminderError: '',
    };
    await updateSupplierBooking(updated);
    setSelectedBookingForPreview(updated);
    setSentAlert({ type: 'info', text: 'Reminder status reset to Scheduled.' });
  };

  const handleToggleBookingAutoReminder = async (booking: SupplierBooking) => {
    const currentlyDisabled =
      booking.autoRemindersEnabled === false || booking.whatsappReminderStatus === 'Disabled';
    const updated: SupplierBooking = {
      ...booking,
      autoRemindersEnabled: currentlyDisabled,
      whatsappReminderStatus: currentlyDisabled ? 'Scheduled' : 'Disabled',
    };
    await updateSupplierBooking(updated);
    if (selectedBookingForPreview?.id === booking.id) {
      setSelectedBookingForPreview(updated);
    }
  };

  const handleCheckConnection = async () => {
    setIsCheckingApi(true);
    setSentAlert(null);
    try {
      const res = await checkWhatsAppConnectionStatus();
      setApiStatus(res);
      if (res.ok) {
        setSentAlert({
          type: 'success',
          text: `Connected to Meta WhatsApp Business: ${res.verifiedName} (${res.displayPhoneNumber || 'Number verified'}).`,
        });
      } else {
        setSentAlert({
          type: 'error',
          text: res.error || 'WhatsApp API check failed.',
        });
      }
    } finally {
      setIsCheckingApi(false);
    }
  };

  const handleSendApiTestMessage = async () => {
    setIsSendingTest(true);
    setSentAlert(null);
    try {
      const res = await sendWhatsAppTestMessageRemote({
        toPhone: testPhone,
        templateMode: whatsappAutomationSettings.templateMode,
        templateName: whatsappAutomationSettings.templateName,
        templateLang: whatsappAutomationSettings.templateLang,
      });
      if (res.ok) {
        setSentAlert({
          type: 'success',
          text: `Automated test WhatsApp delivered to +${res.toPhone} (Message ID: ${res.messageId}).`,
        });
      } else {
        setSentAlert({
          type: 'error',
          text: res.error || 'Could not deliver automated test WhatsApp message.',
        });
      }
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleRunTomorrowQueueNow = async () => {
    setIsRunningQueue(true);
    setSentAlert(null);
    try {
      const res = await triggerTomorrowWhatsAppDispatchNow();
      setLastDispatchResult(res);
      if (res.ok) {
        setSentAlert({
          type: 'success',
          text: `Dispatch complete for ${res.tomorrowStr}: ${res.sentCount || 0} sent, ${res.failedCount || 0} failed, ${res.skippedCount || 0} skipped (${res.testMode ? 'TEST MODE' : 'LIVE'}).`,
        });
      } else {
        setSentAlert({
          type: 'error',
          text: res.error || 'Unable to run tomorrow’s WhatsApp dispatch.',
        });
      }
    } finally {
      setIsRunningQueue(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6">
      {/* Header & Primary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Supplier WhatsApp Day-Prior Automation
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Automatically schedules and dispatches day-prior WhatsApp reminders ({tomorrowStr} Israel time) whenever a supplier is entered on an itinerary in the Itinerary Builder or booked in Supplier Tracker.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Enable / Pause Auto Scheduler */}
          <div className="flex items-center space-x-3 bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-2xl">
            <div className="text-xs">
              <div className="font-bold text-slate-900">Daily Auto-Send</div>
              <div className="text-[11px] text-slate-500">
                {whatsappAutomationSettings.enabled ? 'Active (Cloud Cron)' : 'Paused'}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                updateWhatsappAutomationSettings({ enabled: !whatsappAutomationSettings.enabled })
              }
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                whatsappAutomationSettings.enabled
                  ? 'bg-emerald-600 justify-end'
                  : 'bg-slate-300 justify-start'
              }`}
              aria-label="Toggle automatic day-prior dispatch"
            >
              <div className="bg-white w-4 h-4 rounded-full shadow-xs" />
            </button>
          </div>

          {/* Test Mode vs Live Mode */}
          <div className="flex items-center space-x-3 bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-2xl">
            <div className="text-xs">
              <div className="font-bold text-slate-900">Delivery Mode</div>
              <div className="text-[11px] text-slate-500">
                {isTestMode ? `Test → +${testPhone}` : 'Live → Booked Suppliers'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateWhatsappAutomationSettings({ testMode: !isTestMode })}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                isTestMode ? 'bg-amber-600 justify-end' : 'bg-emerald-600 justify-start'
              }`}
              aria-label="Toggle Test Mode vs Live Delivery"
            >
              <div className="bg-white w-4 h-4 rounded-full shadow-xs" />
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {sentAlert && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-start justify-between gap-3 ${
            sentAlert.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : sentAlert.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {sentAlert.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{sentAlert.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setSentAlert(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Automation Schedule, Template Settings & Actions */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-slate-700" />
            <span className="text-xs font-extrabold text-slate-900">
              Schedule &amp; Meta Cloud API Configuration
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckConnection}
              disabled={isCheckingApi}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingApi ? 'animate-spin' : ''}`} />
              <span>{isCheckingApi ? 'Checking...' : 'Check Meta API'}</span>
            </button>

            <button
              type="button"
              onClick={handleSendApiTestMessage}
              disabled={isSendingTest}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSendingTest ? 'Sending Test...' : `Send Test to +${testPhone}`}</span>
            </button>

            <button
              type="button"
              onClick={handleRunTomorrowQueueNow}
              disabled={isRunningQueue}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                {isRunningQueue
                  ? 'Dispatching...'
                  : `Run Tomorrow's Queue (${tomorrowBookings.length})`}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              Daily Send Time (Israel)
            </label>
            <select
              value={whatsappAutomationSettings.sendHourIsrael}
              onChange={(e) =>
                updateWhatsappAutomationSettings({ sendHourIsrael: Number(e.target.value) })
              }
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none cursor-pointer"
            >
              {[7, 8, 9, 10, 11, 12, 14, 16, 18, 20].map((hr) => (
                <option key={hr} value={hr}>
                  {String(hr).padStart(2, '0')}:00 Day Prior (Asia/Jerusalem)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              Test Recipient Number
            </label>
            <input
              type="text"
              value={whatsappAutomationSettings.testPhoneNumber}
              onChange={(e) =>
                updateWhatsappAutomationSettings({
                  testPhoneNumber: e.target.value.replace(/[^0-9+]/g, ''),
                })
              }
              placeholder="972532798437"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono tabular-nums text-slate-900 outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              Template Mode
            </label>
            <select
              value={whatsappAutomationSettings.templateMode}
              onChange={(e) =>
                updateWhatsappAutomationSettings({
                  templateMode: e.target.value as 'custom_template' | 'hello_world',
                })
              }
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none cursor-pointer"
            >
              <option value="custom_template">Production Template (5 Variables)</option>
              <option value="hello_world">Meta Sandbox Test (hello_world)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              Meta Template Name
            </label>
            <input
              type="text"
              disabled={whatsappAutomationSettings.templateMode === 'hello_world'}
              value={whatsappAutomationSettings.templateName}
              onChange={(e) =>
                updateWhatsappAutomationSettings({ templateName: e.target.value })
              }
              placeholder="supplier_booking_reminder_24h"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">
              Template Language Code
            </label>
            <input
              type="text"
              disabled={whatsappAutomationSettings.templateMode === 'hello_world'}
              value={whatsappAutomationSettings.templateLang}
              onChange={(e) =>
                updateWhatsappAutomationSettings({ templateLang: e.target.value })
              }
              placeholder="en_US"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>
        </div>

        {/* Last Scheduler Run & Live Meta Status Line */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs text-slate-600">
          <div>
            {apiStatus?.ok ? (
              <span className="text-emerald-700 font-semibold">
                Meta Connected: {apiStatus.verifiedName} ({apiStatus.displayPhoneNumber})
              </span>
            ) : whatsappAutomationSettings.lastRunSummary ? (
              <span>
                Last Auto-Run: <strong>{whatsappAutomationSettings.lastRunSummary}</strong>
              </span>
            ) : (
              <span>
                Day-prior queue checks bookings with date = <strong className="font-mono tabular-nums">{tomorrowStr}</strong> every hour from <strong className="font-mono tabular-nums">{String(whatsappAutomationSettings.sendHourIsrael).padStart(2, '0')}:00</strong> Israel time.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowSetupGuide(!showSetupGuide)}
            className="text-xs font-bold text-amber-800 hover:text-amber-950 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{showSetupGuide ? 'Hide Setup Instructions' : 'View Setup Instructions & Meta Template'}</span>
            {showSetupGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Setup Guide & Copyable Meta Template */}
      {showSetupGuide && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-4 text-xs text-slate-800">
          <div className="font-extrabold text-sm text-slate-900">
            Meta WhatsApp Cloud API Setup Checklist
          </div>
          <ol className="list-decimal pl-5 space-y-2 leading-relaxed">
            <li>
              <strong>Create a Meta App &amp; WhatsApp Business Number:</strong> Open{' '}
              <span className="font-mono text-slate-900">developers.facebook.com</span> &rarr; My Apps &rarr; Create App &rarr; choose <strong>Business</strong> &rarr; add the <strong>WhatsApp</strong> product. Under <strong>API Setup</strong>, copy your <strong>Phone Number ID</strong>.
            </li>
            <li>
              <strong>Generate a Permanent Token:</strong> In Meta Business Settings &rarr; Users &rarr; <strong>System Users</strong> &rarr; create an Admin System User &rarr; assign your WhatsApp app + WhatsApp account &rarr; Generate Token with <span className="font-mono">whatsapp_business_messaging</span> &amp; <span className="font-mono">whatsapp_business_management</span> permissions.
            </li>
            <li>
              <strong>Create &amp; Approve This Utility Template in WhatsApp Manager:</strong> Name it{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-amber-200 font-mono">supplier_booking_reminder_24h</code>{' '}
              (Category: <strong>Utility</strong>, Language: <strong>English (US)</strong> <code className="font-mono">en_US</code>) and paste this exact body:
            </li>
          </ol>

          <div className="bg-white border border-amber-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-slate-600">
                Meta Utility Template Body (Variables: {'{{1}}'} Partner, {'{{2}}'} Tour, {'{{3}}'} Date, {'{{4}}'} Time, {'{{5}}'} Service)
              </span>
              <button
                type="button"
                onClick={() => copyText('tpl', SUGGESTED_META_TEMPLATE_BODY)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
              >
                {copiedKey === 'tpl' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'tpl' ? 'Copied' : 'Copy Template'}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
              {SUGGESTED_META_TEMPLATE_BODY}
            </pre>
          </div>

          <div className="space-y-1.5">
            <div className="font-bold text-slate-900">
              4. Save Secrets &amp; Deploy from Your Downloaded Project Folder:
            </div>
            <div className="flex items-center justify-between bg-slate-900 text-amber-300 px-3 py-2 rounded-xl font-mono text-[11px]">
              <span>npm run deploy:whatsapp</span>
              <button
                type="button"
                onClick={() => copyText('cmd', 'npm run deploy:whatsapp')}
                className="text-white hover:text-amber-300 cursor-pointer"
              >
                {copiedKey === 'cmd' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Last Manual Dispatch Results */}
      {lastDispatchResult && lastDispatchResult.details && lastDispatchResult.details.length > 0 && (
        <div className="border border-slate-200 rounded-2xl overflow-hidden">
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-bold text-slate-800">
            Last Run Details ({lastDispatchResult.tomorrowStr})
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {lastDispatchResult.details.map((d) => (
              <div key={d.bookingId} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900">{d.supplierName}</span>
                  {d.phone && <span className="text-slate-500 ml-2 font-mono">+{d.phone}</span>}
                </div>
                <span
                  className={`font-semibold ${
                    d.status === 'sent'
                      ? 'text-emerald-700'
                      : d.status === 'failed'
                      ? 'text-rose-700'
                      : 'text-slate-500'
                  }`}
                >
                  {d.message}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Queue List + Message Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Booking List */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('tomorrow')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'tomorrow'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tomorrow ({tomorrowBookings.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Upcoming ({allUpcomingBookings.length})
              </button>
            </div>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              Israel: {tomorrowStr}
            </span>
          </div>

          {currentViewBookings.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-500 space-y-1">
              <Calendar className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <div className="font-bold text-slate-700">
                {viewMode === 'tomorrow'
                  ? `No supplier reminders due tomorrow (${tomorrowStr})`
                  : 'No upcoming supplier reminders'}
              </div>
              <p>Suppliers added to any itinerary day in the Itinerary Builder automatically enter this queue.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {currentViewBookings.map((b) => {
                const supplier = suppliers.find((s) => s.id === b.supplierId);
                const trip = itineraries.find((t) => t.id === b.tripId);
                const hasPhone = Boolean((supplier?.whatsappNumber || supplier?.phone || '').trim());
                const isSelected = selectedBookingForPreview?.id === b.id;
                const isAutoDisabled =
                  b.autoRemindersEnabled === false || b.whatsappReminderStatus === 'Disabled';
                const isFromItinerary =
                  b.id.startsWith('itn-') ||
                  Boolean(b.sourceActivityId) ||
                  b.sourceType === 'activity' ||
                  b.sourceType === 'general_cost';

                return (
                  <div
                    key={b.id}
                    onClick={() => setSelectedBookingForPreview(b)}
                    className={`p-4 rounded-2xl border transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-amber-500 bg-amber-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {supplier?.name || 'Supplier'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {trip ? `${trip.code} · ${trip.tourName || trip.title}` : b.serviceDescription}
                          {isFromItinerary ? ' · Auto from Itinerary' : ''}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          b.whatsappReminderStatus === 'Sent'
                            ? 'text-emerald-700'
                            : b.whatsappReminderStatus === 'Failed'
                            ? 'text-rose-700'
                            : isAutoDisabled
                            ? 'text-slate-400'
                            : 'text-amber-700'
                        }`}
                      >
                        {b.whatsappReminderStatus === 'Sent'
                          ? 'Sent'
                          : b.whatsappReminderStatus === 'Failed'
                          ? 'Failed'
                          : isAutoDisabled
                          ? 'Auto Off'
                          : 'Scheduled'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                      <span>
                        {b.date}
                        {b.startTime ? ` · ${b.startTime}` : ''}
                      </span>
                      <span className={hasPhone ? 'text-slate-500' : 'text-rose-600 font-sans font-semibold'}>
                        {hasPhone ? supplier?.whatsappNumber || supplier?.phone : 'No WhatsApp #'}
                      </span>
                    </div>

                    {b.whatsappReminderStatus === 'Sent' && b.whatsappReminderSentAt && (
                      <div className="text-[11px] text-emerald-700">
                        Sent {new Date(b.whatsappReminderSentAt).toLocaleString()}
                      </div>
                    )}
                    {b.whatsappLastTestSentAt && (
                      <div className="text-[11px] text-blue-700">
                        Test sent {new Date(b.whatsappLastTestSentAt).toLocaleString()}
                      </div>
                    )}
                    {b.whatsappReminderError && (
                      <div className="text-[11px] text-rose-700 line-clamp-2">
                        Error: {b.whatsappReminderError}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Preview & Controls */}
        <div className="lg:col-span-7">
          {selectedBookingForPreview ? (
            (() => {
              const sup = suppliers.find((s) => s.id === selectedBookingForPreview.supplierId);
              const isAutoDisabled =
                selectedBookingForPreview.autoRemindersEnabled === false ||
                selectedBookingForPreview.whatsappReminderStatus === 'Disabled';

              return (
                <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {sup?.name || 'Supplier'}
                      </div>
                      <div className="text-xs text-slate-500">
                        <Phone className="w-3 h-3 inline mr-1" />
                        {sup?.whatsappNumber || sup?.phone || 'No WhatsApp number on file'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleBookingAutoReminder(selectedBookingForPreview)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isAutoDisabled
                          ? 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      {isAutoDisabled ? 'Auto-Reminder Off (Enable)' : 'Included in Auto-Queue'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Rendered Message Preview
                    </div>
                    <pre className="p-4 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 whitespace-pre-wrap leading-relaxed font-sans">
                      {generateManualWhatsAppMessage(selectedBookingForPreview, sup)}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenManualWhatsApp(selectedBookingForPreview)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Manual WhatsApp ({isTestMode ? 'TEST' : 'LIVE'})</span>
                    </button>

                    {selectedBookingForPreview.whatsappReminderStatus !== 'Sent' ? (
                      <button
                        type="button"
                        onClick={() => handleMarkAsSent(selectedBookingForPreview)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark as Sent</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUndoSent(selectedBookingForPreview)}
                        className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Reset to Scheduled
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center p-8 border border-dashed border-slate-200 rounded-2xl text-center text-xs text-slate-500">
              <Clock className="w-8 h-8 text-slate-300 mb-2" />
              <div className="font-bold text-slate-700">Select a booking on the left</div>
              <p className="max-w-xs mt-1">
                Preview the message sent to the supplier, toggle automatic 24h scheduling per booking, or open manual WhatsApp Web fallback.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
