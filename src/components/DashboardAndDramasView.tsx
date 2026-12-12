import React, { useState } from 'react';
import {
  Archive,
  BookOpen,
  Copy,
  Edit3,
  Film,
  FolderOpen,
  FolderPlus,
  RotateCcw,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  GenerationJob,
  ProjectAsset,
} from '../types/studio';
import {
  deleteDramaProjectSafely,
  deleteArchivedAsset,
  duplicateDramaProject,
  restoreProjectFromBackup,
  updateDramaProject,
  listProjectCharacters,
  listProjectEpisodes,
  registerProjectAsset,
  updateCharacterProfile,
} from '../lib/firestoreService';
import { deleteManualAsset, uploadManualAsset } from '../lib/api';
import { verifyBrowserProjectPack } from '../lib/projectPackRestore';

interface Props {
  mode: 'dashboard' | 'dramas';
  lang: 'en' | 'ur';
  projects: DramaProject[];
  activeProject: DramaProject | null;
  characters: CharacterProfile[];
  episodes: Episode[];
  assets: ProjectAsset[];
  jobs: GenerationJob[];
  onSelectProject: (id: string) => void;
  onCreateNewClick: () => void;
  onNavigateSection: (section: string) => void;
  onReloadProjects: () => Promise<void>;
}

