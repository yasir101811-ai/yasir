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

  const handleRunDiagnostics = async () => {
    setRunningDiag(true);
    setDiagError('');
    try {
      const serverRes = await fetchDiagnostics();
      const clientChecks: DiagnosticCheckResult[] = [
        {
          name: 'Firestore Database Connection Config',
          status: FIREBASE_DB_META.projectId ? 'pass' : 'fail',
          detail: `Configured Firestore project ${FIREBASE_DB_META.projectId} / DB ${FIREBASE_DB_META.databaseId} (Shared-Quota Free Tier).`,
          affectedFeature: 'Projects, Characters, Story Bible & Episodes Persistence',
        },
        {
          name: 'Browser Folder Picker (File System Access API)',
          status:
            typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
              ? 'pass'
              : 'warn',
          detail:
            typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
              ? 'showDirectoryPicker is available for direct local folder saving.'
              : 'Direct folder picker is unavailable in this browser/iframe context; individual MP4 & flat ZIP downloads work normally.',
          affectedFeature: 'Optional Save-to-Folder Action',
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
            16. Provider-Independent Media & AI Architecture
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Swap or connect free local open-source providers via environment configuration without altering studio workflows. Paid providers remain blocked.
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
                <div className="font-mono text-[11px] text-slate-500">Endpoint / Model: {p.modelOrEndpoint}</div>
                {p.hardwareNote && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Requirements: {p.hardwareNote}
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
                  ? 'VERIFIED CONNECTED'
                  : p.configured
                    ? 'CONFIGURED · NOT VERIFIED'
                    : 'NOT CONFIGURED'}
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
              17. Free Mode Policy, Firebase Separation & Zero-Cost Guarantee
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Google AI Studio Free Firebase Integration
              </div>
              <div>Project ID: <span className="font-mono">{FIREBASE_DB_META.projectId}</span></div>
              <div>Database ID: <span className="font-mono">{FIREBASE_DB_META.databaseId}</span></div>
              <div>Auth: Google Sign-In · Shared-Quota Firestore · No Blaze plan or Cloud Billing</div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Strict AI Key & Model Separation
              </div>
              <div>Policy Allowlist (not proof of access): <span className="font-mono">gemini-4-hydrogen, gemini-3.5-flash-lite, local-llm</span></div>
              <div>Actual model access must be verified for this project in Live Diagnostics. A listed model is not a promise of free availability.</div>
              <div>Paid Models: Hard-blocked with &ldquo;This feature is unavailable in Free Mode.&rdquo;</div>
              <div>Quota: {capabilities ? `${capabilities.dailyUsed}/${capabilities.dailyLimit} used/reserved today` : 'Tracked daily'}</div>
            </div>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Studio Feature Availability Matrix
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
                    {feat.availableInFreeMode ? 'FREE TIER' : 'DISABLED IN FREE MODE'}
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
              18. Live System Diagnostics & Self-Test
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Runs real server, storage, AI API, provider, ZIP integrity, and browser checks — never fakes success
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
                  {copiedDiag ? 'Copied JSON' : 'Copy Diagnostics'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDiagnostics}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Report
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
              {runningDiag ? 'Running Live Probes...' : 'Run Live Diagnostics'}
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
            Click &ldquo;Run Live Diagnostics&rdquo; to verify real connectivity for auth, Firestore, storage, free-tier Gemini API, providers, and ZIP export.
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
                    <div className="text-[11px] text-slate-500">Affects: {c.affectedFeature}</div>
                    {c.troubleshooting && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300">
                        Guidance: {c.troubleshooting}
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

  // Section 19: Application Settings (Dark/Light Mode + English/Urdu RTL UI)
  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          19. Application Appearance & Language Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Preferences are persisted locally in your browser without server billing calls
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            Studio Theme
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Switch between crisp Editorial Light Mode and Low-Glare Studio Dark Mode.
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
              Light Mode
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
              Dark Mode
            </button>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            Interface Language & Direction (RTL / LTR)
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Toggle full Studio navigation between English (LTR) and Urdu (RTL). Both modes support full Urdu Nastaliq-ready script editing.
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
              English (LTR)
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
