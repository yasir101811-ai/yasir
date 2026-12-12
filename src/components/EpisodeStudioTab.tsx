import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Copy,
  FileText,
  Film,
  Mic,
  Plus,
  ShieldAlert,
  Sparkles,
  Upload,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  FreeTierModel,
  JobType,
  SceneShot,
} from '../types/studio';
import { fetchAssetBlobUrl, uploadManualAsset } from '../lib/api';
import {
  createEpisode,
  registerProjectAsset,
  updateDramaProject,
  updateEpisode,
} from '../lib/firestoreService';
import { PaidFeatureNotice } from './PaidFeatureNotice';

interface Props {
  lang: 'en' | 'ur';
  activeSection: 'episodes' | 'scenes' | 'video-prod' | 'voice-prod';
  project: DramaProject;
  episodes: Episode[];
  characters: CharacterProfile[];
  selectedEpisodeId: string | null;
  onSelectEpisode: (episodeId: string) => void;
  onRefresh: () => Promise<void>;
  onRequestAiJob: (
    jobType: JobType,
    model: FreeTierModel,
    userNotes?: string,
    episode?: Episode,
    planOverrides?: {
      preferredEpisodeCount?: number;
      desiredEpisodeMinutes?: number;
      supportedClipSeconds?: number;
    }
  ) => void;
}

