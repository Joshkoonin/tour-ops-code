import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Building2,
  Lock,
  PlugZap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  MorningConnectionTestResult,
  testMorningSandboxConnection,
} from '../../firebase/morningService';

export const MorningConnectionCard: React.FC = () => {
  const { firebaseUser, approvedMember, isSystemAdmin, currentUser } = useApp();

  const [isTesting, setIsTesting] = useState(false);
  const [result, setResult] = useState<MorningConnectionTestResult | null>(null);

  const normalizedEmail = (firebaseUser?.email || '').trim().toLowerCase();
  const isBootstrappedAdmin = normalizedEmail === 'josh@pizazzisrael.com';
  const isExplicitlyBlocked =
    approvedMember?.status === 'pending' || approvedMember?.status === 'rejected';

  // Only Firebase-authenticated, approved IPCS staff can run the callable Cloud Function
  const isAuthorisedIpcsStaff = Boolean(
    currentUser &&
      firebaseUser &&
      !isExplicitlyBlocked &&
      (isBootstrappedAdmin || approvedMember?.status === 'approved' || isSystemAdmin)
  );

  // Hide completely if the current session is not an approved IPCS staff profile
  if (!currentUser || isExplicitlyBlocked) {
    return null;
  }

  const handleTestConnection = async () => {
    if (!isAuthorisedIpcsStaff || isTesting) return;
    setIsTesting(true);
    try {
      const testResult = await testMorningSandboxConnection();
      setResult(testResult);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <PlugZap className="w-4 h-4 text-emerald-700" />
            </div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Morning (Green Invoice) Integration
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                result?.environment === 'production'
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-200'
                  : 'bg-amber-100 text-amber-900 border-amber-200'
              }`}
            >
              {result?.environment === 'production'
                ? 'Production • Read-Only'
                : result?.environment === 'sandbox'
                ? 'Sandbox • Read-Only'
                : 'Read-Only Verification'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Verifies your server-side Morning OAuth 2.0 connection without creating invoices, recording payments, or sending emails.
          </p>
        </div>

        <div className="shrink-0">
          {isAuthorisedIpcsStaff ? (
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing Morning connection...' : 'Test Morning connection'}</span>
            </button>
          ) : (
            <div className="px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Sign in with Google Workspace SSO to test</span>
            </div>
          )}
        </div>
      </div>

      {!isAuthorisedIpcsStaff && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            This connection test requires an active Firebase Google sign-in from an approved IPCS staff member. Sign out and sign in using <strong>Sign in with Google</strong> to run it.
          </span>
        </div>
      )}

      {result && (
        <div
          className={`p-4 rounded-2xl border text-xs space-y-2.5 ${
            result.connected
              ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
              : 'bg-rose-50/90 border-rose-300 text-rose-950'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {result.connected ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-extrabold text-sm">
                  {result.connected
                    ? `Morning ${result.environment === 'production' ? 'Production' : 'Sandbox'} Connected`
                    : 'Morning Connection Needs Attention'}
                </div>
                <p className="font-semibold">{result.summary}</p>
                {result.guidance && (
                  <p className={result.connected ? 'text-emerald-800' : 'text-rose-800'}>
                    {result.guidance}
                  </p>
                )}
              </div>
            </div>
            <span className="text-[10px] font-mono opacity-75 shrink-0">
              {new Date(result.verifiedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          </div>

          {result.connected && result.business && (
            <div className="bg-white/90 rounded-xl border border-emerald-200 p-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Connected Business: {result.business.name || 'Returned by Morning'}</span>
              </div>
              {result.business.id && (
                <div className="text-slate-600 font-mono text-[11px]">
                  ID: {result.business.id}
                </div>
              )}
              {result.business.taxId && (
                <div className="text-slate-600 font-mono text-[11px]">
                  Tax / VAT ID: {result.business.taxId}
                </div>
              )}
              {result.business.currency && (
                <div className="text-slate-600 font-semibold text-[11px]">
                  Currency: {result.business.currency}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
