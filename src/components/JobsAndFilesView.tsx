import React, { useMemo, useState } from 'react';
import {
  {tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')},
  CheckCircle2,
  {tx('Download', 'ڈاؤن لوڈ')},
  FileText,
  FolderDown,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  ExportRecord,
  Generation{tx('Job', 'جاب')},
  ProjectAsset,
} from '../types/studio';
import {
  cancel{tx('Job', 'جاب')},
  downloadAssetBlob,
  exportVerifiedZip{tx('Bundle', 'پیک')},
  retry{tx('Job', 'جاب')},
  triggerBlob{tx('Download', 'ڈاؤن لوڈ')},
} from '../lib/api';
import {
  applyEpisodePlanResults,
  applyFullAnalysisResults,
  delete{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}dAsset,
  recordExportHistory,
  sync{tx('Job', 'جاب')}ToFirestore,
  toggleAsset{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}d,
  updateDramaProject,
  updateEpisode,
} from '../lib/firestoreService';

interface Props {
  lang: 'en' | 'ur';
  activeSection: 'jobs' | 'files' | 'downloads';
  project: DramaProject;
  characters: CharacterProfile[];
  episodes: Episode[];
  assets: ProjectAsset[];
  exportsHistory: ExportRecord[];
  jobs: Generation{tx('Job', 'جاب')}[];
  onRefresh: () => Promise<void>;
  onRefresh{tx('Job', 'جاب')}s: () => Promise<void>;
}

function sortAssetsChronologically(list: ProjectAsset[]): ProjectAsset[] {
  return [...list].sort((a, b) => {
    const da = a.dramaOrder ?? 999999;
    const db = b.dramaOrder ?? 999999;
    if (da !== db) return da - db;
    const ea = a.episodeOrder ?? 999;
    const eb = b.episodeOrder ?? 999;
    if (ea !== eb) return ea - eb;
    const sa = a.sceneOrder ?? 999;
    const sb = b.sceneOrder ?? 999;
    if (sa !== sb) return sa - sb;
    const ca = a.clipOrder ?? 999;
    const cb = b.clipOrder ?? 999;
    if (ca !== cb) return ca - cb;
    return a.fileName.localeCompare(b.fileName, undefined, { numeric: true });
  });
}

export const {tx('Job', 'جاب')}sAnd{tx('Files', 'فائلیں')}View: React.FC<Props> = ({
  lang,
  activeSection,
  project,
  characters,
  episodes,
  assets,
  exportsHistory,
  jobs,
  onRefresh,
  onRefresh{tx('Job', 'جاب')}s,
}) => {
  const tx = (en: string, ur: string) => (lang === 'ur' ? ur : en);
  const [applying{tx('Job', 'جاب')}Id, setApplying{tx('Job', 'جاب')}Id] = useState<string | null>(null);
  const [jobActionMsg, set{tx('Job', 'جاب')}ActionMsg] = useState('');

  // File manager & downloads state
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [selectedEpFilter, setSelectedEpFilter] = useState<string>('all');
  const [downloadMsg, set{tx('Download', 'ڈاؤن لوڈ')}Msg] = useState('');
  const [downloadingId, set{tx('Download', 'ڈاؤن لوڈ')}ingId] = useState<string | null>(null);
  const [exportingZip, setExportingZip] = useState(false);

  const orderedAssets = useMemo(() => sortAssetsChronologically(assets), [assets]);

  const filteredAssets = useMemo(() => {
    return orderedAssets.filter((a) => {
      if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
      if (selectedEpFilter !== 'all' && a.episodeId !== selectedEpFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!a.fileName.toLowerCase().includes(q) && !a.kind.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [orderedAssets, kindFilter, selectedEpFilter, searchQuery]);

  const totalStorageBytes = assets.reduce((sum, a) => sum + (a.byte{tx('Size', 'سائز')} || 0), 0);

  const handleApply{tx('Job', 'جاب')}Result = async (job: Generation{tx('Job', 'جاب')}) => {
    if (!job.result) return;
    setApplying{tx('Job', 'جاب')}Id(job.id);
    set{tx('Job', 'جاب')}ActionMsg('');
    try {
      if (job.jobType === 'full_story_analysis') {
        const res = await applyFullAnalysisResults(project, characters, job.result);
        set{tx('Job', 'جاب')}ActionMsg(
          `Applied complete Story Analysis to project (${res.addedCharacters} new character profiles created).`
        );
      } else if (job.jobType === 'episode_plan' && job.result.episodePlans) {
        const count = await applyEpisodePlanResults(
          project.id,
          episodes,
          job.result.episodePlans,
          job.model
        );
        set{tx('Job', 'جاب')}ActionMsg(`Applied ${count} planned episode(s) and scene shot lists to Firestore.`);
      } else if (job.jobType === 'story_outline' && job.result.storyBibleAddition) {
        const merged = [project.storyBible, job.result.storyBibleAddition]
          .filter(Boolean)
          .join('\n\n---\n\n');
        await updateDramaProject(project.id, { storyBible: merged });
        set{tx('Job', 'جاب')}ActionMsg(`Appended story outline expansion to Story Bible.`);
      } else if (job.episodeId) {
        const target = episodes.find((e) => e.id === job.episodeId);
        if (target) {
          await updateEpisode(project.id, target.id, {
            ai{tx('Model', 'ماڈل')}Used: job.model,
            ...(job.result.scenes ? { scenes: job.result.scenes } : {}),
            ...(job.result.urduScript ? { urduScript: job.result.urduScript } : {}),
            ...(job.result.voiceDirectionNotes
              ? { voiceDirectionNotes: job.result.voiceDirectionNotes }
              : {}),
            ...(job.result.continuityReport
              ? {
                  voiceDirectionNotes: [
                    target.voiceDirectionNotes,
                    `[Continuity Audit — ${job.model}]\n${job.result.continuityReport}`,
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                }
              : {}),
          });
          set{tx('Job', 'جاب')}ActionMsg(`Applied ${job.jobType} output to Episode ${target.episodeNumber}.`);
        }
      }
      await onRefresh();
    } catch (err) {
      set{tx('Job', 'جاب')}ActionMsg(err instanceof Error ? err.message : 'Could not apply job output.');
    } finally {
      setApplying{tx('Job', 'جاب')}Id(null);
    }
  };

  const handle{tx('Retry', 'دوبارہ کوشش')}{tx('Job', 'جاب')} = async (jobId: string) => {
    set{tx('Job', 'جاب')}ActionMsg('');
    try {
      const { job } = await retry{tx('Job', 'جاب')}(jobId);
      await sync{tx('Job', 'جاب')}ToFirestore(job);
      await onRefresh{tx('Job', 'جاب')}s();
      set{tx('Job', 'جاب')}ActionMsg(`Re-queued job ${jobId} for durable background execution.`);
    } catch (err) {
      set{tx('Job', 'جاب')}ActionMsg(err instanceof Error ? err.message : '{tx('Retry', 'دوبارہ کوشش')} failed.');
    }
  };

  const handle{tx('Cancel', 'منسوخ')}{tx('Job', 'جاب')} = async (jobId: string) => {
    set{tx('Job', 'جاب')}ActionMsg('');
    try {
      const { job } = await cancel{tx('Job', 'جاب')}(jobId);
      await sync{tx('Job', 'جاب')}ToFirestore(job);
      await onRefresh{tx('Job', 'جاب')}s();
      set{tx('Job', 'جاب')}ActionMsg(`{tx('Cancel', 'منسوخ')}led job ${jobId}.`);
    } catch (err) {
      set{tx('Job', 'جاب')}ActionMsg(err instanceof Error ? err.message : '{tx('Cancel', 'منسوخ')} failed.');
    }
  };

  const handle{tx('Download', 'ڈاؤن لوڈ')}SingleAsset = async (asset: ProjectAsset) => {
    set{tx('Download', 'ڈاؤن لوڈ')}ingId(asset.id);
    set{tx('Download', 'ڈاؤن لوڈ')}Msg('');
    try {
      const { blob } = await downloadAssetBlob(project.id, asset.id, true, asset.sha256);
      triggerBlob{tx('Download', 'ڈاؤن لوڈ')}(blob, asset.fileName);
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(`{tx('Download', 'ڈاؤن لوڈ')}ed ${asset.fileName} (${(asset.byte{tx('Size', 'سائز')} / 1024).toFixed(1)} KB).`);
    } catch (err) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(err instanceof Error ? err.message : `Failed to download ${asset.fileName}.`);
    } finally {
      set{tx('Download', 'ڈاؤن لوڈ')}ingId(null);
    }
  };

  const handleBatchNormal{tx('Download', 'ڈاؤن لوڈ')}s = async (targetAssets: ProjectAsset[], label: string) => {
    if (targetAssets.length === 0) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(`No uploaded media files found for ${label}.`);
      return;
    }
    set{tx('Download', 'ڈاؤن لوڈ')}Msg(`{tx('Download', 'ڈاؤن لوڈ')}ing ${targetAssets.length} file(s) sequentially (${label})...`);
    let okCount = 0;
    for (const a of targetAssets) {
      try {
        const { blob } = await downloadAssetBlob(project.id, a.id, true, a.sha256);
        triggerBlob{tx('Download', 'ڈاؤن لوڈ')}(blob, a.fileName);
        okCount += 1;
        await new Promise((r) => setTimeout(r, 250));
      } catch {
        // Continue remaining downloads cleanly
      }
    }
    set{tx('Download', 'ڈاؤن لوڈ')}Msg(
      `Started ${okCount} of ${targetAssets.length} individual file downloads (${label}) in numeric order without nesting inside a ZIP.`
    );
  };

  const handleSaveToFolderPicker = async (targetAssets: ProjectAsset[]) => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(
        'Browser directory picker (File System Access API) is unavailable in this browser or iframe context. Use individual file downloads or flat ZIP instead.'
      );
      return;
    }
    if (targetAssets.length === 0) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg('No uploaded files available to write to folder.');
      return;
    }
    try {
      const dirHandle = await picker();
      let written = 0;
      for (const a of targetAssets) {
        const { blob } = await downloadAssetBlob(project.id, a.id, true, a.sha256);
        const fileHandle = await dirHandle.getFileHandle(a.fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        written += 1;
      }
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(`Saved ${written} individual files directly to chosen local folder.`);
    } catch (err) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(err instanceof Error ? err.message : 'Folder save cancelled or unsupported.');
    }
  };

  const handle{tx('Download', 'ڈاؤن لوڈ')}TextScript = (ep: Episode) => {
    const content = `# Episode ${ep.episodeNumber}: ${ep.title}\n\n## Synopsis\n${ep.synopsis}\n\n## Urdu Dialogue\n${ep.urduScript}\n\n## Voice Direction Notes\n${ep.voiceDirectionNotes}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlob{tx('Download', 'ڈاؤن لوڈ')}(blob, `Episode_${String(ep.episodeNumber).padStart(2, '0')}_Script.txt`);
  };

  const handleExportFlatZip = async () => {
    setExportingZip(true);
    set{tx('Download', 'ڈاؤن لوڈ')}Msg('');
    try {
      const activeAssets = orderedAssets.filter((a) => !a.archived);
      // Character identity references are mandatory backup material even if an
      // operator previously archived the corresponding media record.
      const requiredReferenceIds = new Set(
        characters.flatMap((character) => [
          ...(character.referenceAssetId ? [character.referenceAssetId] : []),
          ...(character.additionalRefAssetIds || []),
        ])
      );
      const assetsById = new Map(orderedAssets.map((asset) => [asset.id, asset]));
      const missingReferenceIds = [...requiredReferenceIds].filter((id) => !assetsById.has(id));
      if (missingReferenceIds.length > 0) {
        throw new Error(
          `Backup blocked: ${missingReferenceIds.length} character reference image record(s) are missing from this project's asset list. Re-upload them before exporting.`
        );
      }
      const backupAssets = new Map(activeAssets.map((asset) => [asset.id, asset]));
      for (const id of requiredReferenceIds) {
        const asset = assetsById.get(id);
        if (asset) backupAssets.set(id, asset);
      }
      if (backupAssets.size > 60) {
        throw new Error('Backup blocked: this project needs more than 60 media files. Reduce the media selection or export in smaller groups.');
      }
      const res = await exportVerifiedZip{tx('Bundle', 'پیک')}({
        project,
        characters,
        episodes,
        includeAssets: [...backupAssets.values()].map((a) => ({ ...a, assetId: a.id })),
      });

      await recordExportHistory(project.id, {
        bundleName: res.bundleName,
        fileCount: res.fileCount,
        totalBytes: res.totalBytes,
        zipSha256: res.zipSha256,
        integrityVerified: res.integrityVerified,
        includedSections: res.includedSections,
      });

      triggerBlob{tx('Download', 'ڈاؤن لوڈ')}(res.blob, res.bundleName);
      await onRefresh();
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(
        `Verified flat ZIP downloaded (${res.fileCount} files, no nested ZIPs, SHA-256 ${res.zipSha256.slice(0, 12)}…).`
      );
    } catch (err) {
      set{tx('Download', 'ڈاؤن لوڈ')}Msg(err instanceof Error ? err.message : 'ZIP export failed.');
    } finally {
      setExportingZip(false);
    }
  };

  const handleBackupJson = () => {
    const backup = {
      format: 'dastaan-studio-project-data',
      version: 1,
      exportedAt: new Date().toISOString(),
      freeMode: true,
      project,
      characters,
      episodes,
      assets,
      exportsHistory,
      mediaIncluded: false,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    triggerBlob{tx('Download', 'ڈاؤن لوڈ')}(blob, `${project.id}-project-data-no-media.json`);
    set{tx('Download', 'ڈاؤن لوڈ')}Msg('Project data JSON downloaded. This file contains asset metadata only; use Verified Flat ZIP to include media and character reference images.');
  };

  // Section 13: Production {tx('Job', 'جاب')}s
  if (activeSection === 'jobs') {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx('13. Durable Production {tx('Job', 'جاب')}s Queue', '13۔ مستقل پروڈکشن جابز کی قطار')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx('{tx('Job', 'جاب')}s persist on the server across browser reloads/closures · Pending, processing, completed, failed, and cancelled states tracked cleanly', 'جابز براؤزر بند یا ریفریش ہونے کے بعد بھی سرور پر محفوظ رہتی ہیں · زیرِ انتظار، جاری، مکمل، ناکام اور منسوخ حالتیں محفوظ رہتی ہیں')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh{tx('Job', 'جاب')}s()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {tx('Refresh Queue', 'قطار تازہ کریں')}
          </button>
        </div>

        {jobActionMsg && (
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{jobActionMsg}</p>
        )}

        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {tx('No background AI jobs queued for this drama project yet.', 'اس ڈرامہ پروجیکٹ کے لیے ابھی کوئی بیک گراؤنڈ AI جاب موجود نہیں۔')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">{tx('Job', 'جاب')}</th>
                  <th className="py-2.5 pr-4 font-medium">{tx('Model', 'ماڈل')}</th>
                  <th className="py-2.5 pr-4 font-medium">{tx('Status', 'حالت')}</th>
                  <th className="py-2.5 pr-4 font-medium text-right">{tx('Attempts', 'کوششیں')}</th>
                  <th className="py-2.5 pr-4 font-medium text-right">{tx('Cost', 'لاگت')}</th>
                  <th className="py-2.5 font-medium text-right">{tx('Actions', 'اقدامات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{job.jobType}</div>
                      <div className="font-mono text-[11px] text-slate-500">{job.id}</div>
                      {job.errorMessage && (
                        <div className="text-red-700 dark:text-red-400 mt-1 max-w-md">{job.errorMessage}</div>
                      )}
                      {job.resultSummary && (
                        <div className="text-emerald-700 dark:text-emerald-400 mt-1 max-w-md">{job.resultSummary}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-700 dark:text-slate-300">{job.model}</td>
                    <td className="py-3 pr-4 font-mono font-medium">
                      <span
                        className={
                          job.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : job.status === 'failed' || job.status === 'cancelled'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">
                      {job.attempts}/{job.max{tx('Attempts', 'کوششیں')}}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      $0.00
                    </td>
                    <td className="py-3 text-right space-x-2">
                      {job.status === 'completed' && job.result && (
                        <button
                          type="button"
                          onClick={() => void handleApply{tx('Job', 'جاب')}Result(job)}
                          disabled={applying{tx('Job', 'جاب')}Id === job.id}
                          className="px-2.5 py-1 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-md"
                        >
                          {applying{tx('Job', 'جاب')}Id === job.id ? '{tx('Applying...', 'لاگو ہو رہا ہے...')}' : '{tx('Apply to Project', 'پروجیکٹ میں شامل کریں')}'}
                        </button>
                      )}
                      {job.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => void handle{tx('Retry', 'دوبارہ کوشش')}{tx('Job', 'جاب')}(job.id)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
                        >
                          {tx('Retry', 'دوبارہ کوشش')}
                        </button>
                      )}
                      {(job.status === 'pending' || job.status === 'queued' || job.status === 'processing') && (
                        <button
                          type="button"
                          onClick={() => void handle{tx('Cancel', 'منسوخ')}{tx('Job', 'جاب')}(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-md"
                        >
                          <XCircle className="w-3 h-3" /> {tx('Cancel', 'منسوخ')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  // Section 14: File Manager
  if (activeSection === 'files') {
    const toggleSelect = (id: string) => {
      setSelectedAssetIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    };

    const selectedAssetsList = filteredAssets.filter((a) => selectedAssetIds.has(a.id));

    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx('14. Chronological File Manager & Asset Storage', '14۔ ترتیب وار فائل مینیجر اور میڈیا اسٹوریج')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sorted strictly by numeric drama/episode/scene/clip order · Total storage:{' '}
              <span className="font-mono tabular-nums font-medium">
                {(totalStorageBytes / 1024).toFixed(1)} KB
              </span>
            </p>
          </div>
          {selectedAssetsList.length > 0 && (
            <button
              type="button"
              onClick={() => void handleBatchNormal{tx('Download', 'ڈاؤن لوڈ')}s(selectedAssetsList, `${selectedAssetsList.length} selected`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              <{tx('Download', 'ڈاؤن لوڈ')} className="w-3.5 h-3.5" />
              {tx('Download', 'ڈاؤن لوڈ')} Selected ({selectedAssetsList.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search filename..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
          >
            <option value="all">All File Types ({orderedAssets.length})</option>
            <option value="manual_video">Video Clips (MP4/WebM)</option>
            <option value="manual_audio">Voice & Audio (WAV/MP3)</option>
            <option value="character_ref">Character Reference Images</option>
            <option value="story_source">Original Story Documents</option>
          </select>
          <select
            value={selectedEpFilter}
            onChange={(e) => setSelectedEpFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{tx('All Episodes', 'تمام اقساط')}</option>
            {episodes.map((ep) => (
              <option key={ep.id} value={ep.id}>
                Episode {ep.episodeNumber}: {ep.title}
              </option>
            ))}
          </select>
        </div>

        {downloadMsg && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200">
            {downloadMsg}
          </div>
        )}

        {filteredAssets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {tx('No files match this filter. Upload reference portraits, story files, MP4 clips, or WAV/MP3 audio in studio tabs.', 'اس فلٹر سے کوئی فائل نہیں ملی۔ اسٹوڈیو ٹیبز میں کرداروں کی تصاویر، کہانی کی فائلیں، MP4 کلپس یا WAV/MP3 آڈیو اپ لوڈ کریں۔')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredAssets.map((asset) => (
              <div key={asset.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedAssetIds.has(asset.id)}
                    onChange={() => toggleSelect(asset.id)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {asset.fileName}{' '}
                      {asset.archived && <span className="text-amber-700 dark:text-amber-400">({tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}d)</span>}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {asset.kind} · {(asset.byte{tx('Size', 'سائز')} / 1024).toFixed(1)} KB
                      {asset.episodeOrder ? ` · Ep ${asset.episodeOrder}` : ''}
                      {asset.sceneOrder ? ` Sc ${asset.sceneOrder}` : ''}
                      {' · '}SHA-256 {asset.sha256.slice(0, 12)}…
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingId === asset.id}
                    onClick={() => void handle{tx('Download', 'ڈاؤن لوڈ')}SingleAsset(asset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                  >
                    <{tx('Download', 'ڈاؤن لوڈ')} className="w-3.5 h-3.5" />
                    {tx('Download', 'ڈاؤن لوڈ')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleAsset{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}d(project.id, asset.id, !asset.archived);
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                  >
                    <{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')} className="w-3.5 h-3.5" />
                    {asset.archived ? '{tx('Restore', 'بحال کریں')}' : '{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}'}
                  </button>
                  {asset.archived && (
                    <button
                      type="button"
                      onClick={async () => {
                        await delete{tx('Archive', 'محفوظ شدہ فہرست میں رکھیں')}dAsset(project.id, asset.id);
                        await onRefresh();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {tx('Delete', 'حذف کریں')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  // Section 15: {tx('Download', 'ڈاؤن لوڈ')}s (Direct MP4/WAV/Script {tx('Download', 'ڈاؤن لوڈ')}s + Optional Flat ZIP)
  const videoAssets = orderedAssets.filter((a) => !a.archived && a.kind === 'manual_video');
  const allActiveMedia = orderedAssets.filter((a) => !a.archived);

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              15. Direct Clip {tx('Download', 'ڈاؤن لوڈ')}s & Optional Flat ZIP Export
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx('Download', 'ڈاؤن لوڈ')} normal individual MP4 clips & scripts directly in chronological order (no nested ZIP-inside-ZIP archives)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBackupJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <{tx('Download', 'ڈاؤن لوڈ')} className="w-3.5 h-3.5" />
              {tx('Project Data JSON (No Media)', 'پروجیکٹ ڈیٹا JSON (میڈیا کے بغیر)')}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveToFolderPicker(allActiveMedia)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <FolderDown className="w-3.5 h-3.5" />
              {tx('Save to Local Folder', 'مقامی فولڈر میں محفوظ کریں')}
            </button>
            <button
              type="button"
              onClick={() => void handleExportFlatZip()}
              disabled={exportingZip}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {exportingZip ? '{tx('Verifying Flat ZIP...', 'ZIP کی تصدیق ہو رہی ہے...')}' : '{tx('Optional Flat ZIP Pack', 'اختیاری ZIP پیک')}'}
            </button>
          </div>
        </div>

        {downloadMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{downloadMsg}</span>
          </div>
        )}

        {/* Batch {tx('Download', 'ڈاؤن لوڈ')} Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Whole Drama Video Clips', 'پورے ڈرامے کے ویڈیو کلپس')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {videoAssets.length} uploaded MP4/WebM clip(s) ordered Ep 01 → Scene 01 → Clip 001.
            </p>
            <button
              type="button"
              onClick={() => void handleBatchNormal{tx('Download', 'ڈاؤن لوڈ')}s(videoAssets, 'whole drama MP4s')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              <{tx('Download', 'ڈاؤن لوڈ')} className="w-3.5 h-3.5" />
              {tx('Download', 'ڈاؤن لوڈ')} All Drama Clips
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Episode Scripts (TXT)', 'اقساط کے اسکرپٹس (TXT)')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {tx('Download', 'ڈاؤن لوڈ')} UTF-8 Urdu & voice-cue scripts episode by episode.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {episodes.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => handle{tx('Download', 'ڈاؤن لوڈ')}TextScript(ep)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileText className="w-3 h-3" /> Ep {String(ep.episodeNumber).padStart(2, '0')}
                </button>
              ))}
              {episodes.length === 0 && <span className="text-slate-400">No episodes yet</span>}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Per-Episode Clip Batch', 'ہر قسط کے کلپس')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {tx('Download', 'ڈاؤن لوڈ')} all MP4/audio files for a single episode in sequence.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {episodes.map((ep) => {
                const epMedia = allActiveMedia.filter((a) => a.episodeId === ep.id);
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => void handleBatchNormal{tx('Download', 'ڈاؤن لوڈ')}s(epMedia, `Episode ${ep.episodeNumber}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <{tx('Download', 'ڈاؤن لوڈ')} className="w-3 h-3" /> Ep {ep.episodeNumber} ({epMedia.length})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Individual Clip & Media Table */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx('Individual Uploaded Media {tx('Files', 'فائلیں')}', 'الگ الگ اپ لوڈ شدہ میڈیا فائلیں')} ({allActiveMedia.length})
          </h3>
          {allActiveMedia.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No uploaded MP4, audio, or portrait files yet. Every file uploaded appears here with its own direct {tx('Download', 'ڈاؤن لوڈ')} button.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl px-4">
              {allActiveMedia.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{a.fileName}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {a.kind} · {(a.byte{tx('Size', 'سائز')} / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handle{tx('Download', 'ڈاؤن لوڈ')}SingleAsset(a)}
                    disabled={downloadingId === a.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                  >
                    <{tx('Download', 'ڈاؤن لوڈ')} className="w-3.5 h-3.5" />
                    {downloadingId === a.id ? '{tx('Download', 'ڈاؤن لوڈ')}ing...' : '{tx('Download', 'ڈاؤن لوڈ')} File'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ZIP Export History */}
        {exportsHistory.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {tx('Verified ZIP Export History', 'تصدیق شدہ ZIP ایکسپورٹ کی تاریخ')}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-4 font-medium">{tx('Bundle', 'پیک')}</th>
                    <th className="py-2 pr-4 font-medium text-right">{tx('Files', 'فائلیں')}</th>
                    <th className="py-2 pr-4 font-medium text-right">{tx('Size', 'سائز')}</th>
                    <th className="py-2 pr-4 font-medium">SHA-256</th>
                    <th className="py-2 font-medium">{tx('Status', 'حالت')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {exportsHistory.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">{ex.bundleName}</td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">{ex.fileCount}</td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">
                        {(ex.totalBytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-500">{ex.zipSha256.slice(0, 18)}…</td>
                      <td className="py-2 text-emerald-700 dark:text-emerald-400 font-medium">
                        {ex.integrityVerified ? 'Verified Flat ZIP' : 'Unverified'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
