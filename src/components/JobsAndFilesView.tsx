import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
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
  GenerationJob,
  ProjectAsset,
} from '../types/studio';
import {
  cancelJob,
  downloadAssetBlob,
  exportVerifiedZipBundle,
  retryJob,
  triggerBlobDownload,
} from '../lib/api';
import {
  applyEpisodePlanResults,
  applyFullAnalysisResults,
  deleteArchivedAsset,
  recordExportHistory,
  syncJobToFirestore,
  toggleAssetArchived,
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
  jobs: GenerationJob[];
  onRefresh: () => Promise<void>;
  onRefreshJobs: () => Promise<void>;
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

export const JobsAndFilesView: React.FC<Props> = ({
  lang,
  activeSection,
  project,
  characters,
  episodes,
  assets,
  exportsHistory,
  jobs,
  onRefresh,
  onRefreshJobs,
}) => {
  const tx = (en: string, ur: string) => (lang === 'ur' ? ur : en);
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [jobActionMsg, setJobActionMsg] = useState('');

  // File manager & downloads state
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [selectedEpFilter, setSelectedEpFilter] = useState<string>('all');
  const [downloadMsg, setDownloadMsg] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioPreviewAssetId, setAudioPreviewAssetId] = useState<string | null>(null);
  const [previewingAudioId, setPreviewingAudioId] = useState<string | null>(null);
  const [audioPreviewError, setAudioPreviewError] = useState('');

  useEffect(() => () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  }, [audioPreviewUrl]);

  const handlePreviewAudio = async (asset: ProjectAsset) => {
    setPreviewingAudioId(asset.id);
    setAudioPreviewError('');
    try {
      const { blob } = await downloadAssetBlob(project.id, asset.id, false, asset.sha256);
      const nextUrl = URL.createObjectURL(blob);
      setAudioPreviewUrl(nextUrl);
      setAudioPreviewAssetId(asset.id);
    } catch (err) {
      setAudioPreviewError(err instanceof Error ? err.message : tx('Could not load audio preview.', 'آڈیو پیش منظر لوڈ نہیں ہو سکا۔'));
    } finally {
      setPreviewingAudioId(null);
    }
  };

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

  const totalStorageBytes = assets.reduce((sum, a) => sum + (a.byteSize || 0), 0);

  const handleApplyJobResult = async (job: GenerationJob) => {
    if (!job.result) return;
    setApplyingJobId(job.id);
    setJobActionMsg('');
    try {
      if (job.jobType === 'full_story_analysis') {
        const res = await applyFullAnalysisResults(project, characters, job.result);
        setJobActionMsg(
          lang === 'ur' ? `مکمل کہانی کا تجزیہ پروجیکٹ میں شامل کر دیا گیا؛ ${res.addedCharacters} نئے کرداروں کے پروفائل بنائے گئے۔` : `Applied complete Story Analysis to project (${res.addedCharacters} new character profiles created).`
        );
      } else if (job.jobType === 'episode_plan' && job.result.episodePlans) {
        const count = await applyEpisodePlanResults(
          project.id,
          episodes,
          job.result.episodePlans,
          job.model
        );
        setJobActionMsg(lang === 'ur' ? `${count} منصوبہ بند اقساط اور مناظر کی شاٹ فہرستیں Firestore میں شامل کر دی گئیں۔` : `Applied ${count} planned episode(s) and scene shot lists to Firestore.`);
      } else if (job.jobType === 'story_outline' && job.result.storyBibleAddition) {
        const merged = [project.storyBible, job.result.storyBibleAddition]
          .filter(Boolean)
          .join('\n\n---\n\n');
        await updateDramaProject(project.id, { storyBible: merged });
        setJobActionMsg(tx('Appended story outline expansion to Story Bible.', 'کہانی کے خاکے کی توسیع اسٹوری بائبل میں شامل کر دی گئی۔'));
      } else if (job.episodeId) {
        const target = episodes.find((e) => e.id === job.episodeId);
        if (target) {
          await updateEpisode(project.id, target.id, {
            aiModelUsed: job.model,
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
          setJobActionMsg(`Applied ${job.jobType} output to Episode ${target.episodeNumber}.`);
        }
      }
      await onRefresh();
    } catch (err) {
      setJobActionMsg(err instanceof Error ? err.message : tx('Could not apply job output.', 'جاب کا نتیجہ لاگو نہیں ہو سکا۔'));
    } finally {
      setApplyingJobId(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setJobActionMsg('');
    try {
      const { job } = await retryJob(jobId);
      await syncJobToFirestore(job);
      await onRefreshJobs();
      setJobActionMsg(lang === 'ur' ? `جاب ${jobId} کو پس منظر میں دوبارہ قطار میں شامل کر دیا گیا۔` : `Re-queued job ${jobId} for durable background execution.`);
    } catch (err) {
      setJobActionMsg(err instanceof Error ? err.message : tx('Retry failed.', 'دوبارہ کوشش ناکام ہو گئی۔'));
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setJobActionMsg('');
    try {
      const { job } = await cancelJob(jobId);
      await syncJobToFirestore(job);
      await onRefreshJobs();
      setJobActionMsg(lang === 'ur' ? `جاب ${jobId} منسوخ کر دی گئی۔` : `Cancelled job ${jobId}.`);
    } catch (err) {
      setJobActionMsg(err instanceof Error ? err.message : tx('Cancel failed.', 'منسوخی ناکام ہو گئی۔'));
    }
  };

  const handleDownloadSingleAsset = async (asset: ProjectAsset) => {
    setDownloadingId(asset.id);
    setDownloadMsg('');
    try {
      const { blob } = await downloadAssetBlob(project.id, asset.id, true, asset.sha256);
      triggerBlobDownload(blob, asset.fileName);
      setDownloadMsg(`Downloaded ${asset.fileName} (${(asset.byteSize / 1024).toFixed(1)} KB).`);
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : `Failed to download ${asset.fileName}.`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleBatchNormalDownloads = async (targetAssets: ProjectAsset[], label: string) => {
    if (targetAssets.length === 0) {
      setDownloadMsg(lang === 'ur' ? `${label} کے لیے کوئی اپ لوڈ شدہ میڈیا فائل نہیں ملی۔` : `No uploaded media files found for ${label}.`);
      return;
    }
    setDownloadMsg(lang === 'ur' ? `${label} کی ${targetAssets.length} فائلیں ترتیب سے ڈاؤن لوڈ ہو رہی ہیں...` : `Downloading ${targetAssets.length} file(s) sequentially (${label})...`);
    let okCount = 0;
    for (const a of targetAssets) {
      try {
        const { blob } = await downloadAssetBlob(project.id, a.id, true, a.sha256);
        triggerBlobDownload(blob, a.fileName);
        okCount += 1;
        await new Promise((r) => setTimeout(r, 250));
      } catch {
        // Continue remaining downloads cleanly
      }
    }
    setDownloadMsg(
      `Started ${okCount} of ${targetAssets.length} individual file downloads (${label}) in numeric order without nesting inside a ZIP.`
    );
  };

  const handleSaveToFolderPicker = async (targetAssets: ProjectAsset[]) => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      setDownloadMsg(
        'Browser directory picker (File System Access API) is unavailable in this browser or iframe context. Use individual file downloads or flat ZIP instead.'
      );
      return;
    }
    if (targetAssets.length === 0) {
      setDownloadMsg(tx('No uploaded files available to write to folder.', 'فولڈر میں محفوظ کرنے کے لیے کوئی اپ لوڈ شدہ فائل موجود نہیں۔'));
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
      setDownloadMsg(lang === 'ur' ? `${written} الگ فائلیں منتخب مقامی فولڈر میں محفوظ کر دی گئیں۔` : `Saved ${written} individual files directly to chosen local folder.`);
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : tx('Folder save cancelled or unsupported.', 'فولڈر میں محفوظ کرنا منسوخ ہوا یا براؤزر میں دستیاب نہیں۔'));
    }
  };

  const handleDownloadTextScript = (ep: Episode) => {
    const content = `# Episode ${ep.episodeNumber}: ${ep.title}\n\n## Synopsis\n${ep.synopsis}\n\n## Urdu Dialogue\n${ep.urduScript}\n\n## Voice Direction Notes\n${ep.voiceDirectionNotes}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, `Episode_${String(ep.episodeNumber).padStart(2, '0')}_Script.txt`);
  };

  const handleExportFlatZip = async () => {
    setExportingZip(true);
    setDownloadMsg('');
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
        throw new Error(tx('Backup blocked: this project needs more than 60 media files. Reduce the media selection or export in smaller groups.', 'بیک اپ روک دیا گیا: اس پروجیکٹ میں 60 سے زیادہ میڈیا فائلیں ہیں۔ فائلیں کم کریں یا چھوٹے گروپس میں ایکسپورٹ کریں۔'));
      }
      const res = await exportVerifiedZipBundle({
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

      triggerBlobDownload(res.blob, res.bundleName);
      await onRefresh();
      setDownloadMsg(
        `Verified flat ZIP downloaded (${res.fileCount} files, no nested ZIPs, SHA-256 ${res.zipSha256.slice(0, 12)}…).`
      );
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : 'ZIP export failed.');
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
    triggerBlobDownload(blob, `${project.id}-project-data-no-media.json`);
    setDownloadMsg('Project data JSON downloaded. This file contains asset metadata only; use Verified Flat ZIP to include media and character reference images.');
  };

  // Section 13: Production Jobs
  if (activeSection === 'jobs') {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx('13. Durable Production Jobs Queue', '13۔ مستقل پروڈکشن جابز کی قطار')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx('Jobs persist on the server across browser reloads/closures · Pending, processing, completed, failed, and cancelled states tracked cleanly', 'جابز براؤزر ریفریش یا بند ہونے کے بعد بھی سرور پر محفوظ رہتی ہیں؛ زیرِ انتظار، جاری، مکمل، ناکام اور منسوخ حالتیں واضح طور پر دکھائی جاتی ہیں۔')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshJobs()}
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
                      {job.attempts}/{job.maxAttempts}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      $0.00
                    </td>
                    <td className="py-3 text-right space-x-2">
                      {job.status === 'completed' && job.result && (
                        <button
                          type="button"
                          onClick={() => void handleApplyJobResult(job)}
                          disabled={applyingJobId === job.id}
                          className="px-2.5 py-1 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-md"
                        >
                          {applyingJobId === job.id ? tx('Applying...', 'لاگو ہو رہا ہے...') : tx('Apply to Project', 'پروجیکٹ میں شامل کریں')}
                        </button>
                      )}
                      {job.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(job.id)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
                        >
                          {tx('Retry', 'دوبارہ کوشش')}
                        </button>
                      )}
                      {(job.status === 'pending' || job.status === 'queued' || job.status === 'processing') && (
                        <button
                          type="button"
                          onClick={() => void handleCancelJob(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-md"
                        >
                          <XCircle className="w-3 h-3" /> {tx('Cancel', 'منسوخ کریں')}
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
              onClick={() => void handleBatchNormalDownloads(selectedAssetsList, `${selectedAssetsList.length} selected`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              {tx('Download Selected', 'منتخب فائلیں ڈاؤن لوڈ کریں')} ({selectedAssetsList.length})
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
              placeholder={tx('Search filename...', 'فائل کا نام تلاش کریں...')}
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{tx('All File Types', 'تمام فائل اقسام')} ({orderedAssets.length})</option>
            <option value="manual_video">{tx('Video Clips (MP4/WebM)', 'ویڈیو کلپس (MP4/WebM)')}</option>
            <option value="manual_audio">{tx('Voice & Audio (WAV/MP3)', 'آواز اور آڈیو (WAV/MP3)')}</option>
            <option value="generated_audio">{tx('AI-Generated Voice Audio', 'AI سے تیار کردہ آواز')}</option>
            <option value="character_ref">{tx('Character Reference Images', 'کرداروں کی حوالہ تصاویر')}</option>
            <option value="story_source">{tx('Original Story Documents', 'اصل کہانی کی دستاویزات')}</option>
          </select>
          <select
            value={selectedEpFilter}
            onChange={(e) => setSelectedEpFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{tx('All Episodes', 'تمام اقساط')}</option>
            {episodes.map((ep) => (
              <option key={ep.id} value={ep.id}>
                {tx('Episode', 'قسط')} {ep.episodeNumber}: {ep.title}
              </option>
            ))}
          </select>
        </div>

        {audioPreviewError && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{audioPreviewError}</p>}
        {audioPreviewUrl && audioPreviewAssetId && (
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {tx('Audio preview', 'آڈیو کا پیش منظر')}: {orderedAssets.find((asset) => asset.id === audioPreviewAssetId)?.fileName || audioPreviewAssetId}
            </div>
            <audio key={audioPreviewAssetId} controls preload="metadata" src={audioPreviewUrl} className="w-full" />
          </div>
        )}

        {downloadMsg && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200">
            {downloadMsg}
          </div>
        )}

        {filteredAssets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            {tx('No files match this filter. Upload reference portraits, story files, MP4 clips, or WAV/MP3 audio in studio tabs.', 'اس فلٹر سے کوئی فائل نہیں ملی۔ اسٹوڈیو ٹیبز میں کرداروں کی حوالہ تصاویر، کہانی کی فائلیں، MP4 کلپس یا WAV/MP3 آڈیو اپ لوڈ کریں۔')}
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
                      {asset.archived && <span className="text-amber-700 dark:text-amber-400">({tx('Archived', 'آرکائیو شدہ')})</span>}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {asset.kind} · {(asset.byteSize / 1024).toFixed(1)} KB
                      {asset.episodeOrder ? ` · Ep ${asset.episodeOrder}` : ''}
                      {asset.sceneOrder ? ` Sc ${asset.sceneOrder}` : ''}
                      {' · '}SHA-256 {asset.sha256.slice(0, 12)}…
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {(asset.kind === 'manual_audio' || asset.kind === 'generated_audio') && (
                    <button
                      type="button"
                      disabled={previewingAudioId === asset.id}
                      onClick={() => void handlePreviewAudio(asset)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium border border-slate-300 dark:border-slate-600 rounded-lg"
                    >
                      {previewingAudioId === asset.id ? tx('Loading audio...', 'آڈیو لوڈ ہو رہی ہے...') : tx('Play Audio', 'آڈیو سنیں')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={downloadingId === asset.id}
                    onClick={() => void handleDownloadSingleAsset(asset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {tx('Download', 'ڈاؤن لوڈ')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleAssetArchived(project.id, asset.id, !asset.archived);
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {asset.archived ? tx('Restore', 'بحال کریں') : tx('Archive', 'آرکائیو کریں')}
                  </button>
                  {asset.archived && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteArchivedAsset(project.id, asset.id);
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

  // Section 15: Downloads (Direct MP4/WAV/Script Downloads + Optional Flat ZIP)
  const videoAssets = orderedAssets.filter((a) => !a.archived && a.kind === 'manual_video');
  const allActiveMedia = orderedAssets.filter((a) => !a.archived);

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {tx('15. Direct Clip Downloads & Optional Flat ZIP Export', '15۔ کلپس ڈاؤن لوڈ اور اختیاری ZIP ایکسپورٹ')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tx('Download normal individual MP4 clips & scripts directly in chronological order (no nested ZIP-inside-ZIP archives)', 'انفرادی MP4 کلپس اور اسکرپٹس کو ترتیب وار براہِ راست ڈاؤن لوڈ کریں؛ ZIP کے اندر ZIP نہیں بنائی جاتی۔')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBackupJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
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
              {exportingZip ? tx('Verifying Flat ZIP...', 'ZIP کی تصدیق ہو رہی ہے...') : tx('Optional Flat ZIP Pack', 'اختیاری ZIP پیک')}
            </button>
          </div>
        </div>

        {downloadMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{downloadMsg}</span>
          </div>
        )}

        {/* Batch Download Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Whole Drama Video Clips', 'پورے ڈرامے کے ویڈیو کلپس')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {tx(`${videoAssets.length} uploaded MP4/WebM clip(s) ordered Ep 01 → Scene 01 → Clip 001.`, `${videoAssets.length} اپ لوڈ شدہ MP4/WebM کلپس قسط، منظر اور کلپ کی ترتیب سے۔`)}
            </p>
            <button
              type="button"
              onClick={() => void handleBatchNormalDownloads(videoAssets, 'whole drama MP4s')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              {tx('Download All Drama Clips', 'ڈرامے کے تمام کلپس ڈاؤن لوڈ کریں')}
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Episode Scripts (TXT)', 'اقساط کے اسکرپٹس (TXT)')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {tx('Download UTF-8 Urdu & voice-cue scripts episode by episode.', 'UTF-8 اردو اور آواز کی ہدایات والے اسکرپٹس ہر قسط کے حساب سے ڈاؤن لوڈ کریں۔')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {episodes.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => handleDownloadTextScript(ep)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <FileText className="w-3 h-3" /> Ep {String(ep.episodeNumber).padStart(2, '0')}
                </button>
              ))}
              {episodes.length === 0 && <span className="text-slate-400">{tx('No episodes yet', 'ابھی کوئی قسط نہیں')}</span>}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{tx('Per-Episode Clip Batch', 'ہر قسط کے کلپس کا مجموعہ')}</div>
            <p className="text-slate-500 dark:text-slate-400">
              {tx('Download all MP4/audio files for a single episode in sequence.', 'ایک قسط کی تمام MP4 اور آڈیو فائلیں ترتیب سے ڈاؤن لوڈ کریں۔')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {episodes.map((ep) => {
                const epMedia = allActiveMedia.filter((a) => a.episodeId === ep.id);
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => void handleBatchNormalDownloads(epMedia, `Episode ${ep.episodeNumber}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <Download className="w-3 h-3" /> Ep {ep.episodeNumber} ({epMedia.length})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Individual Clip & Media Table */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tx('Individual Uploaded Media Files', 'انفرادی اپ لوڈ شدہ میڈیا فائلیں')} ({allActiveMedia.length})
          </h3>
          {allActiveMedia.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              {tx('No uploaded MP4, audio, or portrait files yet. Every file uploaded appears here with its own direct Download button.', 'ابھی کوئی MP4، آڈیو یا تصویر اپ لوڈ نہیں ہوئی۔ ہر اپ لوڈ شدہ فائل یہاں اپنے ڈاؤن لوڈ بٹن کے ساتھ نظر آئے گی۔')}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl px-4">
              {allActiveMedia.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{a.fileName}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {a.kind} · {(a.byteSize / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadSingleAsset(a)}
                    disabled={downloadingId === a.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === a.id ? tx('Downloading...', 'ڈاؤن لوڈ ہو رہا ہے...') : tx('Download File', 'فائل ڈاؤن لوڈ کریں')}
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
                        {ex.integrityVerified ? tx('Verified Flat ZIP', 'تصدیق شدہ ZIP') : tx('Unverified', 'غیر تصدیق شدہ')}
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