export const EpisodeStudioTab: React.FC<Props> = ({
  lang,
  activeSection,
  project,
  episodes,
  characters,
  selectedEpisodeId,
  onSelectEpisode,
  onRefresh,
  onRequestAiJob,
}) => {
  const activeEpisode =
    episodes.find((e) => e.id === selectedEpisodeId) ?? episodes[0] ?? null;

  // Episode planning parameters
  const [prefEpCount, setPrefEpCount] = useState(project.preferredEpisodeCount || 3);
  const [desiredMinutes, setDesiredMinutes] = useState(project.desiredEpisodeMinutes || 5);
  const [supportedClipSec, setSupportedClipSec] = useState(project.supportedClipSeconds || 5);
  const [planModel, setPlanModel] = useState<FreeTierModel>('gemini-4-hydrogen');

  const [showNewEp, setShowNewEp] = useState(false);
  const [newEpTitle, setNewEpTitle] = useState('');
  const [newEpSynopsis, setNewEpSynopsis] = useState('');
  const [newEpMinutes, setNewEpMinutes] = useState(desiredMinutes);
  const [creatingEp, setCreatingEp] = useState(false);

  const [synopsis, setSynopsis] = useState('');
  const [urduScript, setUrduScript] = useState('');
  const [voiceNotes, setVoiceNotes] = useState('');
  const [scenes, setScenes] = useState<SceneShot[]>([]);
  const [reviewStatus, setReviewStatus] = useState<'draft' | 'reviewed' | 'approved'>('draft');
  const [disclosureLabel, setDisclosureLabel] = useState('');
  const [directionNotes, setDirectionNotes] = useState('');
  const [savingEp, setSavingEp] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedSceneIdx, setCopiedSceneIdx] = useState<number | null>(null);
  const [characterReferencePreviews, setCharacterReferencePreviews] = useState<Record<string, string>>({});
  const [characterReferenceErrors, setCharacterReferenceErrors] = useState<Record<string, string>>({});
  const characterReferenceObjectUrls = useRef<Set<string>>(new Set());

  useEffect(() => () => {
    characterReferenceObjectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    characterReferenceObjectUrls.current.clear();
  }, []);

  // Asset IDs are scoped to a project. Never reuse image URLs or load errors
  // after switching projects, even if two projects happen to reuse an ID.
  useEffect(() => {
    characterReferenceObjectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    characterReferenceObjectUrls.current.clear();
    setCharacterReferencePreviews({});
    setCharacterReferenceErrors({});
  }, [project.id]);

  useEffect(() => {
    setPrefEpCount(project.preferredEpisodeCount || 3);
    setDesiredMinutes(project.desiredEpisodeMinutes || 5);
    setSupportedClipSec(project.supportedClipSeconds || 5);
  }, [project.id, project.preferredEpisodeCount, project.desiredEpisodeMinutes, project.supportedClipSeconds]);

  useEffect(() => {
    if (activeEpisode) {
      setSynopsis(activeEpisode.synopsis);
      setUrduScript(activeEpisode.urduScript);
      setVoiceNotes(activeEpisode.voiceDirectionNotes);
      setScenes(activeEpisode.scenes || []);
      setReviewStatus(activeEpisode.reviewStatus);
      setDisclosureLabel(
        activeEpisode.syntheticDisclosureLabel ||
          'Free Mode — Human-edited & free-tier text planning only'
      );
    }
  }, [activeEpisode]);

  // Load the exact registered character reference images used by the scene roster.
  useEffect(() => {
    let cancelled = false;
    const loadSceneReferences = async () => {
      const usedCodes = new Set(scenes.flatMap((scene) => scene.characterCodes || []).map((code) => code.trim().toUpperCase()));
      const requestedAssetIds = new Set<string>();
      const boundReferences = new Map<string, string | undefined>();
      for (const scene of scenes) {
        for (const binding of scene.characterReferenceBindings || []) {
          if (binding.referenceAssetId) boundReferences.set(binding.referenceAssetId, binding.referenceAssetHash);
          for (const assetId of binding.additionalRefAssetIds || []) {
            boundReferences.set(assetId, binding.additionalRefAssetHashes?.[assetId]);
          }
        }
      }
      for (const character of characters) {
        if (!usedCodes.has(character.permanentCharacterCode.trim().toUpperCase())) continue;
        const profileReferences = [
          ...(character.referenceAssetId ? [{ assetId: character.referenceAssetId, hash: character.referenceAssetHash }] : []),
          ...(character.additionalRefAssetIds || []).map((assetId) => ({
            assetId,
            hash: character.additionalRefAssetHashes?.[assetId],
          })),
        ];
        for (const reference of profileReferences) {
          const { assetId, hash } = reference;
          // A persisted scene binding wins over mutable roster fields for this episode snapshot.
          if (boundReferences.has(assetId) || characterReferencePreviews[assetId] || characterReferenceErrors[assetId] || requestedAssetIds.has(assetId)) continue;
          requestedAssetIds.add(assetId);
          if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
            if (!cancelled) {
              setCharacterReferenceErrors((previous) => ({
                ...previous,
                [assetId]: 'Reference image is not shown because its SHA-256 integrity hash is missing or invalid.',
              }));
            }
            continue;
          }
          try {
            const url = await fetchAssetBlobUrl(project.id, assetId, hash);
            if (!cancelled) {
              characterReferenceObjectUrls.current.add(url);
              setCharacterReferencePreviews((previous) => ({ ...previous, [assetId]: url }));
              setCharacterReferenceErrors((previous) => {
                const next = { ...previous };
                delete next[assetId];
                return next;
              });
            } else {
              URL.revokeObjectURL(url);
            }
          } catch (error) {
            if (!cancelled) {
              setCharacterReferenceErrors((previous) => ({
                ...previous,
                [assetId]: error instanceof Error ? error.message : 'Reference image could not be verified or loaded.',
              }));
            }
          }
        }
      }
      // Scene bindings are the persisted snapshot; load their exact assets even if a roster profile is temporarily unavailable.
      for (const [assetId, expectedHash] of boundReferences) {
        if (characterReferencePreviews[assetId] || characterReferenceErrors[assetId] || requestedAssetIds.has(assetId)) continue;
        requestedAssetIds.add(assetId);
        if (!expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
          if (!cancelled) {
            setCharacterReferenceErrors((previous) => ({
              ...previous,
              [assetId]: 'Saved scene reference is not shown because its SHA-256 integrity hash is missing or invalid.',
            }));
          }
          continue;
        }
        try {
          const url = await fetchAssetBlobUrl(project.id, assetId, expectedHash);
          if (!cancelled) {
            characterReferenceObjectUrls.current.add(url);
            setCharacterReferencePreviews((previous) => ({ ...previous, [assetId]: url }));
            setCharacterReferenceErrors((previous) => {
              const next = { ...previous };
              delete next[assetId];
              return next;
            });
          } else {
            URL.revokeObjectURL(url);
          }
        } catch (error) {
          if (!cancelled) {
            setCharacterReferenceErrors((previous) => ({
              ...previous,
              [assetId]: error instanceof Error ? error.message : 'Bound reference image could not be verified or loaded.',
            }));
          }
        }
      }
    };
    void loadSceneReferences();
    return () => {
      cancelled = true;
    };
  }, [characters, scenes, project.id, characterReferencePreviews, characterReferenceErrors]);

  const handleCreateEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEpTitle.trim()) return;
    setCreatingEp(true);
    try {
      const created = await createEpisode(
        project.id,
        {
          episodeNumber: episodes.length + 1,
          title: newEpTitle.trim(),
          synopsis: newEpSynopsis.trim(),
          targetDurationMinutes: newEpMinutes,
        },
        episodes.length + 1
      );
      setNewEpTitle('');
      setNewEpSynopsis('');
      setShowNewEp(false);
      await onRefresh();
      onSelectEpisode(created.id);
    } finally {
      setCreatingEp(false);
    }
  };

  const handleSaveEpisode = async () => {
    if (!activeEpisode) return;
    setSavingEp(true);
    setStatusMessage('');
    try {
      await updateEpisode(project.id, activeEpisode.id, {
        synopsis,
        urduScript,
        voiceDirectionNotes: voiceNotes,
        scenes,
        reviewStatus,
        syntheticDisclosureLabel: disclosureLabel,
        status:
          reviewStatus === 'approved'
            ? 'ready_for_export'
            : urduScript || scenes.length > 0
              ? 'scripted'
              : 'planning',
      });
      await onRefresh();
      setStatusMessage('Episode saved to Firestore (0 paid API calls used).');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingEp(false);
    }
  };

  const formatClipFileName = (epNum: number, scNum: number, clipNum = 1) =>
    `Episode_${String(epNum).padStart(2, '0')}_Scene_${String(scNum).padStart(2, '0')}_Clip_${String(clipNum).padStart(3, '0')}.mp4`;

  const handleAddManualScene = () => {
    if (!activeEpisode) return;
    const nextNum = scenes.length + 1;
    const defaultChar = characters[0];
    const dur = Math.max(supportedClipSec, 15);
    setScenes((prev) => [
      ...prev,
      {
        episodeId: activeEpisode.id,
        episodeOrder: activeEpisode.episodeNumber,
        sceneNumber: nextNum,
        sceneOrder: nextNum,
        clipOrder: 1,
        dramaOrder: (activeEpisode.episodeNumber - 1) * 100 + nextNum,
        heading: `INT. SCENE ${nextNum} - DAY`,
        location: project.locations?.[0]?.name || 'Courtyard',
        timeOfDay: 'Day',
        charactersPresent: defaultChar ? [defaultChar.name] : [],
        characterCodes: defaultChar ? [defaultChar.permanentCharacterCode] : [],
        speakerId: defaultChar?.permanentCharacterCode || '',
        cameraFraming: 'Medium Two-Shot',
        cameraMovement: 'Slow push-in',
        lighting: 'Soft natural afternoon key light',
        visualPrompt: 'Medium shot in natural afternoon light preserving character costume.',
        videoPrompt: 'Realistic drama shot with calm subtle expression, natural ambient courtyard light.',
        cameraDirection: 'Eye-level 35mm lens, slow push-in',
        urduDialogue: '',
        voiceDirection: defaultChar ? `${defaultChar.voiceProfileName}: Calm, deliberate` : 'Natural',
        emotion: 'calm',
        backgroundMusicEnabled: false,
        durationSeconds: dur,
        clipCount: Math.ceil(dur / supportedClipSec),
        mediaFileName: formatClipFileName(activeEpisode.episodeNumber, nextNum, 1),
        continuityNotes: defaultChar?.wardrobeContinuity || 'Preserve wardrobe continuity',
        clipStatus: 'pending',
      },
    ]);
  };

  const handleUpdateScene = (idx: number, patch: Partial<SceneShot>) => {
    setScenes((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const merged = { ...s, ...patch };
        if (patch.durationSeconds !== undefined) {
          const d = Math.max(2, Number(patch.durationSeconds) || supportedClipSec);
          merged.durationSeconds = d;
          merged.clipCount = Math.ceil(d / supportedClipSec);
        }
        return merged;
      })
    );
  };

  const handleAttachManualMedia = async (
    idx: number,
    file: File,
    mediaKind: 'manual_video' | 'manual_audio'
  ) => {
    if (!activeEpisode) return;
    const sc = scenes[idx];
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read media file.'));
      reader.readAsDataURL(file);
    });
    const assetId = `${mediaKind === 'manual_audio' ? 'aud' : 'clip'}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const targetName =
      mediaKind === 'manual_video' && !file.name.startsWith('Episode_')
        ? formatClipFileName(activeEpisode.episodeNumber, sc.sceneNumber, 1)
        : file.name;

    const uploaded = await uploadManualAsset({
      projectId: project.id,
      assetId,
      fileName: targetName,
      mimeType: file.type || (mediaKind === 'manual_audio' ? 'audio/wav' : 'video/mp4'),
      base64Data,
      rightsAuthorized: true,
    });
    await registerProjectAsset(project.id, {
      id: uploaded.assetId,
      kind: mediaKind,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      byteSize: uploaded.byteSize,
      sha256: uploaded.sha256,
      episodeId: activeEpisode.id,
      dramaOrder: sc.dramaOrder || (activeEpisode.episodeNumber - 1) * 100 + sc.sceneNumber,
      episodeOrder: activeEpisode.episodeNumber,
      sceneOrder: sc.sceneNumber,
      clipOrder: 1,
      durationSeconds: sc.durationSeconds,
      sourceType: 'manual_upload',
      rightsAuthorized: true,
      archived: false,
    });
    if (mediaKind === 'manual_video') {
      handleUpdateScene(idx, {
        manualMediaAssetId: uploaded.assetId,
        manualMediaName: uploaded.fileName,
        mediaFileName: uploaded.fileName,
        clipStatus: 'completed',
      });
    } else {
      handleUpdateScene(idx, {
        manualAudioAssetId: uploaded.assetId,
        manualAudioName: uploaded.fileName,
      });
    }
    setStatusMessage(`Attached ${uploaded.fileName} to Scene ${sc.sceneNumber}. Click Save Episode to store in Firestore.`);
  };

  const copyPrompt = async (idx: number, scene: SceneShot) => {
    const text = `Clip: ${scene.mediaFileName || formatClipFileName(activeEpisode?.episodeNumber || 1, scene.sceneNumber, 1)}\nHeading: ${scene.heading}\nCharacters: ${scene.characterCodes.join(', ')}\nCamera: ${scene.cameraFraming || scene.cameraDirection} (${scene.cameraMovement || 'Static'})\nVisual Prompt: ${scene.visualPrompt}\nVideo Prompt: ${scene.videoPrompt || scene.visualPrompt}\nUrdu Dialogue:\n${scene.urduDialogue}\nVoice Direction: ${scene.voiceDirection}`;
    await navigator.clipboard.writeText(text);
    setCopiedSceneIdx(idx);
    setTimeout(() => setCopiedSceneIdx(null), 1500);
  };

  // Resolve scenes only through permanent character codes, never display names.
  const characterByCode = new Map(
    characters.map((character) => [character.permanentCharacterCode.trim().toUpperCase(), character])
  );
  const sceneWarnings = scenes.map((sc) => {
    const warnings = new Set(sc.continuityWarnings || []);
    for (const rawCode of sc.characterCodes || []) {
      const code = rawCode.trim().toUpperCase();
      const binding = sc.characterReferenceBindings?.find(
        (item) => item.permanentCharacterCode.trim().toUpperCase() === code
      );
      const character = characterByCode.get(code);
      if (!binding && !character) {
        warnings.add(`Unregistered character code: ${rawCode}`);
        continue;
      }
      // Prefer the persisted scene snapshot. Only fall back to the live roster
      // for older/manual scenes that do not yet have an identity binding.
      const identityLocked = binding ? binding.identityLocked : character?.continuityLocked;
      const referenceAssetId = binding ? binding.referenceAssetId : character?.referenceAssetId;
      const referenceAssetHash = binding ? binding.referenceAssetHash : character?.referenceAssetHash;
      const additionalIds = binding ? binding.additionalRefAssetIds : character?.additionalRefAssetIds || [];
      const additionalHashes = binding ? binding.additionalRefAssetHashes : character?.additionalRefAssetHashes || {};
      const displayName = binding?.characterName || character?.name || rawCode;
      if (!identityLocked) warnings.add(`Character "${displayName}" (${rawCode}) is not continuity-locked.`);
      if (!referenceAssetId) warnings.add(`Character "${displayName}" has no primary reference photo.`);
      else if (!referenceAssetHash) warnings.add(`Character "${displayName}" primary reference photo has no saved SHA-256 integrity check.`);
      for (const assetId of additionalIds || []) {
        if (!additionalHashes?.[assetId]) warnings.add(`Additional reference photo "${assetId}" for "${displayName}" has no saved SHA-256 integrity check.`);
      }
    }
    return warnings.size > 0 ? [...warnings].join(' ') : null;
  });

  // Episode Selector Strip shared across episode tabs
  const EpisodeSelectorStrip = (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-2 overflow-x-auto">
        {episodes.map((ep) => (
          <button
            key={ep.id}
            type="button"
            onClick={() => onSelectEpisode(ep.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeEpisode?.id === ep.id
                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Ep {ep.episodeNumber}: {ep.title}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setShowNewEp((v) => !v)}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        {lang === 'ur' ? 'نئی قسط' : 'New Episode'}
      </button>
    </div>
  );

  // Section 9: Episodes & Division Planner
  if (activeSection === 'episodes') {
    const targetSecPerEp = desiredMinutes * 60;
    const estClipsPerEp = Math.ceil(targetSecPerEp / Math.max(2, supportedClipSec));
    const estTotalClips = estClipsPerEp * prefEpCount;

    return (
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ur' ? '9۔ اقساط کی تقسیم اور دورانیے کا کیلکولیٹر' : '9. Episode Division & Duration Calculator'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'ur' ? 'فارمولا: کلپس کی تعداد = کل دورانیہ سیکنڈ ÷ فی کلپ دورانیہ، اوپر کی صحیح عددی حد تک' : 'Formula: Number of clips = ceil(total duration seconds / supported clip duration seconds)'}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await updateDramaProject(project.id, {
                  preferredEpisodeCount: prefEpCount,
                  desiredEpisodeMinutes: desiredMinutes,
                  supportedClipSeconds: supportedClipSec,
                });
                await onRefresh();
                setStatusMessage(lang === 'ur' ? 'اقساط کی تقسیم اور کلپ کیلکولیشن کی ترتیبات محفوظ ہو گئیں۔' : 'Saved episode division & clip calculation defaults.');
              }}
              className="px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              {lang === 'ur' ? 'منصوبہ بندی کی ترتیبات محفوظ کریں' : 'Save Planning Defaults'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ur' ? 'اقساط کی تعداد' : 'Number of Episodes'}
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={prefEpCount}
                onChange={(e) => setPrefEpCount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ur' ? 'ہر قسط کا مطلوبہ دورانیہ (منٹ)' : 'Desired Episode Length (Minutes)'}
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={desiredMinutes}
                onChange={(e) => setDesiredMinutes(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ur' ? 'کلپ کا دورانیہ (سیکنڈ)' : 'Supported Clip Duration (Seconds)'}
              </label>
              <select
                value={supportedClipSec}
                onChange={(e) => setSupportedClipSec(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              >
                <option value={5}>5 {lang === 'ur' ? 'سیکنڈ فی کلپ' : 'seconds / clip'}</option>
                <option value={8}>8 {lang === 'ur' ? 'سیکنڈ فی کلپ' : 'seconds / clip'}</option>
                <option value={10}>10 {lang === 'ur' ? 'سیکنڈ فی کلپ' : 'seconds / clip'}</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ur' ? 'مفت درجے کا ٹیکسٹ ماڈل' : 'Free-Tier Text Model'}
              </label>
              <select
                value={planModel}
                onChange={(e) => setPlanModel(e.target.value as FreeTierModel)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                
                <option value="local-llm">local-llm</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-2.5">
              <Calculator className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0 mt-0.5" />
              <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong>{lang === 'ur' ? 'حساب شدہ منصوبہ:' : 'Calculated Plan:'}</strong> {desiredMinutes} min/ep ={' '}
                <span className="font-mono tabular-nums font-semibold">{targetSecPerEp}s</span> ·{' '}
                <span className="font-mono tabular-nums font-semibold">
                  ceil({targetSecPerEp} / {supportedClipSec}) = {estClipsPerEp} clips/episode
                </span>{' '}
                · Total across {prefEpCount} episode(s):{' '}
                <span className="font-mono tabular-nums font-semibold">{estTotalClips} clips</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onRequestAiJob('episode_plan', planModel, directionNotes, undefined, {
                  preferredEpisodeCount: prefEpCount,
                  desiredEpisodeMinutes: desiredMinutes,
                  supportedClipSeconds: supportedClipSec,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'ur' ? 'کہانی کو اقساط میں تقسیم کریں (مفت سہولت)' : 'Divide Story into Episodes (Free Tier)'}
            </button>
          </div>

          {statusMessage && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{statusMessage}</p>
          )}
        </section>

        {EpisodeSelectorStrip}

        {showNewEp && (
          <form onSubmit={handleCreateEpisode} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ur' ? `قسط نمبر ${episodes.length + 1} دستی طور پر بنائیں` : `Create Episode #${episodes.length + 1} Manually`}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                required
                value={newEpTitle}
                onChange={(e) => setNewEpTitle(e.target.value)}
                placeholder={lang === 'ur' ? 'قسط کا عنوان (مثلاً خاموش گواہ)' : 'Episode Title (e.g. Khamosh Gawah)'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={newEpSynopsis}
                onChange={(e) => setNewEpSynopsis(e.target.value)}
                placeholder={lang === 'ur' ? 'قسط کا خلاصہ...' : 'Episode summary...'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="number"
                min={1}
                max={120}
                value={newEpMinutes}
                onChange={(e) => setNewEpMinutes(Number(e.target.value) || 5)}
                placeholder={lang === 'ur' ? 'منٹ' : 'Minutes'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewEp(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {lang === 'ur' ? 'منسوخ کریں' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creatingEp}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
              >
                {creatingEp ? (lang === 'ur' ? 'بنائی جا رہی ہے...' : 'Creating...') : (lang === 'ur' ? 'قسط بنائیں' : 'Create Episode')}
              </button>
            </div>
          </form>
        )}

        {activeEpisode && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ur' ? `قسط ${activeEpisode.episodeNumber}: ${activeEpisode.title}` : `Episode ${activeEpisode.episodeNumber}: ${activeEpisode.title}`}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ur' ? 'دورانیہ:' : 'Target:'} {activeEpisode.targetDurationMinutes || desiredMinutes} {lang === 'ur' ? 'منٹ' : 'min'} · {scenes.length} {lang === 'ur' ? 'مناظر' : 'scenes'} · {lang === 'ur' ? 'ماخذ:' : 'Source:'} {activeEpisode.aiModelUsed}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveEpisode()}
                disabled={savingEp}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
              >
                {savingEp ? (lang === 'ur' ? 'محفوظ ہو رہی ہے...' : 'Saving...') : (lang === 'ur' ? 'قسط محفوظ کریں' : 'Save Episode')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ur' ? 'قسط کا خلاصہ' : 'Episode Synopsis'}
                </label>
                <textarea
                  rows={4}
                  dir="auto"
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ur' ? 'ہدایت کار کے نوٹس / AI ہدایات' : 'Director Notes / AI Instructions'}
                </label>
                <textarea
                  rows={4}
                  value={directionNotes}
                  onChange={(e) => setDirectionNotes(e.target.value)}
                  placeholder={lang === 'ur' ? 'مفت سہولت میں کہانی کو اقساط میں تقسیم کرنے کے لیے اختیاری ہدایات...' : 'Optional instructions for free-tier story-to-episode breakdown...'}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </section>
        )}
      </div>
    );
  }

  // Section 11: Video Production
  if (activeSection === 'video-prod') {
    return (
      <div className="space-y-6">
        {EpisodeSelectorStrip}

        <PaidFeatureNotice
          lang={lang}
          featureName={lang === 'ur' ? 'خودکار AI ویڈیو سازی' : 'Automated AI Video Generation'}
          unavailableMessage={lang === 'ur' ? 'ویڈیو سازی فی الحال دستیاب نہیں کیونکہ کوئی فعال ویڈیو فراہم کنندہ منسلک نہیں۔' : 'Video generation is currently unavailable because no working video provider is connected.'}
          freeAlternative={lang === 'ur' ? 'ہر شاٹ کا ویڈیو پرامپٹ نقل کر کے مفت یا بیرونی ٹولز میں استعمال کریں، یا ہر منظر کی تیار شدہ MP4 کلپ مقررہ نام کے ساتھ اپ لوڈ کریں۔' : "Copy each shot's Video Prompt below for free/external tools, or upload manually rendered MP4 clips per scene with exact Episode_XX_Scene_XX_Clip_XXX.mp4 naming."}
        />

        {!activeEpisode ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
            {lang === 'ur' ? 'ویڈیو کلپس کے انتظام کے لیے پہلے کوئی قسط بنائیں یا منتخب کریں۔' : 'Create or select an episode first to manage video clip production.'}
          </div>
        ) : (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Film className="w-5 h-5" />
                  {lang === 'ur' ? `11۔ ویڈیو کلپ پرامپٹس اور دستی MP4 تیاری — قسط ${activeEpisode.episodeNumber}` : `11. Video Clip Prompts & Manual MP4 Assembly — Ep ${activeEpisode.episodeNumber}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ur' ? 'صاف MP4 ڈاؤن لوڈ کے لیے فائلوں کے ناموں کی ترتیب برقرار ہے؛ یہاں فرضی رینڈرنگ نہیں ہوتی۔' : 'Sequential naming convention preserved for clean MP4 downloads (zero fake rendering)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveEpisode()}
                disabled={savingEp}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
              >
                {savingEp ? (lang === 'ur' ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (lang === 'ur' ? 'کلپ کی تفصیلات محفوظ کریں' : 'Save Clip Assignments')}
              </button>
            </div>

            {statusMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{statusMessage}</p>
            )}

            {scenes.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                {lang === 'ur' ? 'اس قسط میں ابھی کوئی منظر موجود نہیں۔ پہلے منظر اور شاٹ پلانر میں مناظر شامل کریں۔' : 'No scenes in this episode yet. Add scenes in Scene & Shot Planner first.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {scenes.map((sc, idx) => {
                  const fileLabel = sc.mediaFileName || formatClipFileName(activeEpisode.episodeNumber, sc.sceneNumber, 1);
                  const expectedClips = sc.clipCount || Math.ceil((sc.durationSeconds || 5) / supportedClipSec);
                  return (
                    <div key={idx} className="py-4 first:pt-2 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {fileLabel}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            ({sc.durationSeconds}s → {expectedClips} clip segment{expectedClips > 1 ? 's' : ''} @ {supportedClipSec}s)
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          <strong>{lang === 'ur' ? 'ویڈیو پرامپٹ:' : 'Video Prompt:'}</strong> {sc.videoPrompt || sc.visualPrompt}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {lang === 'ur' ? 'کردار:' : 'Characters:'} {sc.characterCodes.join(', ') || (lang === 'ur' ? 'کوئی نہیں' : 'None')} · {sc.cameraDirection}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyPrompt(idx, sc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedSceneIdx === idx ? (lang === 'ur' ? 'نقل ہو گیا' : 'Copied') : (lang === 'ur' ? 'پرامپٹ نقل کریں' : 'Copy Prompt')}
                        </button>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{sc.manualMediaName ? (lang === 'ur' ? 'MP4 تبدیل کریں' : 'Replace MP4') : (lang === 'ur' ? 'MP4 کلپ اپ لوڈ کریں' : 'Upload MP4 Clip')}</span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleAttachManualMedia(idx, f, 'manual_video');
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // Section 12: Voice-over & Urdu Dialogue Production
  if (activeSection === 'voice-prod') {
    return (
      <div className="space-y-6">
        {EpisodeSelectorStrip}

        <PaidFeatureNotice
          lang={lang}
          featureName={lang === 'ur' ? 'خودکار اردو ٹیکسٹ ٹو اسپیچ اور لپ سنک فراہم کنندہ' : 'Automated Urdu Text-to-Speech & Lip-Sync Provider'}
          freeAlternative={lang === 'ur' ? 'مفت درجے کے ٹیکسٹ AI سے منظم اردو مکالمے تیار کریں، نیچے اسکرپٹ میں ترمیم کریں، پس منظر کی موسیقی بند رکھیں اور ہر منظر کی انسانی ریکارڈنگ WAV/MP3 منسلک کریں۔' : 'Generate structured Urdu dialogue scripts via Free-Tier text AI, edit Urdu script directly below, keep Background Music OFF by default, and attach human-recorded WAV/MP3 takes per scene.'}
        />

        {!activeEpisode ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
            {lang === 'ur' ? 'اردو مکالمے اور آواز کی ہدایات تیار کرنے کے لیے پہلے قسط بنائیں یا منتخب کریں۔' : 'Create or select an episode first to prepare Urdu dialogue & voice cues.'}
          </div>
        ) : (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Mic className="w-5 h-5" />
                  {lang === 'ur' ? `12۔ اردو وائس اوور اور مکالمے کا اسکرپٹ — قسط ${activeEpisode.episodeNumber}` : `12. Urdu Voice-Over & Dialogue Script — Ep ${activeEpisode.episodeNumber}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <VolumeX className="w-3.5 h-3.5" />
                  {lang === 'ur' ? 'تمام مناظر میں پس منظر کی موسیقی پہلے سے بند ہے · مکالمے اسپیکر آئی ڈیز کے ساتھ منسلک ہیں۔' : 'Background music is OFF by default in all scene plans · Dialogue lines mapped to Speaker IDs'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onRequestAiJob('urdu_dialogue', 'gemini-4-hydrogen', directionNotes, activeEpisode)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {lang === 'ur' ? 'اردو اسکرپٹ تیار کریں (مفت سہولت)' : 'Generate Urdu Script (Free Tier)'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveEpisode()}
                  disabled={savingEp}
                  className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                >
                  {savingEp ? (lang === 'ur' ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (lang === 'ur' ? 'اردو اسکرپٹ محفوظ کریں' : 'Save Urdu Script')}
                </button>
              </div>
            </div>

            {statusMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{statusMessage}</p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {lang === 'ur' ? 'اردو مکالموں کا اسکرپٹ (دائیں سے بائیں، نستعلیق کے لیے موزوں)' : 'Urdu Dialogue Script (RTL Nastaliq-Ready Unicode)'}
                </label>
                <textarea
                  rows={10}
                  dir="auto"
                  value={urduScript}
                  onChange={(e) => setUrduScript(e.target.value)}
                  placeholder="یہاں اردو مکالمے لکھیں..."
                  className="font-urdu w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 leading-loose"
                />
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'ur' ? 'اداکاریِ آواز، جذبات، وقفے اور تلفظ کے نوٹس' : 'Voice Acting, Emotion, Pause & Pronunciation Notes'}
                  </label>
                  <textarea
                    rows={5}
                    value={voiceNotes}
                    onChange={(e) => setVoiceNotes(e.target.value)}
                    placeholder={lang === 'ur' ? 'اسپیکر آئی ڈیز، جذباتی وقفے، تلفظ کی ہدایات اور ماحول کی صوتی تفصیلات...' : 'Speaker IDs, emotional pauses, pronunciation cues, ambient SFX notes...'}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {lang === 'ur' ? 'جائزے کی حالت' : 'Review Status'}
                    </label>
                    <select
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value as 'draft' | 'reviewed' | 'approved')}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="draft">{lang === 'ur' ? 'مسودہ' : 'Draft'}</option>
                      <option value="reviewed">{lang === 'ur' ? 'جائزہ مکمل' : 'Reviewed'}</option>
                      <option value="approved">{lang === 'ur' ? 'منظور شدہ' : 'Approved'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {lang === 'ur' ? 'مصنوعی میڈیا کا انکشاف' : 'Disclosure Label'}
                    </label>
                    <input
                      type="text"
                      value={disclosureLabel}
                      onChange={(e) => setDisclosureLabel(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            {scenes.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ur' ? 'ہر منظر کے مکالمے اور دستی WAV/MP3 آڈیو منسلک کریں' : 'Per-Scene Dialogue & Manual WAV/MP3 Voice Attachments'}
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {scenes.map((sc, idx) => (
                    <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {lang === 'ur' ? `منظر ${sc.sceneNumber} · اسپیکر: ${sc.speakerId || sc.characterCodes[0] || 'مقرر نہیں'} · موسیقی: ${sc.backgroundMusicEnabled ? 'چالو' : 'بند (طے شدہ)'}` : `Scene ${sc.sceneNumber} · Speaker: ${sc.speakerId || sc.characterCodes[0] || 'Unassigned'} · Music: ${sc.backgroundMusicEnabled ? 'ON' : 'OFF (Default)'}`}
                        </div>
                        <div className="font-urdu text-slate-700 dark:text-slate-300" dir="auto">
                          {sc.urduDialogue || (lang === 'ur' ? 'اس منظر کے لیے ابھی کوئی مکالمہ درج نہیں۔' : 'No dialogue recorded for this scene yet.')}
                        </div>
                        {sc.manualAudioName && (
                          <div className="font-mono text-emerald-700 dark:text-emerald-400">
                            {lang === 'ur' ? 'آڈیو منسلک ہے:' : 'Audio attached:'} {sc.manualAudioName}
                          </div>
                        )}
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{sc.manualAudioName ? (lang === 'ur' ? 'WAV/MP3 تبدیل کریں' : 'Replace WAV/MP3') : (lang === 'ur' ? 'آواز کی فائل اپ لوڈ کریں' : 'Upload Voice Audio')}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleAttachManualMedia(idx, f, 'manual_audio');
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // Default: Section 10 Scene & Shot Planner
  const totalEpSeconds = scenes.reduce((sum, s) => sum + (s.durationSeconds || 0), 0);
  const totalEpClips = scenes.reduce(
    (sum, s) => sum + (s.clipCount || Math.ceil((s.durationSeconds || supportedClipSec) / supportedClipSec)),
    0
  );

  return (
    <div className="space-y-6">
      {EpisodeSelectorStrip}

      {!activeEpisode ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {lang === 'ur' ? 'ابھی کوئی قسط نہیں بنی۔ پہلے اقساط والے ٹیب میں پہلی قسط بنائیں۔' : 'No episodes created yet. Create Episode 1 in Episodes tab first.'}
          </p>
        </div>
      ) : (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ur' ? `10۔ منظر اور شاٹ کے تسلسل کا منصوبہ — قسط ${activeEpisode.episodeNumber}: ${activeEpisode.title}` : `10. Scene & Shot Continuity Planner — Ep ${activeEpisode.episodeNumber}: ${activeEpisode.title}`}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                <span>{scenes.length} {lang === 'ur' ? 'مناظر' : 'scenes'}</span>
                <span>·</span>
                <span>{totalEpSeconds}s ({(totalEpSeconds / 60).toFixed(1)} min)</span>
                <span>·</span>
                <span>{totalEpClips} {lang === 'ur' ? 'منصوبہ بند کلپس' : 'planned clips'} (@ {supportedClipSec}s/clip)</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onRequestAiJob('scene_breakdown', 'gemini-4-hydrogen', directionNotes, activeEpisode, {
                    supportedClipSeconds: supportedClipSec,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {lang === 'ur' ? 'مناظر کی تقسیم (مفت سہولت)' : 'Scene Breakdown (Free Tier)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestAiJob('continuity_audit', 'gemini-4-hydrogen', directionNotes, activeEpisode)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {lang === 'ur' ? 'تسلسل کی جانچ' : 'Continuity Audit'}
              </button>
              <button
                type="button"
                onClick={handleAddManualScene}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'ur' ? 'منظر شامل کریں' : 'Add Scene'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEpisode()}
                disabled={savingEp}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
              >
                {savingEp ? (lang === 'ur' ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (lang === 'ur' ? 'قسط کے مناظر محفوظ کریں' : 'Save Episode Scenes')}
              </button>
            </div>
          </div>

          {statusMessage && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{statusMessage}</p>
          )}

          {scenes.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {lang === 'ur' ? 'ابھی کوئی منظر موجود نہیں۔ مناظر خود شامل کریں یا مفت سہولت والے منظر تقسیم معاون کو چلائیں۔' : 'No scenes yet. Add scenes manually or run the Free-Tier Scene Breakdown assistant.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {scenes.map((scene, idx) => {
                const clips = scene.clipCount || Math.ceil((scene.durationSeconds || supportedClipSec) / supportedClipSec);
                const warn = sceneWarnings[idx];
                return (
                  <div key={idx} className="py-5 first:pt-2 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          SC-{String(scene.sceneNumber).padStart(2, '0')}
                        </span>
                        <input
                          type="text"
                          value={scene.heading}
                          onChange={(e) => handleUpdateScene(idx, { heading: e.target.value })}
                          className="flex-1 min-w-[200px] text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-slate-900 focus:outline-none py-0.5"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <label className="inline-flex items-center gap-1 text-slate-500">
                          <span>{lang === 'ur' ? 'سیکنڈ:' : 'Sec:'}</span>
                          <input
                            type="number"
                            min={2}
                            max={600}
                            value={scene.durationSeconds}
                            onChange={(e) =>
                              handleUpdateScene(idx, { durationSeconds: Number(e.target.value) || supportedClipSec })
                            }
                            className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                          />
                        </label>
                        <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          → {clips} clip{clips > 1 ? 's' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyPrompt(idx, scene)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          {copiedSceneIdx === idx ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy Prompt
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {warn && (
                      <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'ur' ? 'تسلسل کی تنبیہ:' : 'Continuity Warning:'} {warn}</span>
                      </div>
                    )}

                    {(scene.characterCodes || []).length > 0 && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {lang === 'ur' ? 'کردار کی شناخت کے حوالہ جات' : 'Character identity references'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {scene.characterCodes.map((code) => {
                            const character = characterByCode.get(code.trim().toUpperCase());
                            const binding = scene.characterReferenceBindings?.find(
                              (item) => item.permanentCharacterCode.trim().toUpperCase() === code.trim().toUpperCase()
                            );
                            const referenceAssetId = binding ? binding.referenceAssetId : character?.referenceAssetId;
                            const additionalReferenceIds = binding ? binding.additionalRefAssetIds : character?.additionalRefAssetIds || [];
                            const referenceError = referenceAssetId ? characterReferenceErrors[referenceAssetId] : undefined;
                            const referencePreview = referenceAssetId ? characterReferencePreviews[referenceAssetId] : undefined;
                            return (
                              <div key={code} className="min-w-[180px] rounded-md bg-slate-50 dark:bg-slate-950/60 px-3 py-2 text-[11px]">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {binding?.characterName || character?.name || (lang === 'ur' ? 'نامعلوم کردار' : 'Unknown character')}
                                </div>
                                <div className="font-mono text-slate-500 dark:text-slate-400">
                                  {code} · {(binding ? binding.identityLocked : character?.continuityLocked) ? (lang === 'ur' ? 'شناخت مقفل' : 'Identity locked') : (lang === 'ur' ? 'مقفل نہیں' : 'Not locked')}
                                </div>
                                {referenceAssetId && referencePreview && (
                                  <img
                                    src={referencePreview}
                                    alt={`Approved reference for ${binding?.characterName || code}`}
                                    className="mt-2 h-24 w-24 rounded-md border border-slate-200 dark:border-slate-700 object-cover"
                                  />
                                )}
                                {referenceAssetId && referenceError && (
                                  <div className="mt-1 text-amber-700 dark:text-amber-400">
                                    {lang === 'ur' ? 'تصویر کی تصدیق ناکام ہوئی:' : 'Image verification failed:'} {referenceError}
                                  </div>
                                )}
                                {additionalReferenceIds.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {additionalReferenceIds.map((assetId, angleIndex) => (
                                      <div key={assetId} className="flex flex-col gap-1">
                                        {characterReferencePreviews[assetId] ? (
                                          <img
                                            src={characterReferencePreviews[assetId]}
                                            alt={`Approved angle ${angleIndex + 1} for ${binding?.characterName || code}`}
                                            className="h-16 w-16 rounded-md border border-slate-200 dark:border-slate-700 object-cover"
                                          />
                                        ) : (
                                          <div className="h-16 w-16 rounded-md border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-[9px] text-slate-500">
                                            {characterReferenceErrors[assetId] ? (lang === 'ur' ? 'تصدیق ناکام' : 'Check failed') : (lang === 'ur' ? 'لوڈ ہو رہا ہے' : 'Loading')}
                                          </div>
                                        )}
                                        <span className="text-[9px] text-slate-500">{lang === 'ur' ? `زاویہ ${angleIndex + 1}` : `Angle ${angleIndex + 1}`}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {referenceAssetId ? (
                                  <div className="mt-1 text-emerald-700 dark:text-emerald-400">
                                    {lang === 'ur' ? 'حوالہ:' : 'Reference:'} {referenceAssetId}
                                  </div>
                                ) : (
                                  <div className="mt-1 text-amber-700 dark:text-amber-400">
                                    {lang === 'ur' ? 'حوالہ جاتی تصویر موجود نہیں — کریکٹر بائبل میں شامل کریں۔' : 'Reference photo missing — add one in Character Bible'}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {(scene.continuityWarnings || []).map((warning, warningIndex) => (
                          <div key={warningIndex} className="text-[11px] text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3 h-3 inline mr-1" />{warning}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          {lang === 'ur' ? 'منظر کی تصویری ہدایت' : 'Visual Prompt'} · {scene.cameraDirection}
                        </label>
                        <textarea
                          rows={2}
                          value={scene.visualPrompt}
                          onChange={(e) => handleUpdateScene(idx, { visualPrompt: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          {lang === 'ur' ? 'اردو مکالمہ اور جذبات' : 'Urdu Dialogue & Emotion'} ({scene.voiceDirection})
                        </label>
                        <textarea
                          rows={2}
                          dir="auto"
                          value={scene.urduDialogue}
                          onChange={(e) => handleUpdateScene(idx, { urduDialogue: e.target.value })}
                          className="font-urdu w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        File: <span className="font-mono">{scene.mediaFileName || formatClipFileName(activeEpisode.episodeNumber, scene.sceneNumber, 1)}</span> · Characters: {scene.characterCodes.join(', ') || 'None'} · Music: {scene.backgroundMusicEnabled ? 'ON' : 'OFF'}
                      </span>
                      <span>Continuity: {scene.continuityNotes}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
