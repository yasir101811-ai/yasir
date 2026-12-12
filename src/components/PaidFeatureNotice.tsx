import React from 'react';
import { Lock } from 'lucide-react';

interface Props {
  lang?: 'en' | 'ur';
  featureName: string;
  unavailableMessage?: string;
  freeAlternative: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const PaidFeatureNotice: React.FC<Props> = ({
  lang = 'en',
  featureName,
  unavailableMessage,
  freeAlternative,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>{featureName}</span>
        </div>
        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
          {unavailableMessage || (lang === 'ur' ? 'یہ سہولت مفت موڈ میں دستیاب نہیں۔' : 'This feature is unavailable in Free Mode.')}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {lang === 'ur' ? 'مفت متبادل: ' : 'Free alternative: '}{freeAlternative}
        </p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
