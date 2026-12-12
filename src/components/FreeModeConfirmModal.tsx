import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { FreeTierModel, JobType } from '../types/studio';

interface Props {
  open: boolean;
  lang: 'en' | 'ur';
  jobLabel: string;
  jobType: JobType;
  model: FreeTierModel;
  plannedUnits: number;
  estimatedCostUsd: number;
  dailyUsed: number;
  dailyLimit: number;
  remainingToday: number;
  idempotencyKey: string;
  warning: string;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const FreeModeConfirmModal: React.FC<Props> = ({
  open,
  lang,
  jobLabel,
  model,
  plannedUnits,
  estimatedCostUsd,
  dailyUsed,
  dailyLimit,
  remainingToday,
  idempotencyKey,
  warning,
  submitting,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-free-job-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 id="confirm-free-job-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? 'مفت درجے کی AI کارروائی کی تصدیق' : 'Confirm Free-Tier AI Run'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ur' ? 'واضح تصدیق ضروری ہے · کوئی بامعاوضہ بلنگ یا API کیز استعمال نہیں ہوں گی' : 'Explicit confirmation required · No paid billing or paid API keys used'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={lang === 'ur' ? 'تصدیقی ونڈو بند کریں' : 'Close confirmation modal'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="border-t border-b border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'کارروائی' : 'Operation'}</span>
            <span className="font-medium text-slate-900 dark:text-slate-100 text-right">{jobLabel}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'درخواست کردہ ماڈل (رسائی غیر مصدقہ)' : 'Requested Model (Access Unverified)'}</span>
            <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">{model}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'منصوبہ بند آؤٹ پٹ یونٹس' : 'Planned Output Units'}</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{plannedUnits}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'تخمینی لاگت' : 'Estimated Cost'}</span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              ${estimatedCostUsd.toFixed(2)} ({lang === 'ur' ? 'مفت درجہ' : 'Free Tier'})
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'روزانہ مفت کوٹہ (استعمال شدہ + مختص)' : 'Daily Free Quota (Used + Reserved)'}</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {dailyUsed} / {dailyLimit} {lang === 'ur' ? 'استعمال شدہ' : 'used'} ({remainingToday} {lang === 'ur' ? 'باقی' : 'remaining'})
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{lang === 'ur' ? 'درخواست کی تکرار روکنے کی کلید' : 'Request Deduplication Key'}</span>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-400">{idempotencyKey}</span>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            {lang === 'ur' ? 'منسوخ کریں' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting || remainingToday <= 0}
            className="px-4 py-2 text-sm font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300 disabled:opacity-50 transition-colors"
          >
            {submitting ? (lang === 'ur' ? 'کام قطار میں شامل ہو رہا ہے...' : 'Queuing Job...') : (lang === 'ur' ? 'تصدیق کریں اور مفت کام قطار میں لگائیں' : 'Confirm & Queue Free Job')}
          </button>
        </div>
      </div>
    </div>
  );
};
