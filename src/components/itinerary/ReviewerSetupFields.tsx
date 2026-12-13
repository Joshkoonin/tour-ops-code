import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Mail, ShieldCheck, Wand2 } from 'lucide-react';

interface ReviewerSetupFieldsProps {
  reviewerEmail: string;
  reviewerPassword: string;
  onEmailChange: (email: string) => void;
  onPasswordChange: (password: string) => void;
  error?: string | null;
}

export function generateStrongReviewerPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  const array = new Uint32Array(12);
  window.crypto.getRandomValues(array);
  return Array.from(array, (val) => chars[val % chars.length]).join('');
}

export function validateReviewerSetupFields(
  email: string,
  password: string
): string | null {
  const trimmedEmail = email.trim();
  const hasEmail = trimmedEmail.length > 0;
  const hasPassword = password.length > 0;

  if (!hasEmail && !hasPassword) return null;

  if (!hasEmail) {
    return 'Please enter the reviewer email address (or clear the reviewer password to skip).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return 'Please enter a valid reviewer email address.';
  }
  if (!hasPassword) {
    return 'Please set a password for the reviewer (at least 6 characters).';
  }
  if (password.length < 6) {
    return 'Reviewer password must be at least 6 characters long.';
  }
  if (password.length > 128) {
    return 'Reviewer password must be 128 characters or fewer.';
  }
  return null;
}

export const ReviewerSetupFields: React.FC<ReviewerSetupFieldsProps> = ({
  reviewerEmail,
  reviewerPassword,
  onEmailChange,
  onPasswordChange,
  error,
}) => {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="p-4 bg-indigo-50/60 border border-indigo-200/80 rounded-2xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
              Itinerary Reviewer Access (Optional)
            </h4>
            <p className="text-[11px] text-slate-600">
              Assign a reviewer who can log in on the live link to leave private comments visible only to them and logged-in staff.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onPasswordChange(generateStrongReviewerPassword());
            setShowPassword(true);
          }}
          className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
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
            placeholder="e.g. reviewer@clientgroup.com"
            value={reviewerEmail}
            onChange={(e) => onEmailChange(e.target.value)}
            autoComplete="off"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl outline-none font-medium text-slate-900"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1 mb-1">
            <KeyRound className="w-3 h-3 text-indigo-600" />
            <span>Reviewer Password</span>
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 6 characters"
              value={reviewerPassword}
              onChange={(e) => onPasswordChange(e.target.value)}
              autoComplete="new-password"
              className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 rounded-xl outline-none font-mono text-slate-900"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          {error}
        </div>
      )}
    </div>
  );
};