export const DashboardAndDramasView: React.FC<Props> = ({
  mode,
  lang,
  projects,
  activeProject,
  characters,
  episodes,
  assets,
  jobs,
  onSelectProject,
  onCreateNewClick,
  onNavigateSection,
  onReloadProjects,
}) => {
  const isUrdu = lang === 'ur';
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteProj, setConfirmDeleteProj] = useState<DramaProject | null>(null);
  const [deleteTypedTitle, setDeleteTypedTitle] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const visibleProjects = projects.filter((p) => (showArchived ? true : p.status !== 'archived'));

  const handleRenameSubmit = async (p: DramaProject) => {
    if (!renameText.trim()) return;
    setBusyId(p.id);
    setStatusMsg('');
    setStatusIsError(false);
    try {
      await updateDramaProject(p.id, { title: renameText.trim() });
      setRenamingId(null);
      await onReloadProjects();
      setStatusMsg(`Renamed drama project to "${renameText.trim()}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Rename failed.');
      setStatusIsError(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (p: DramaProject) => {
    setBusyId(p.id);
    setStatusMsg('');
    setStatusIsError(false);
    try {
      const cloned = await duplicateDramaProject(p);
      await onReloadProjects();
      onSelectProject(cloned.id);
      setStatusMsg(`Duplicated "${p.title}" into "${cloned.title}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Duplication failed.');
      setStatusIsError(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArchive = async (p: DramaProject) => {
    setBusyId(p.id);
    setStatusMsg('');
    setStatusIsError(false);
    try {
      const nextStatus = p.status === 'archived' ? 'active' : 'archived';
      await updateDramaProject(p.id, { status: nextStatus });
      await onReloadProjects();
      setStatusMsg(`Project "${p.title}" marked as ${nextStatus}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Archive update failed.');
      setStatusIsError(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDeleteProj) return;
    setBusyId(confirmDeleteProj.id);
    try {
      await deleteDramaProjectSafely(confirmDeleteProj.id);
      setConfirmDeleteProj(null);
      setDeleteTypedTitle('');
      await onReloadProjects();
      setStatusMsg(`Deleted project "${confirmDeleteProj.title}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Delete failed.');
      setStatusIsError(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadJsonBackup = () => {
    if (!activeProject) {
      setStatusMsg('Select a drama before creating its backup.');
      setStatusIsError(true);
      return;
    }
    try {
      const backup = {
        format: 'dastaan-studio-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        project: activeProject,
        characters,
        episodes,
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Dastaan_${activeProject.title.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80) || 'Drama'}_Backup.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMsg(`Created JSON backup for "${activeProject.title}" with ${characters.length} character(s) and ${episodes.length} episode(s). Media files are not embedded.`);
      setStatusIsError(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not create JSON backup.');
      setStatusIsError(true);
    }
  };

  const handleRestoreJsonBackup = async (file: File) => {
    setStatusMsg('');
    setStatusIsError(false);
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Backup file exceeds the 20 MB import safety limit.');
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        format?: string;
        version?: number;
        project?: DramaProject;
        characters?: CharacterProfile[];
        episodes?: Episode[];
        assets?: ProjectAsset[];
        mediaIncluded?: boolean;
      };
      const isProjectDataExport = parsed.format === 'dastaan-studio-project-data';
      if (
        (parsed.format !== undefined &&
          parsed.format !== 'dastaan-studio-backup' &&
          parsed.format !== 'dastaan-studio-project-data') ||
        (parsed.version !== undefined && parsed.version !== 1) ||
        (isProjectDataExport && (parsed.mediaIncluded !== false || !Array.isArray(parsed.assets))) ||
        (parsed.assets !== undefined && !Array.isArray(parsed.assets)) ||
        (parsed.assets?.length ?? 0) > 200 ||
        (parsed.assets || []).some((asset) =>
          !asset || typeof asset !== 'object' ||
          typeof asset.id !== 'string' || !asset.id.trim() ||
          typeof asset.fileName !== 'string' ||
          typeof asset.mimeType !== 'string' ||
          (asset.sha256 !== undefined && !/^[a-f0-9]{64}$/i.test(asset.sha256)) ||
          (asset.byteSize !== undefined && (!Number.isSafeInteger(asset.byteSize) || asset.byteSize < 0))
        ) ||
        !parsed.project ||
        typeof parsed.project.title !== 'string' ||
        !parsed.project.title.trim() ||
        (parsed.characters !== undefined && !Array.isArray(parsed.characters)) ||
        (parsed.episodes !== undefined && !Array.isArray(parsed.episodes)) ||
        (parsed.characters?.length ?? 0) > 150 ||
        (parsed.episodes?.length ?? 0) > 200 ||
        (parsed.characters || []).some((character) =>
          !character || typeof character !== 'object' ||
          (character.name !== undefined && typeof character.name !== 'string') ||
          (character.role !== undefined && typeof character.role !== 'string') ||
          (character.voiceProfileName !== undefined && typeof character.voiceProfileName !== 'string') ||
          (character.referenceAssetId !== undefined && typeof character.referenceAssetId !== 'string') ||
          (character.referenceAssetHash !== undefined && typeof character.referenceAssetHash !== 'string') ||
          (character.additionalRefAssetIds !== undefined &&
            (!Array.isArray(character.additionalRefAssetIds) ||
              character.additionalRefAssetIds.length > 6 ||
              character.additionalRefAssetIds.some((id) => typeof id !== 'string' || !id.trim()))) ||
          (character.additionalRefAssetHashes !== undefined &&
            (!character.additionalRefAssetHashes ||
              typeof character.additionalRefAssetHashes !== 'object' ||
              Array.isArray(character.additionalRefAssetHashes) ||
              Object.values(character.additionalRefAssetHashes).some(
                (hash) => typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)
              )))
        ) ||
        (parsed.episodes || []).some((episode) =>
          !episode || typeof episode !== 'object' ||
          (episode.title !== undefined && typeof episode.title !== 'string') ||
          (episode.episodeNumber !== undefined &&
            (!Number.isInteger(episode.episodeNumber) || episode.episodeNumber < 1)) ||
          (episode.scenes !== undefined &&
            (!Array.isArray(episode.scenes) || episode.scenes.length > 500))
        )
      ) {
        throw new Error('Invalid or oversized JSON backup. Check the project, character, and episode data.');
      }
      const charactersWithReferenceImages = (parsed.characters || []).filter(
        (character) => Boolean(character.referenceAssetId) ||
          (character.additionalRefAssetIds?.length ?? 0) > 0
      ).length;
      const restored = await restoreProjectFromBackup({
        project: parsed.project,
        characters: parsed.characters,
        episodes: parsed.episodes,
      });
      await onReloadProjects();
      onSelectProject(restored.id);
      setStatusMsg(
        isProjectDataExport
          ? `Restored drama "${restored.title}" from metadata-only project JSON. ${parsed.assets?.length ?? 0} media record(s) were described in the file, but media binaries are not included; re-upload required media and character reference images.`
          : charactersWithReferenceImages > 0
            ? `Restored drama "${restored.title}". ${charactersWithReferenceImages} character(s) had reference images in the backup; media files are not transferred by JSON restore, so re-upload those images to re-establish visual references.`
            : `Restored drama "${restored.title}" from backup JSON. Media files are not included.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not restore JSON backup.');
      setStatusIsError(true);
    }
  };

  const handleRestoreZipBackup = async (file: File) => {
    setStatusMsg('ZIP کی فائلوں اور SHA-256 Manifest کی تصدیق ہو رہی ہے…');
    setStatusIsError(false);
    let restoredProjectId: string | null = null;
    const uploadedAssetIds: string[] = [];
    const registeredAssetIds: string[] = [];
    try {
      const verified = await verifyBrowserProjectPack(file);
      if (verified.media.some(({ metadata }) => metadata.rightsAuthorized !== true)) {
        throw new Error('ZIP میں ایسی میڈیا فائل ہے جس کے حقوق کی اجازت محفوظ نہیں؛ Restore روک دیا گیا۔');
      }
      const restored = await restoreProjectFromBackup({
        project: verified.snapshot.project as unknown as DramaProject,
        characters: verified.snapshot.characters as unknown as CharacterProfile[],
        episodes: verified.snapshot.episodes as unknown as Episode[],
      }, { deferCharacterIdentityLocks: true });
      restoredProjectId = restored.id;

      const restoredCharacters = await listProjectCharacters(restored.id);
      const restoredEpisodes = await listProjectEpisodes(restored.id);
      const characterByCode = new Map(restoredCharacters.map((character) => [character.permanentCharacterCode, character]));
      const episodeByNumber = new Map(restoredEpisodes.map((episode) => [episode.episodeNumber, episode]));
      const oldCharacterById = new Map(verified.snapshot.characters.map((character) => [String(character.id || ''), String(character.permanentCharacterCode || '')]));
      const oldEpisodeById = new Map(verified.snapshot.episodes.map((episode) => [String(episode.id || ''), Number(episode.episodeNumber || 0)]));
      const assetIdMap = new Map<string, { id: string; sha256: string }>();
      let uploaded = 0;

      for (const { metadata, bytes } of verified.media) {
        const originalId = String(metadata.assetId);
        const fileName = String(metadata.fileName).split(/[\\/]/).pop() || 'restored-media';
        const assetId = `restore_${crypto.randomUUID().replace(/-/g, '')}`;
        uploadedAssetIds.push(assetId);
        let binary = '';
        const chunkSize = 0x8000;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
        }
        const uploadedAsset = await uploadManualAsset({
          projectId: restored.id,
          assetId,
          fileName,
          mimeType: String(metadata.mimeType),
          base64Data: btoa(binary),
          rightsAuthorized: true,
        });
        const kind = ['character_ref', 'manual_video', 'manual_audio', 'script_export', 'zip_bundle', 'story_source', 'manual_document'].includes(String(metadata.kind))
          ? metadata.kind as ProjectAsset['kind']
          : String(metadata.mimeType).startsWith('image/') ? 'character_ref'
            : String(metadata.mimeType).startsWith('video/') ? 'manual_video'
              : String(metadata.mimeType).startsWith('audio/') ? 'manual_audio' : 'manual_document';
        const oldCharacterCode = metadata.characterId ? oldCharacterById.get(String(metadata.characterId)) : undefined;
        const oldEpisodeNumber = metadata.episodeId ? oldEpisodeById.get(String(metadata.episodeId)) : undefined;
        await registerProjectAsset(restored.id, {
          id: assetId,
          kind,
          fileName: uploadedAsset.fileName,
          mimeType: uploadedAsset.mimeType,
          byteSize: uploadedAsset.byteSize,
          sha256: uploadedAsset.sha256,
          ...(oldCharacterCode && characterByCode.get(oldCharacterCode) ? { characterId: characterByCode.get(oldCharacterCode)!.id } : {}),
          ...(oldEpisodeNumber && episodeByNumber.get(oldEpisodeNumber) ? { episodeId: episodeByNumber.get(oldEpisodeNumber)!.id } : {}),
          ...(typeof metadata.dramaOrder === 'number' ? { dramaOrder: metadata.dramaOrder } : {}),
          ...(typeof metadata.episodeOrder === 'number' ? { episodeOrder: metadata.episodeOrder } : {}),
          ...(typeof metadata.sceneOrder === 'number' ? { sceneOrder: metadata.sceneOrder } : {}),
          ...(typeof metadata.clipOrder === 'number' ? { clipOrder: metadata.clipOrder } : {}),
          ...(typeof metadata.durationSeconds === 'number' ? { durationSeconds: metadata.durationSeconds } : {}),
          sourceType: metadata.sourceType === 'sample_demo' || metadata.sourceType === 'ai_generated' ? metadata.sourceType : 'manual_upload',
          rightsAuthorized: true,
          archived: Boolean(metadata.archived),
        });
        registeredAssetIds.push(assetId);
        assetIdMap.set(originalId, { id: assetId, sha256: uploadedAsset.sha256 });
        uploaded += 1;
      }

      for (const original of verified.snapshot.characters) {
        const code = String(original.permanentCharacterCode || '');
        const restoredCharacter = characterByCode.get(code);
        if (!restoredCharacter) continue;
        const primary = original.referenceAssetId ? assetIdMap.get(String(original.referenceAssetId)) : undefined;
        const additional = (Array.isArray(original.additionalRefAssetIds) ? original.additionalRefAssetIds : [])
          .map((id) => assetIdMap.get(String(id)))
          .filter((entry): entry is { id: string; sha256: string } => Boolean(entry));
        const additionalHashes = Object.fromEntries(additional.map((entry) => [entry.id, entry.sha256]));
        // Apply primary reference fields while the restored character is unlocked.
        // Firestore intentionally freezes primary identity references after locking.
        await updateCharacterProfile(restored.id, restoredCharacter.id, {
          ...(primary ? { referenceAssetId: primary.id, referenceAssetHash: primary.sha256, referenceImageName: String(original.referenceImageName || '') } : {}),
          ...(additional.length ? { additionalRefAssetIds: additional.map((entry) => entry.id), additionalRefAssetHashes: additionalHashes } : {}),
          continuityLocked: Boolean(original.continuityLocked),
        });
      }

      await onReloadProjects();
      onSelectProject(restored.id);
      setStatusMsg(`Verified ZIP restored: "${restored.title}". ${verified.snapshot.characters.length} کردار، ${verified.snapshot.episodes.length} اقساط اور ${uploaded} میڈیا فائلیں واپس آ گئیں؛ ${verified.fileCount} فائلوں کی Manifest اور SHA-256 تصدیق کامیاب رہی۔`);
    } catch (err) {
      const cleanupFailures: string[] = [];
      if (restoredProjectId) {
        for (const assetId of uploadedAssetIds) {
          try {
            await deleteManualAsset(restoredProjectId, assetId);
          } catch (cleanupError) {
            cleanupFailures.push(cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
          }
        }
        for (const assetId of registeredAssetIds) {
          try {
            await deleteArchivedAsset(restoredProjectId, assetId);
          } catch (cleanupError) {
            cleanupFailures.push(cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
          }
        }
        try {
          await deleteDramaProjectSafely(restoredProjectId);
        } catch (cleanupError) {
          cleanupFailures.push(cleanupError instanceof Error ? cleanupError.message : String(cleanupError));
        }
      }
      const originalMessage = err instanceof Error ? err.message : 'نامعلوم خرابی';
      setStatusMsg(
        `ZIP Restore مکمل نہ ہو سکا: ${originalMessage}${cleanupFailures.length ? ` خودکار صفائی مکمل نہ ہو سکی: ${cleanupFailures.join('; ')}` : restoredProjectId || uploadedAssetIds.length ? ' جزوی Restore کی صفائی مکمل کر دی گئی۔' : ''}`
      );
      setStatusIsError(true);
    }
  };

  const totalScenes = episodes.reduce((s, e) => s + (e.scenes?.length || 0), 0);
  const totalClipPlans = episodes.reduce(
    (s, e) => s + (e.scenes || []).reduce((cs, sc) => cs + (sc.clipCount || 1), 0),
    0
  );
  const completedJobsCount = jobs.filter((j) => j.status === 'completed').length;

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className={`p-3.5 rounded-xl border text-xs ${statusIsError ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200' : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'}`}>
          {statusMsg}
        </div>
      )}

      {mode === 'dashboard' && (
        <>
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {activeProject ? activeProject.title : (isUrdu ? 'داستان اسٹوڈیو کا جائزہ' : 'Dastaan Studio Overview')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeProject
                    ? `${activeProject.genre} · ${activeProject.language} · Original Story ${activeProject.originalStory ? 'Preserved' : 'Not submitted yet'}`
                    : (isUrdu ? 'کہانیوں، کرداروں، اقساط اور کلپس کے لیے ڈرامہ پروجیکٹ بنائیں یا منتخب کریں۔' : 'Create or select a drama project to manage stories, characters, episodes, and clip downloads.')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateSection('story-submit')}
                  className="px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
                >
                  {isUrdu ? 'کہانی جمع یا ترمیم کریں' : 'Submit / Edit Story'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('downloads')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  {isUrdu ? 'ڈاؤن لوڈز کھولیں' : 'Open Downloads'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{isUrdu ? 'ڈرامے' : 'Dramas'}</span>
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {projects.length}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{isUrdu ? 'کردار' : 'Characters'}</span>
                  <Users className="w-4 h-4" />
                </div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {characters.length}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{isUrdu ? 'اقساط / مناظر' : 'Episodes / Scenes'}</span>
                  <Film className="w-4 h-4" />
                </div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {episodes.length} <span className="text-sm font-normal text-slate-500">/ {totalScenes}</span>
                </div>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{isUrdu ? 'منصوبہ بند کلپس / فائلیں' : 'Planned Clips / Assets'}</span>
                  <FolderOpen className="w-4 h-4" />
                </div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {totalClipPlans} <span className="text-sm font-normal text-slate-500">/ {assets.length}</span>
                </div>
              </div>
            </div>

            {/* Workflow Checklist */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigateSection('story-submit')}
                className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {isUrdu ? 'مرحلہ 1 · اصل کہانی' : 'Step 1 · Original Story Input'}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {activeProject?.originalStory
                    ? `${activeProject.originalStory.length.toLocaleString()} characters preserved (${activeProject.storySourceType || 'pasted'}).`
                    : (isUrdu ? 'اردو یا انگریزی کہانی یہاں لکھیں یا TXT / DOCX / PDF اپ لوڈ کریں۔' : 'Paste Urdu/English story text or upload TXT / DOCX / PDF.')}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('story-analysis')}
                className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {isUrdu ? 'مرحلہ 2 · کہانی کا تجزیہ اور کردار' : 'Step 2 · Story Analysis & Characters'}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {activeProject?.storyAnalysis
                    ? `${activeProject.storyAnalysis.events?.length || 0} chronological events · ${characters.length} characters`
                    : (isUrdu ? `مفت درجے کا تجزیہ چلائیں یا اسٹوری بائبل خود شامل کریں (${completedJobsCount} مکمل جابز)۔` : `Run free-tier analysis or add Story Bible manually (${completedJobsCount} completed jobs).`)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('episodes')}
                className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {isUrdu ? 'مرحلہ 3 · اقساط، کلپس اور ڈاؤن لوڈز' : 'Step 3 · Episodes, Clips & Downloads'}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {episodes.length > 0
                    ? (isUrdu ? `${episodes.length} اقساط تیار ہیں · الگ MP4 اور اختیاری ZIP ڈاؤن لوڈ دستیاب ہیں۔` : `${episodes.length} episodes ready · Individual MP4 & optional flat ZIP downloads.`)
                    : (isUrdu ? 'اقساط کی تعداد، دورانیہ یا کہانی کے ابواب کے مطابق منصوبہ بنائیں۔' : 'Plan episodes by count, target duration, or story chapters.')}
                </div>
              </button>
            </div>
          </section>
        </>
      )}

      {/* Multi-Drama Project Manager */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'میرے ڈرامہ پروجیکٹس (الگ ورک اسپیس)' : 'My Drama Projects (Isolated Workspaces)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isUrdu ? 'ہر ڈرامے کی کہانی، کردار، آوازیں، اقساط، میڈیا فائلیں اور ایکسپورٹس الگ محفوظ رہتے ہیں۔' : 'Each drama keeps its own Story Bible, characters, voices, episodes, media files, and exports'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'JSON بیک اپ بحال کریں' : 'Restore JSON Backup'}</span>
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleRestoreJsonBackup(f);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-amber-400 dark:text-slate-950 rounded-lg hover:opacity-90 cursor-pointer">
              <Archive className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'تصدیق شدہ ZIP بحال کریں' : 'Restore Verified ZIP'}</span>
              <input
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleRestoreZipBackup(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              disabled={!activeProject}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {isUrdu ? 'موجودہ ڈرامے کا بیک اپ ایکسپورٹ کریں' : 'Export Active Drama Backup'}
            </button>
            <button
              type="button"
              onClick={onCreateNewClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              {isUrdu ? 'نیا ڈرامہ بنائیں' : 'Create New Drama'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            {isUrdu ? `${projects.length} میں سے ${visibleProjects.length} ڈرامہ پروجیکٹس دکھائے جا رہے ہیں` : `Showing ${visibleProjects.length} of ${projects.length} drama project(s)`}
          </span>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>{isUrdu ? 'آرکائیو شدہ ڈرامے بھی دکھائیں' : 'Include archived dramas'}</span>
          </label>
        </div>

        {visibleProjects.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {isUrdu ? 'اس فہرست میں ابھی کوئی ڈرامہ پروجیکٹ موجود نہیں۔' : 'No drama projects in this view yet.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleProjects.map((p) => {
              const isSelected = activeProject?.id === p.id;
              return (
                <div
                  key={p.id}
                  className="py-4 first:pt-2 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {renamingId === p.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameSubmit(p)}
                          disabled={busyId === p.id}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-amber-400 dark:text-slate-950 rounded-lg"
                        >
                          {isUrdu ? 'محفوظ کریں' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          {isUrdu ? 'منسوخ کریں' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProject(p.id)}
                          className="text-base font-semibold text-slate-900 dark:text-slate-100 hover:underline text-left"
                        >
                          {p.title}
                        </button>
                        {isSelected && (
                          <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            [{isUrdu ? 'فعال' : 'ACTIVE'}]
                          </span>
                        )}
                        {p.status === 'archived' && (
                          <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                            [{isUrdu ? 'آرکائیو شدہ' : 'ARCHIVED'}]
                          </span>
                        )}
                      </div>
                    )}
                    <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                      {p.logline}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>{p.genre}</span>
                      <span>·</span>
                      <span>{p.language}</span>
                      <span>·</span>
                      <span className="tabular-nums">{p.characterCount || 0} {isUrdu ? 'حروف' : 'chars'}</span>
                      <span>·</span>
                      <span className="tabular-nums">{p.episodeCount || 0} {isUrdu ? 'اقساط' : 'eps'}</span>
                      <span>·</span>
                      <span>ID: {p.id}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isSelected && (
                      <button
                        type="button"
                        onClick={() => onSelectProject(p.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
                      >
                        {isUrdu ? 'کھولیں' : 'Open'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(p.id);
                        setRenameText(p.title);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isUrdu ? 'نام تبدیل کریں' : 'Rename'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(p)}
                      disabled={busyId === p.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {isUrdu ? 'نقل بنائیں' : 'Duplicate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(p)}
                      disabled={busyId === p.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {p.status === 'archived' ? (
                        <>
                          <><RotateCcw className="w-3.5 h-3.5" /> {isUrdu ? 'بحال کریں' : 'Restore'}</>
                        </>
                      ) : (
                        <>
                          <><Archive className="w-3.5 h-3.5" /> {isUrdu ? 'آرکائیو کریں' : 'Archive'}</>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteProj(p);
                        setDeleteTypedTitle('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isUrdu ? 'حذف کریں' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Safe Deletion Confirmation Modal */}
      {confirmDeleteProj && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'پروجیکٹ مستقل حذف کرنے کی تصدیق' : 'Confirm Permanent Project Deletion'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isUrdu ? <>اس عمل سے <strong className="text-slate-900 dark:text-slate-100">{confirmDeleteProj.title}</strong>، اس کے کرداروں کا ڈیٹا اور اقساط کے اسکرپٹس مستقل حذف ہو جائیں گے۔ مقامی نقل درکار ہو تو پہلے JSON بیک اپ ایکسپورٹ کریں۔</> : <>This will permanently remove <strong className="text-slate-900 dark:text-slate-100">{confirmDeleteProj.title}</strong>, its character database, and its episode scripts. Export a JSON backup first if you want a local copy.</>}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isUrdu ? 'تصدیق کے لیے پروجیکٹ کا نام لکھیں:' : 'Type project title to confirm:'} <span className="font-mono">{confirmDeleteProj.title}</span>
              </label>
              <input
                type="text"
                value={deleteTypedTitle}
                onChange={(e) => setDeleteTypedTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProj(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {isUrdu ? 'منسوخ کریں' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deleteTypedTitle.trim() !== confirmDeleteProj.title.trim() || busyId === confirmDeleteProj.id}
                onClick={() => void handleDeleteConfirmed()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-40"
              >
                {busyId === confirmDeleteProj.id ? (isUrdu ? 'حذف ہو رہا ہے...' : 'Deleting...') : (isUrdu ? 'ہمیشہ کے لیے حذف کریں' : 'Delete Forever')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
