import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Cpu,
  Download,
  Globe,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  XCircle,
} from 'lucide-react';
import type { CapabilitiesResponse, DiagnosticCheckResult } from '../types/studio';
import { FIREBASE_DB_META } from '../lib/firebase';
import { fetchDiagnostics, triggerBlobDownload } from '../lib/api';
import type { StudioLang } from '../i18n/translations';

interface Props {
  activeSection: 'providers' | 'free-mode' | 'diagnostics' | 'settings';
  capabilities: CapabilitiesResponse | null;
  theme: 'light' | 'dark';
  onToggleTheme: (t: 'light' | 'dark') => void;
  lang: StudioLang;
  onToggleLang: (l: StudioLang) => void;
}

export const SystemViews: React.FC<Props> = ({
  activeSection,
  capabilities,
  theme,
  onToggleTheme,
  lang,
  onToggleLang,
}) => {
  const [runningDiag, setRunningDiag] = useState(false);
  const [diagChecks, setDiagChecks] = useState<DiagnosticCheckResult[] | null>(null);
  const [diagCheckedAt, setDiagCheckedAt] = useState('');
  const [diagError, setDiagError] = useState('');
  const [copiedDiag, setCopiedDiag] = useState(false);
  const tx = (en: string, ur: string) => (lang === 'ur' ? ur : en);

  const handleRunDiagnostics = async () => {
    setRunningDiag(true);
    setDiagError('');
    try {
      const serverRes = await fetchDiagnostics();
      const clientChecks: DiagnosticCheckResult[] = [
        {
          name: '{tx('Firestore Database Connection Config', 'فائر اسٹور ڈیٹابیس کنکشن کی ترتیب')}',
          status: FIREBASE_DB_META.projectId ? 'pass' : 'fail',
          detail: `{tx('Configured Firestore project', 'ترتیب شدہ Firestore پروجیکٹ')} ${FIREBASE_DB_META.projectId} / DB ${FIREBASE_DB_META.databaseId} (Shared-Quota Free Tier).`,
          affectedFeature: '{tx('Projects, Characters, Story Bible & Episodes Persistence', 'پروجیکٹس، کردار، اسٹوری بائبل اور اقساط کا محفوظ رہنا')}',
        },
        {
          name: '{tx('Browser Folder Picker (File System Access API)', 'براؤزر فولڈر منتخب کرنے کی سہولت (File System Access API)')}',
          status:
            typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
              ? 'pass'
              : 'warn',
          detail:
            typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
              ? '{tx('showDirectoryPicker is available for direct local folder saving.', 'براہِ راست مقامی فولڈر میں محفوظ کرنے کے لیے showDirectoryPicker دستیاب ہے۔')}'
              : '{tx('Direct folder picker is unavailable in this browser/iframe context; individual MP4 & flat ZIP downloads work normally.', 'اس براؤزر/iframe میں براہِ راست فولڈر منتخب کرنے کی سہولت دستیاب نہیں؛ الگ MP4 اور ZIP ڈاؤن لوڈ معمول کے مطابق کام کرتے ہیں۔')}',
          affectedFeature: '{tx('Optional Save-to-Folder Action', 'اختیاری فولڈر میں محفوظ کرنے کی سہولت')}',
        },
      ];
      setDiagChecks([...serverRes.checks, ...clientChecks]);
      setDiagCheckedAt(serverRes.checkedAt);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Diagnostics failed.');
    } finally {
      setRunningDiag(false);
    }
  };

  const handleCopyDiagnostics = async () => {
    if (!diagChecks) return;
    await navigator.clipboard.writeText(
      JSON.stringify({ checkedAt: diagCheckedAt, checks: diagChecks }, null, 2)
    );
    setCopiedDiag(true);
    setTimeout(() => setCopiedDiag(false), 1800);
  };

  const handleDownloadDiagnostics = () => {
    if (!diagChecks) return;
    const blob = new Blob(
      [JSON.stringify({ checkedAt: diagCheckedAt, checks: diagChecks }, null, 2)],
      { type: 'application/json' }
    );
    triggerBlobDownload(blob, 'dastaan-studio-diagnostics.json');
  };

  // Section 16: Provider Settings (Provider-Independent Architecture)
  if (activeSection === 'providers') {
    const providers = capabilities?.providers || [];
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Cpu className="w-5 h-5" />
            {tx('16. Provider-Independent Media & AI Architecture', '16۔ فراہم کنندہ سے آزاد میڈیا اور AI نظام')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tx('Swap or connect free local open-source providers via environment configuration without altering studio workflows. Paid providers remain blocked.', 'اسٹوڈیو کے طریقۂ کار بدلے بغیر ماحول کی ترتیبات سے مفت مقامی اوپن سورس فراہم کنندگان تبدیل یا منسلک کریں۔ بامعاوضہ فراہم کنندگان بند رہیں گے۔')}
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {providers.map((p) => (
            <div key={p.id} className="py-4 first:pt-1 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {p.name}{' '}
                  <span className="font-mono text-[11px] font-normal text-slate-500">
                    [{p.modality.toUpperCase()}]
                  </span>
                </div>
                <div className="text-slate-700 dark:text-slate-300">{p.statusMessage}</div>
                <div className="font-mono text-[11px] text-slate-500">{tx('Endpoint / Model:', 'اینڈ پوائنٹ / ماڈل:')} {p.modelOrEndpoint}</div>
                {p.hardwareNote && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tx('Requirements:', 'ضروریات:')} {p.hardwareNote}
                  </div>
                )}
              </div>
              <span
                className={`font-mono font-semibold whitespace-nowrap shrink-0 ${
                  p.connected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : p.configured
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {p.connected
                  ? '{tx('VERIFIED CONNECTED', 'تصدیق شدہ منسلک')}'
                  : p.configured
                    ? '{tx('CONFIGURED · NOT VERIFIED', 'ترتیب موجود · تصدیق نہیں ہوئی')}'
                    : '{tx('NOT CONFIGURED', 'ترتیب موجود نہیں')}'}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // Section 17: Free Mode Status
  if (activeSection === 'free-mode') {
    return (
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx('17. Free Mode Policy, Firebase Separation & Zero-Cost Guarantee', '17۔ فری موڈ پالیسی، فائر بیس کی علیحدگی اور صفر لاگت کی ضمانت')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {tx('Google AI Studio Free Firebase Integration', 'Google AI Studio فری فائر بیس انضمام')}
              </div>
              <div>Project ID: <span className="font-mono">{FIREBASE_DB_META.projectId}</span></div>
              <div>Database ID: <span className="font-mono">{FIREBASE_DB_META.databaseId}</span></div>
              <div>{tx('Auth: Google Sign-In · Shared-Quota Firestore · No Blaze plan or Cloud Billing', 'توثیق: Google سائن اِن · مشترکہ کوٹہ Firestore · Blaze پلان یا Cloud Billing نہیں')}</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {tx('Strict AI Key & Model Separation', 'AI کیز اور ماڈلز کی سخت علیحدگی')}
              </div>
              <div>{tx('Policy Allowlist (not proof of access):', 'پالیسی کی اجازت یافتہ فہرست (رسائی کا ثبوت نہیں):')} <span className="font-mono">gemini-4-hydrogen, local-llm</span></div>
              <div>{tx('Actual model access must be verified for this project in Live Diagnostics. A listed model is not a promise of free availability.', 'اس پروجیکٹ میں ماڈل کی حقیقی رسائی لائیو تشخیص سے جانچنا ضروری ہے۔ فہرست میں نام ہونا مفت دستیابی کی ضمانت نہیں۔')}</div>
              <div>Paid Models: Hard-blocked with &ldquo;This feature is unavailable in Free Mode.&rdquo;</div>
              <div>Quota: {capabilities ? `${capabilities.dailyUsed}/${capabilities.dailyLimit} used/reserved today` : 'Tracked daily'}</div>
            </div>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {tx('Studio Feature Availability Matrix', 'اسٹوڈیو کی سہولتوں کی دستیابی')}
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {capabilities &&
              Object.entries(capabilities.features).map(([key, feat]) => (
                <div key={key} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{feat.label}</div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">
                      {feat.availableInFreeMode
                        ? `Available in Free Mode (${feat.model}) · ${feat.freeAlternative}`
                        : `${feat.message} Free alternative: ${feat.freeAlternative}`}
                    </div>
                  </div>
                  <span
                    className={`font-mono font-semibold whitespace-nowrap shrink-0 ${
                      feat.availableInFreeMode
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {feat.availableInFreeMode ? '{tx('FREE TIER', 'مفت درجہ')}' : '{tx('DISABLED IN FREE MODE', 'فری موڈ میں بند')}'}
                  </span>
                </div>
              ))}
          </div>
        </section>
      </div>
    );
  }

  // Section 18: Diagnostics & Self-Test Panel
  if (activeSection === 'diagnostics') {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-5 h-5" />
              {tx('18. Live System Diagnostics & Self-Test', '18۔ نظام کی براہِ راست تشخیص اور خودکار جانچ')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx('Runs real server, storage, AI API, provider, ZIP integrity, and browser checks — never fakes success', 'سرور، اسٹوریج، AI API، فراہم کنندہ، ZIP سالمیت اور براؤزر کی حقیقی جانچ کرتا ہے؛ کامیابی فرض نہیں کرتا۔')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {diagChecks && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnostics()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <Clipboard className="w-3.5 h-3.5" />
                  {copiedDiag ? '{tx('Copied JSON', 'JSON نقل ہو گیا')}' : '{tx('Copy Diagnostics', 'تشخیصی معلومات نقل کریں')}'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDiagnostics}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  {tx('Download Report', 'رپورٹ ڈاؤن لوڈ کریں')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleRunDiagnostics()}
              disabled={runningDiag}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${runningDiag ? 'animate-spin' : ''}`} />
              {runningDiag ? '{tx('Running Live Probes...', 'براہِ راست جانچ جاری ہے...')}' : '{tx('Run Live Diagnostics', 'براہِ راست تشخیص چلائیں')}'}
            </button>
          </div>
        </div>

        {diagError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {diagError}
          </div>
        )}

        {!diagChecks ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Click &ldquo;{tx('Run Live Diagnostics', 'براہِ راست تشخیص چلائیں')}&rdquo; to verify real connectivity for auth, Firestore, storage, free-tier Gemini API, providers, and ZIP export.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {diagChecks.map((c, idx) => (
              <div key={idx} className="py-3.5 flex items-start justify-between gap-4 text-xs">
                <div className="flex items-start gap-2.5">
                  {c.status === 'pass' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : c.status === 'fail' ? (
                    <XCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</div>
                    <div className="text-slate-600 dark:text-slate-400">{c.detail}</div>
                    <div className="text-[11px] text-slate-500">{tx('Affects:', 'متاثرہ سہولت:')} {c.affectedFeature}</div>
                    {c.troubleshooting && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300">
                        {tx('Guidance:', 'رہنمائی:')} {c.troubleshooting}
                      </div>
                    )}
                  </div>
                </div>
                <span
                  className={`font-mono font-semibold uppercase whitespace-nowrap shrink-0 ${
                    c.status === 'pass'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : c.status === 'fail'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {c.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  // Section 19: Application Settings (Dark/{tx('Light Mode', 'لائٹ موڈ')} + English/Urdu RTL UI)
  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {tx('19. Application Appearance & Language Settings', '19۔ ایپ کی ظاہری شکل اور زبان کی ترتیبات')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tx('Preferences are persisted locally in your browser without server billing calls', 'ترجیحات آپ کے براؤزر میں مقامی طور پر محفوظ ہوتی ہیں؛ سرور پر بلنگ کالز نہیں ہوتیں۔')}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            {tx('Studio Theme', 'اسٹوڈیو تھیم')}
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            {tx('Switch between crisp Editorial {tx('Light Mode', 'لائٹ موڈ')} and Low-Glare Studio {tx('Dark Mode', 'ڈارک موڈ')}.', 'روشن ایڈیٹوریل موڈ اور آنکھوں پر کم دباؤ والے ڈارک موڈ کے درمیان تبدیل کریں۔')}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onToggleTheme('light')}
              className={`inline-flex items-center gap-2 px-4 py-2 font-medium rounded-lg border ${
                theme === 'light'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Sun className="w-4 h-4" />
              {tx('Light Mode', 'لائٹ موڈ')}
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme('dark')}
              className={`inline-flex items-center gap-2 px-4 py-2 font-medium rounded-lg border ${
                theme === 'dark'
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Moon className="w-4 h-4" />
              {tx('Dark Mode', 'ڈارک موڈ')}
            </button>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            {tx('Interface Language & Direction (RTL / LTR)', 'انٹرفیس کی زبان اور سمت (RTL / LTR)')}
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            {tx('Toggle full Studio navigation between {tx('English (LTR)', 'English (LTR)')} and Urdu (RTL). Both modes support full Urdu Nastaliq-ready script editing.', 'اسٹوڈیو نیویگیشن کو انگریزی (LTR) اور اردو (RTL) میں تبدیل کریں۔ دونوں طریقوں میں اردو رسم الخط کی تدوین ممکن ہے۔')}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`inline-flex items-center gap-2 px-4 py-2 font-medium rounded-lg border ${
                lang === 'en'
                  ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Globe className="w-4 h-4" />
              {tx('English (LTR)', 'English (LTR)')}
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('ur')}
              className={`inline-flex items-center gap-2 px-4 py-2 font-medium rounded-lg border font-urdu ${
                lang === 'ur'
                  ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Globe className="w-4 h-4" />
              اردو (RTL)
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
