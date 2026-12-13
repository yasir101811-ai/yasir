import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  MapPin,
  Mic,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import type {
  CharacterProfile,
  DramaProject,
  FreeTierModel,
  JobType,
  StoryLocation,
  VoiceDeliveryStyle,
  VoiceAgeCategory,
} from '../types/studio';
import { fetchAssetBlobUrl, uploadManualAsset } from '../lib/api';
import {
  createCharacterProfile,
  deleteUnlockedCharacter,
  registerProjectAsset,
  updateCharacterProfile,
  updateDramaProject,
} from '../lib/firestoreService';
import { PaidFeatureNotice } from './PaidFeatureNotice';
import { CHARACTER_VOICE_DIRECTIONS, buildCharacterVoiceStyle, getCharacterProviderVoice } from '../lib/characterVoiceDirections';
import { buildAgeVoiceInstruction, getLocalUrduVoiceSettings, inferVoiceAgeCategory } from '../lib/localUrduVoiceVariants';
import { VoiceAudioSampleTester } from './VoiceAudioSampleTester';
type VoiceAgeChoice = 'auto' | VoiceAgeCategory;

interface Props {
  activeSection: 'story-bible' | 'characters' | 'identity-studio' | 'voice-studio';
  lang: 'en' | 'ur';
  project: DramaProject;
  characters: CharacterProfile[];
  onRefresh: () => Promise<void>;
  onRequestAiJob: (jobType: JobType, model: FreeTierModel, userNotes?: string) => void;
}

const VOICE_STYLES: VoiceDeliveryStyle[] = [
  'calm',
  'emotional',
  'angry',
  'sad',
  'happy',
  'dramatic',
  'young',
  'mature',
  'elderly',
];

export const CharacterBibleTab: React.FC<Props> = ({
  activeSection,
  lang,
  project,
  characters,
  onRefresh,
  onRequestAiJob,
}) => {
  const isUrdu = lang === 'ur';
  const [storyBible, setStoryBible] = useState(project.storyBible);
  const [logline, setLogline] = useState(project.logline);
  const [locations, setLocations] = useState<StoryLocation[]>(project.locations || []);
  const [disclosureRequired, setDisclosureRequired] = useState(project.syntheticDisclosureRequired);
  const [savingBible, setSavingBible] = useState(false);
  const [bibleMessage, setBibleMessage] = useState('');
  const [outlineNotes, setOutlineNotes] = useState('');

  // Location editor state
  const [locName, setLocName] = useState('');
  const [locInExt, setLocInExt] = useState<'INT' | 'EXT' | 'INT/EXT'>('INT');
  const [locEnv, setLocEnv] = useState('');
  const [locTime, setLocTime] = useState('Day');

  // Selected character for Identity / Voice Studio
  const [selectedCharId, setSelectedCharId] = useState<string>(characters[0]?.id || '');

  // New Character Form
  const [showAddChar, setShowAddChar] = useState(false);
  const [charName, setCharName] = useState('');
  const [charRole, setCharRole] = useState('Lead Protagonist');
  const [charCode, setCharCode] = useState('');
  const [charAge, setCharAge] = useState('28-34');
  const [charFace, setCharFace] = useState('');
  const [charHair, setCharHair] = useState('');
  const [charHairColor, setCharHairColor] = useState('');
  const [charBuild, setCharBuild] = useState('');
  const [charTraits, setCharTraits] = useState('');
  const [charWardrobe, setCharWardrobe] = useState('');
  const [charRelations, setCharRelations] = useState('');
  const [voiceProfileName, setVoiceProfileName] = useState('');
  const [voiceAgeCategory, setVoiceAgeCategory] = useState<VoiceAgeChoice>('auto');
  const [voiceDirectionId, setVoiceDirectionId] = useState('warm-lead');
  const [voiceTone, setVoiceTone] = useState('Warm, measured dramatic Urdu cadence');
  const [voiceDeliveryStyle, setVoiceDeliveryStyle] = useState<VoiceDeliveryStyle>('calm');
  const [voiceProviderRef, setVoiceProviderRef] = useState(getCharacterProviderVoice('warm-lead'));
  const [voiceConsentVerified, setVoiceConsentVerified] = useState(false);
  const [rightsAuthorized, setRightsAuthorized] = useState(false);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [creatingChar, setCreatingChar] = useState(false);
  const [charError, setCharError] = useState('');
  const [charNotice, setCharNotice] = useState('');

  // Asset previews mapped by assetId
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const previewObjectUrls = useRef<Set<string>>(new Set());

  useEffect(() => () => {
    previewObjectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewObjectUrls.current.clear();
  }, []);

  useEffect(() => {
    setStoryBible(project.storyBible);
    setLogline(project.logline);
    setLocations(project.locations || []);
    setDisclosureRequired(project.syntheticDisclosureRequired);
  }, [project.id, project.storyBible, project.logline, project.locations, project.syntheticDisclosureRequired]);

  useEffect(() => {
    if (characters.length > 0 && !characters.some((c) => c.id === selectedCharId)) {
      setSelectedCharId(characters[0].id);
    }
  }, [characters, selectedCharId]);

  useEffect(() => {
    const activeAssetIds = new Set(
      characters.flatMap((character) => [
        character.referenceAssetId,
        ...(character.additionalRefAssetIds || []),
      ]).filter(Boolean) as string[]
    );
    const removedUrls: string[] = [];
    previewObjectUrls.current.forEach((url) => {
      const assetId = Object.keys(previews).find((key) => previews[key] === url);
      if (!assetId || !activeAssetIds.has(assetId)) {
        URL.revokeObjectURL(url);
        previewObjectUrls.current.delete(url);
        removedUrls.push(url);
      }
    });
    if (removedUrls.length) {
      setPreviews((previous) => Object.fromEntries(
        Object.entries(previous).filter(([, url]) => !removedUrls.includes(url))
      ));
    }
    setPreviewErrors((previous) => Object.fromEntries(
      Object.entries(previous).filter(([assetId]) => activeAssetIds.has(assetId))
    ));
  }, [characters, previews, project.id]);

  useEffect(() => {
    let cancelled = false;
    const loadPreviews = async () => {
      for (const c of characters) {
        const ids = [c.referenceAssetId, ...(c.additionalRefAssetIds || [])].filter(Boolean) as string[];
        for (const aid of ids) {
          if (!previews[aid]) {
            try {
              const expectedHash = aid === c.referenceAssetId
                ? c.referenceAssetHash
                : c.additionalRefAssetHashes?.[aid];
              const url = await fetchAssetBlobUrl(project.id, aid, expectedHash);
              if (!cancelled) {
                previewObjectUrls.current.add(url);
                setPreviews((prev) => ({ ...prev, [aid]: url }));
                setPreviewErrors((prev) => {
                  const next = { ...prev };
                  delete next[aid];
                  return next;
                });
              } else {
                URL.revokeObjectURL(url);
              }
            } catch (error) {
              if (!cancelled) {
                setPreviewErrors((prev) => ({
                  ...prev,
                  [aid]: error instanceof Error ? error.message : 'Reference image could not be verified or loaded.',
                }));
              }
            }
          }
        }
      }
    };
    void loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [characters, project.id, previews]);

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

  const handleSaveBibleAndLocations = async () => {
    setSavingBible(true);
    setBibleMessage('');
    try {
      await updateDramaProject(project.id, {
        logline,
        storyBible,
        locations,
        syntheticDisclosureRequired: disclosureRequired,
      });
      await onRefresh();
      setBibleMessage('Story Bible, locations, and disclosure settings saved to Firestore.');
    } catch (err) {
      setBibleMessage(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingBible(false);
    }
  };

  const handleAddLocation = () => {
    if (!locName.trim()) return;
    const nextLoc: StoryLocation = {
      locationId: `LOC-${String(locations.length + 1).padStart(3, '0')}`,
      name: locName.trim(),
      interiorExterior: locInExt,
      environment: locEnv.trim() || 'Realist domestic interior',
      timeOfDay: locTime.trim() || 'Day',
      associatedCharacters: [],
      continuityRequirements: 'Keep lighting and props consistent across scenes.',
    };
    setLocations((prev) => [...prev, nextLoc]);
    setLocName('');
    setLocEnv('');
  };

  const handleCreateCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    setCharError('');
    setCharNotice('');
    if (!charName.trim() || !voiceProfileName.trim()) {
      setCharError('Character name and voice profile name are required.');
      return;
    }
    if (!rightsAuthorized) {
      setCharError('Confirm authorized rights before saving character identity.');
      return;
    }
    if (refFile) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(refFile.type)) {
        setCharError('Use a PNG, JPEG, or WebP character reference image.');
        return;
      }
      if (refFile.size <= 0 || refFile.size > 10 * 1024 * 1024) {
        setCharError('Character reference images must be between 1 byte and 10 MB.');
        return;
      }
    }

    setCreatingChar(true);
    try {
      let referenceAssetId = '';
      let referenceAssetHash = '';
      let referenceImageName = '';

      if (refFile) {
        const assetId = `ref_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
        const base64Data = await fileToBase64(refFile);
        const uploaded = await uploadManualAsset({
          projectId: project.id,
          assetId,
          fileName: refFile.name,
          mimeType: refFile.type,
          base64Data,
          rightsAuthorized: true,
        });
        if (!uploaded.sha256 || !/^[a-f0-9]{64}$/i.test(uploaded.sha256)) {
          throw new Error('The uploaded image did not return a valid SHA-256 checksum. It was not assigned to the character.');
        }
        await registerProjectAsset(project.id, {
          id: uploaded.assetId,
          kind: 'character_ref',
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          byteSize: uploaded.byteSize,
          sha256: uploaded.sha256,
          sourceType: 'manual_upload',
          rightsAuthorized: true,
          archived: false,
        });
        referenceAssetId = uploaded.assetId;
        referenceAssetHash = uploaded.sha256;
        referenceImageName = uploaded.fileName;
      }

      const nextIndex = characters.length + 1;
      const defaultCode = `CHAR-${String(nextIndex).padStart(3, '0')}`;

      const created = await createCharacterProfile(
        project.id,
        {
          permanentCharacterCode: (charCode.trim() || defaultCode).toUpperCase(),
          name: charName.trim(),
          role: charRole.trim(),
          ageRange: charAge.trim(),
          appearanceNotes: `${charFace} ${charHair} ${charTraits}`.trim(),
          facialFeatures: charFace.trim(),
          hairstyle: charHair.trim(),
          hairColour: charHairColor.trim(),
          bodyBuild: charBuild.trim(),
          identifyingTraits: charTraits.trim(),
          wardrobeContinuity: charWardrobe.trim(),
          relationships: charRelations.trim(),
          voiceProfileName: voiceProfileName.trim(),
          voiceAgeCategory: voiceAgeCategory === 'auto' ? inferVoiceAgeCategory(charAge) : voiceAgeCategory,
          voiceTone: [buildCharacterVoiceStyle(voiceDirectionId), buildAgeVoiceInstruction(voiceAgeCategory === 'auto' ? inferVoiceAgeCategory(charAge) : voiceAgeCategory), voiceTone.trim()].filter(Boolean).join(' ').slice(0, 1_000),
          voiceDeliveryStyle,
          voiceProviderRef: voiceProviderRef.trim() || 'human-actor-direct',
          voiceConsentVerified,
          referenceAssetId,
          referenceAssetHash,
          referenceImageName,
          additionalRefAssetIds: [],
          continuityLocked: true,
          rightsAuthorized: true,
        },
        characters.length + 1
      );

      setSelectedCharId(created.id);
      setCharName('');
      setCharCode('');
      setCharFace('');
      setCharHair('');
      setCharHairColor('');
      setCharBuild('');
      setCharTraits('');
      setCharWardrobe('');
      setCharRelations('');
      setVoiceProfileName('');
      setVoiceAgeCategory('adult');
      setRefFile(null);
      setRightsAuthorized(false);
      setShowAddChar(false);
      await onRefresh();
      setCharNotice(`Saved and locked permanent character ${created.permanentCharacterCode}.`);
    } catch (err) {
      setCharError(err instanceof Error ? err.message : 'Could not save character.');
    } finally {
      setCreatingChar(false);
    }
  };

  const handleToggleLock = async (c: CharacterProfile) => {
    setCharError('');
    await updateCharacterProfile(project.id, c.id, {
      continuityLocked: !c.continuityLocked,
    });
    await onRefresh();
  };

  const handleUploadCharacterImage = async (
    c: CharacterProfile,
    file: File,
    asAdditionalAngle: boolean
  ) => {
    setCharError('');
    setCharNotice('');
    const allowedImageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowedImageTypes.has(file.type)) {
      setCharError('Use a PNG, JPEG, or WebP character reference image.');
      return;
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setCharError('Character reference images must be between 1 byte and 10 MB.');
      return;
    }
    if (!asAdditionalAngle && c.continuityLocked) {
      setCharError(`Unlock ${c.permanentCharacterCode} before replacing its primary locked reference image.`);
      return;
    }
    if (asAdditionalAngle && (c.additionalRefAssetIds || []).length >= 6) {
      setCharError(`The six additional reference-angle limit for ${c.name} has been reached.`);
      return;
    }

    setCreatingChar(true);
    try {
      const assetId = `ref_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      const base64Data = await fileToBase64(file);
      const uploaded = await uploadManualAsset({
        projectId: project.id,
        assetId,
        fileName: file.name,
        mimeType: file.type,
        base64Data,
        rightsAuthorized: true,
      });
      if (!uploaded.sha256 || !/^[a-f0-9]{64}$/i.test(uploaded.sha256)) {
        throw new Error('The uploaded image did not return a valid SHA-256 checksum. It was not assigned to the character.');
      }
      await registerProjectAsset(project.id, {
        id: uploaded.assetId,
        kind: 'character_ref',
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        byteSize: uploaded.byteSize,
        sha256: uploaded.sha256,
        characterId: c.id,
        sourceType: 'manual_upload',
        rightsAuthorized: true,
        archived: false,
      });
      if (asAdditionalAngle) {
        const nextExtra = [...(c.additionalRefAssetIds || []), uploaded.assetId].slice(0, 6);
        await updateCharacterProfile(project.id, c.id, {
          additionalRefAssetIds: nextExtra,
          additionalRefAssetHashes: {
            ...(c.additionalRefAssetHashes || {}),
            [uploaded.assetId]: uploaded.sha256,
          },
        });
        setCharNotice(`Added angle reference (${uploaded.fileName}) to ${c.name}.`);
      } else {
        await updateCharacterProfile(project.id, c.id, {
          referenceAssetId: uploaded.assetId,
          referenceAssetHash: uploaded.sha256,
          referenceImageName: uploaded.fileName,
        });
        setCharNotice(`Updated primary reference (${uploaded.fileName}) for ${c.name}.`);
      }
      await onRefresh();
    } catch (error) {
      setCharError(error instanceof Error ? error.message : 'Could not upload or assign this character reference image.');
    } finally {
      setCreatingChar(false);
    }
  };

  const activeChar = characters.find((c) => c.id === selectedCharId) ?? characters[0] ?? null;

  // Continuity warnings check across characters
  const incompleteCharacters = characters.filter(
    (c) =>
      !c.continuityLocked ||
      !c.voiceProfileName ||
      (c.facialFeatures || '').includes('UNKNOWN') ||
      (c.wardrobeContinuity || '').includes('UNKNOWN')
  );

  if (activeSection === 'story-bible') {
    return (
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isUrdu ? '5۔ کہانی کی بائبل، دنیا کے اصول اور مقامات' : '5. Story Bible, World Rules & Locations'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isUrdu ? 'Firestore میں محفوظ · مقامات اور کہانی کے تسلسل میں تبدیلی، بغیر AI خرچ کے' : 'Saved directly to Firestore · Edit locations and world continuity manually anytime with $0 AI cost'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onRequestAiJob('story_outline', 'gemini-4-hydrogen', outlineNotes)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {isUrdu ? 'کہانی کا خاکہ بڑھائیں (مفت سہولت)' : 'Expand Outline (Free Tier)'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveBibleAndLocations()}
                disabled={savingBible}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300 disabled:opacity-50"
              >
                {savingBible ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (isUrdu ? 'کہانی کی بائبل اور مقامات محفوظ کریں' : 'Save Story Bible & Locations')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isUrdu ? 'کہانی کا خلاصہ' : 'Logline'}
                </label>
                <input
                  type="text"
                  value={logline}
                  onChange={(e) => setLogline(e.target.value)}
                  maxLength={600}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isUrdu ? 'سیریز کی کہانی اور لہجے کی رہنما ہدایات' : 'Series Story Bible & Tone Guidelines'}
                </label>
                <textarea
                  rows={8}
                  dir="auto"
                  value={storyBible}
                  onChange={(e) => setStoryBible(e.target.value)}
                  maxLength={50000}
                  placeholder={isUrdu ? 'بار بار آنے والے مقامات، خاندانی تعلقات، ثقافتی پہلو، بصری انداز اور تسلسل کے اصول درج کریں...' : 'Document recurring settings, family dynamics, cultural nuances, visual palette, and continuity rules...'}
                  className="font-urdu w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {isUrdu ? 'مفت AI خاکہ معاون کے لیے ہدایات' : 'Direction Notes for Free AI Outline Assistant'}
                </label>
                <textarea
                  rows={4}
                  value={outlineNotes}
                  onChange={(e) => setOutlineNotes(e.target.value)}
                  placeholder={isUrdu ? 'اختیاری: مثلاً لاہور کی حویلی کی وراثت کا تنازع اور دوسرے ایکٹ کا سنسنی خیز اختتام نمایاں کریں۔' : 'Optional: e.g., Focus on Lahore haveli inheritance conflict and Act 2 cliffhanger.'}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={disclosureRequired}
                  onChange={(e) => setDisclosureRequired(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {isUrdu ? 'ایکسپورٹ کی گئی اقساط اور کیو شیٹس پر مصنوعی میڈیا کا انکشاف لازمی کریں۔' : 'Require synthetic-media disclosure notice on exported episode packages and cue sheets.'}
                </span>
              </label>

              {bibleMessage && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{bibleMessage}</p>
              )}
            </div>
          </div>

          {/* Locations Registry */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <MapPin className="w-4 h-4" />
                {isUrdu ? `کہانی کے بار بار آنے والے مقامات (${locations.length})` : `Recurring Story Locations (${locations.length})`}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={locInExt}
                  onChange={(e) => setLocInExt(e.target.value as 'INT' | 'EXT' | 'INT/EXT')}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="INT">{isUrdu ? 'اندرونی مقام (INT)' : 'INT'}</option>
                  <option value="EXT">{isUrdu ? 'بیرونی مقام (EXT)' : 'EXT'}</option>
                  <option value="INT/EXT">{isUrdu ? 'اندرونی / بیرونی (INT/EXT)' : 'INT/EXT'}</option>
                </select>
                <input
                  type="text"
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder={isUrdu ? 'مقام کا نام (مثلاً حویلی کا صحن)' : 'Location name (e.g. Haveli Courtyard)'}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={locEnv}
                  onChange={(e) => setLocEnv(e.target.value)}
                  placeholder={isUrdu ? 'ماحول کی تفصیل...' : 'Environment details...'}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={locTime}
                  onChange={(e) => setLocTime(e.target.value)}
                  placeholder={isUrdu ? 'دن/رات' : 'Day/Night'}
                  className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddLocation}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  {isUrdu ? 'مقام شامل کریں' : 'Add Location'}
                </button>
              </div>
            </div>

            {locations.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {locations.map((loc, idx) => (
                  <div
                    key={loc.locationId + idx}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono text-slate-500 mr-1.5">[{loc.locationId}]</span>
                        {loc.interiorExterior}. {loc.name} — {loc.timeOfDay}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{loc.environment}</div>
                      <div className="text-[11px] text-slate-500">{loc.continuityRequirements}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLocations((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (activeSection === 'identity-studio') {
    return (
      <div className="space-y-6">
        <PaidFeatureNotice
          lang={lang}
          featureName={isUrdu ? 'AI کردار پورٹریٹ اور متعدد زاویوں کی حوالہ شیٹ' : 'AI Character Portrait & Multi-Angle Reference Sheet Generation'}
          freeAlternative={isUrdu ? 'مجاز بنیادی چہرے اور مکمل جسم کی تصاویر اپ لوڈ کریں، اور SHA-256 چیکسم لاک کے ساتھ زیادہ سے زیادہ 6 اضافی زاویوں کے حوالے شامل کریں۔' : 'Upload authorized primary face/full-body images and up to 6 additional angle references directly below with SHA-256 checksum locking.'}
        />

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserCheck className="w-5 h-5" />
                {isUrdu ? '7۔ کردار کی شناخت اور تسلسل لاک اسٹوڈیو' : '7. Character Identity & Continuity Lock Studio'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isUrdu ? 'چہرے، بالوں، جسمانی ساخت، نمایاں نشانات، لباس کے تسلسل اور حوالہ جاتی تصاویر کا جائزہ لے کر انہیں لاک کریں۔' : 'Inspect and lock facial features, hair, body build, identifying marks, costume continuity, and reference images'}
              </p>
            </div>
            {characters.length > 0 && (
              <select
                value={activeChar?.id || ''}
                onChange={(e) => setSelectedCharId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.permanentCharacterCode}] {c.name} {c.continuityLocked ? (isUrdu ? '(لاک)' : '(Locked)') : (isUrdu ? '(اَن لاک)' : '(Unlocked)')}
                  </option>
                ))}
              </select>
            )}
          </div>

          {charError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {charError}
            </div>
          )}
          {charNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
              {charNotice}
            </div>
          )}

          {!activeChar ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              {isUrdu ? 'ظاہری شناخت کے حوالہ جات سنبھالنے کے لیے پہلے کریکٹر لائبریری میں کردار رجسٹر کریں۔' : 'Register a character in Character Library first to manage visual identity references.'}
            </p>
          ) : (
            <IdentityDetailEditor
              lang={lang}
              character={activeChar}
              previews={previews}
              previewErrors={previewErrors}
              onToggleLock={() => void handleToggleLock(activeChar)}
              onUploadImage={(file, extra) => void handleUploadCharacterImage(activeChar, file, extra)}
              onSaveFields={async (patch) => {
                await updateCharacterProfile(project.id, activeChar.id, patch);
                await onRefresh();
                setCharNotice(`Updated identity specs for ${activeChar.name}.`);
              }}
            />
          )}
        </section>
      </div>
    );
  }

  if (activeSection === 'voice-studio') {
    return (
      <div className="space-y-6">
        <PaidFeatureNotice
          lang={lang}
          featureName={isUrdu ? 'AI آواز کی نقل اور خودکار آواز سازی' : 'AI Voice Cloning & Automatic Voice Synthesis'}
          freeAlternative={isUrdu ? 'اردو اداکاروں یا مقامی TTS کے لیے مستقل وائس آئی ڈیز، لہجہ، آواز کی بلندی اور ادائیگی کے انداز مقرر کریں۔' : 'Assign persistent Voice IDs, tone/pitch/accent cues, and delivery styles for Urdu actors or local TTS.'}
        />

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Mic className="w-5 h-5" />
              {isUrdu ? '8۔ مستقل آواز کی شناخت کا اسٹوڈیو' : '8. Persistent Voice Identity Studio'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isUrdu ? 'لاک کیے گئے کرداروں کی مستقل وائس پروفائل شناخت اور حوالہ خاموشی سے تبدیل نہیں کیے جا سکتے۔' : 'Locked characters protect their permanent Voice Profile ID and reference from accidental silent replacement'}
            </p>
          </div>

          {charNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
              {charNotice}
            </div>
          )}

          {characters.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {isUrdu ? 'ابھی کوئی کردار رجسٹر نہیں۔ مستقل آواز کی پروفائل دینے کے لیے کریکٹر لائبریری میں کردار شامل کریں۔' : 'No characters registered yet. Add characters in Character Library to assign persistent voice profiles.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {characters.map((c) => (
                <VoiceRowEditor
                  lang={lang}
                  key={c.id}
                  character={c}
                  onSave={async (patch) => {
                    await updateCharacterProfile(project.id, c.id, patch);
                    await onRefresh();
                    setCharNotice(`Saved voice profile for ${c.name}.`);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Default: Section 6 Character Library
  return (
    <div className="space-y-6">
      {incompleteCharacters.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>{isUrdu ? 'تسلسل کا جائزہ ضروری:' : 'Continuity Review Needed:'}</strong> {incompleteCharacters.length} {isUrdu ? 'کرداروں کی شناخت اَن لاک ہے یا کچھ خصوصیات نامکمل ہیں۔ اقساط بنانے سے پہلے مستقل شناختی کوڈز کا جائزہ لے کر لاک کریں۔' : <>character(s) have unlocked identities or traits marked <span className="font-mono">[UNKNOWN - NEEDS REVIEW]</span>. Review and lock their permanent IDs before episode production.</>}
          </div>
        </div>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? '6۔ مستقل کریکٹر لائبریری' : '6. Permanent Character Library'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isUrdu ? 'مستقل کردار کوڈ، ظاہری خصوصیات، لباس کا تسلسل، تعلقات اور لاک شدہ شناختی ریکارڈ' : 'Permanent character codes, detailed visual traits, costume continuity, relationships, and locked identity records'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddChar((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddChar ? (isUrdu ? 'فارم بند کریں' : 'Close Form') : (isUrdu ? 'کردار رجسٹر کریں' : 'Register Character')}
          </button>
        </div>

        {charError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {charError}
          </div>
        )}
        {charNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
            {charNotice}
          </div>
        )}

        {showAddChar && (
          <form onSubmit={handleCreateCharacter} className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{isUrdu ? 'کردار کی مستقل آواز کا خاکہ' : 'Persistent Character Voice Direction'}</label>
                <select value={voiceDirectionId} onChange={(e) => { const id = e.target.value; setVoiceDirectionId(id); const preset = CHARACTER_VOICE_DIRECTIONS.find((item) => item.id === id); if (preset) { setVoiceDeliveryStyle(preset.delivery); setVoiceProviderRef(getCharacterProviderVoice(id)); } }} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100">
                  {CHARACTER_VOICE_DIRECTIONS.map((direction) => <option key={direction.id} value={direction.id}>{direction.label}</option>)}
                </select>
                <p className="mt-1 text-[10px] text-slate-500">{isUrdu ? 'یہ خاکہ کردار کے ساتھ محفوظ ہوگا؛ اصل آواز کا فرق آڈیو ٹیسٹ کے بعد ہی ثابت ہوگا۔' : 'Saved with the character; actual acoustic distinction still requires audio testing.'}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'مستقل کوڈ' : 'Permanent Code'}
                </label>
                <input
                  type="text"
                  value={charCode}
                  onChange={(e) => setCharCode(e.target.value)}
                  placeholder={`CHAR-${String(characters.length + 1).padStart(3, '0')}`}
                  className="w-full font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'کردار کا نام *' : 'Character Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={charName}
                  onChange={(e) => setCharName(e.target.value)}
                  placeholder={isUrdu ? 'مثلاً زویا طارق' : 'e.g. Zoya Tariq'}
                  className="w-full text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'کہانی میں کردار کا منصب *' : 'Dramatic Role *'}
                </label>
                <input
                  type="text"
                  required
                  value={charRole}
                  onChange={(e) => setCharRole(e.target.value)}
                  className="w-full text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'عمر کی حد' : 'Age Range'}
                </label>
                <input
                  type="text"
                  value={charAge}
                  onChange={(e) => setCharAge(e.target.value)}
                  className="w-full text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <input
                type="text"
                value={charFace}
                onChange={(e) => setCharFace(e.target.value)}
                placeholder={isUrdu ? 'چہرے کی خصوصیات (آنکھیں، جبڑے کی ساخت...)' : 'Facial features (eyes, jawline...)'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={charHair}
                onChange={(e) => setCharHair(e.target.value)}
                placeholder={isUrdu ? 'بالوں کا انداز / دوپٹہ / پگڑی' : 'Hairstyle / Dupatta / Turban'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={charHairColor}
                onChange={(e) => setCharHairColor(e.target.value)}
                placeholder={isUrdu ? 'بالوں کا رنگ' : 'Hair colour'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={charBuild}
                onChange={(e) => setCharBuild(e.target.value)}
                placeholder={isUrdu ? 'قد اور جسمانی ساخت' : 'Height & build'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <textarea
                rows={2}
                value={charTraits}
                onChange={(e) => setCharTraits(e.target.value)}
                placeholder={isUrdu ? 'نمایاں نشانیاں (عینک، زخم کا نشان، گھڑی...)' : 'Identifying traits (glasses, scar, watch...)'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={2}
                value={charWardrobe}
                onChange={(e) => setCharWardrobe(e.target.value)}
                placeholder={isUrdu ? 'خاص لباس / ملبوسات کا تسلسل...' : 'Signature costume / wardrobe continuity...'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={2}
                value={charRelations}
                onChange={(e) => setCharRelations(e.target.value)}
                placeholder={isUrdu ? 'دوسرے کرداروں کے ساتھ اہم تعلقات...' : 'Key relationships with other characters...'}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'آواز کی شناختی پروفائل *' : 'Voice Identity Profile *'}
                </label>
                <input
                  type="text"
                  required
                  value={voiceProfileName}
                  onChange={(e) => setVoiceProfileName(e.target.value)}
                  placeholder={isUrdu ? 'مثلاً Zoya-Alto-Urdu-01' : 'e.g. Zoya-Alto-Urdu-01'}
                  className="w-full text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'آواز کی عمر کا پروفائل' : 'Voice Age Profile'}
                </label>
                <select
                  value={voiceAgeCategory}
                  onChange={(e) => setVoiceAgeCategory(e.target.value as VoiceAgeChoice)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">{isUrdu ? `خودکار — کردار کی عمر (${inferVoiceAgeCategory(charAge)})` : `Auto — infer from character age (${inferVoiceAgeCategory(charAge)})`}</option>
                  <option value="child">{isUrdu ? 'بچے کی آواز — باریک اور اونچی پچ' : 'Child — lighter, higher pitch'}</option>
                  <option value="teen">{isUrdu ? 'نوعمر — نسبتاً اونچی پچ' : 'Teen — slightly higher pitch'}</option>
                  <option value="adult">{isUrdu ? 'بالغ — درمیانی پچ' : 'Adult — mid-range pitch'}</option>
                  <option value="elder">{isUrdu ? 'بزرگ / اولڈ — بھاری اور نیچی پچ' : 'Elder — lower, weightier pitch'}</option>
                </select>
                <p className="mt-1 text-[10px] text-slate-500">{isUrdu ? 'یہ عمر کے مطابق بنیادی پچ اور رفتار محفوظ کرے گا۔' : 'Stores an age-appropriate base pitch and pace.'}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'ادائیگی کا انداز' : 'Delivery Style'}
                </label>
                <select
                  value={voiceDeliveryStyle}
                  onChange={(e) => setVoiceDeliveryStyle(e.target.value as VoiceDeliveryStyle)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {VOICE_STYLES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'آواز کا لہجہ اور بولی' : 'Voice Tone & Dialect'}
                </label>
                <input
                  type="text"
                  value={voiceTone}
                  maxLength={1_000}
                  onChange={(e) => setVoiceTone(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'وائس اداکار / فراہم کنندہ کا حوالہ' : 'Voice Actor / Provider Ref'}
                </label>
                <input
                  type="text"
                  value={voiceProviderRef}
                  readOnly
                  aria-readonly="true"
                  className="w-full font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-slate-700 dark:text-slate-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {isUrdu ? 'مجاز حوالہ تصویر (اختیاری PNG/JPEG/WebP)' : 'Authorized Reference Image (Optional PNG/JPEG/WebP)'}
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-white dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-200"
                />
              </div>
              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rightsAuthorized}
                    onChange={(e) => setRightsAuthorized(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    {isUrdu ? 'میں تصدیق کرتا/کرتی ہوں کہ کردار کی تصاویر اور مشابہت کے استعمال کے حقوق میرے پاس ہیں یا یہ لائسنس یافتہ اثاثے ہیں۔' : 'I confirm character images and likeness are authorized original/licensed assets.'}
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceConsentVerified}
                    onChange={(e) => setVoiceConsentVerified(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>{isUrdu ? 'وائس اداکار / مصنوعی آواز کے استعمال کی اجازت درج ہے (بغیر اجازت آواز کی نقل نہیں کی جائے گی)۔' : 'Voice actor / synthetic voice permission documented (no unauthorized cloning).'}</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddChar(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {isUrdu ? 'منسوخ کریں' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creatingChar}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {creatingChar ? (isUrdu ? 'محفوظ اور لاک ہو رہا ہے...' : 'Saving & Locking...') : (isUrdu ? 'کردار کی شناخت محفوظ اور لاک کریں' : 'Save & Lock Character Identity')}
              </button>
            </div>
          </form>
        )}

        {characters.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isUrdu ? 'ابھی کوئی کردار رجسٹر نہیں۔ کردار خود شامل کریں یا فہرست بنانے کے لیے اپنی اصل کہانی کا تجزیہ کریں۔' : 'No characters registered yet. Add characters manually or analyze your original story to populate the roster.'}
            </p>
            <button
              type="button"
              onClick={() => setShowAddChar(true)}
              className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              {isUrdu ? 'پہلا کردار رجسٹر کریں' : 'Register First Character'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {characters.map((c) => {
              const previewUrl = c.referenceAssetId ? previews[c.referenceAssetId] : undefined;
              return (
                <div key={c.id} className="py-5 first:pt-2 last:pb-0 flex flex-col md:flex-row gap-5">
                  <div className="w-24 h-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 overflow-hidden flex items-center justify-center">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={`${c.name} reference portrait`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-2">
                        <div className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {c.permanentCharacterCode}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{isUrdu ? 'حوالہ تصویر موجود نہیں' : 'No Ref Image'}</div>
                      </div>
                    )}
                  </div>
                  {c.referenceAssetId && previewErrors[c.referenceAssetId] && (
                    <p role="alert" className="max-w-xs text-xs text-red-700 dark:text-red-300">
                      {isUrdu ? 'حوالہ تصویر کی سالمیت کا انتباہ:' : 'Reference integrity warning:'} {previewErrors[c.referenceAssetId]}
                    </p>
                  )}

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{c.name}</h3>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <span className="font-mono text-slate-800 dark:text-slate-200 font-medium">{c.permanentCharacterCode}</span>
                          <span>·</span>
                          <span>{c.role}</span>
                          {c.ageRange && (
                            <>
                              <span>·</span>
                              <span>{isUrdu ? 'عمر' : 'Age'} {c.ageRange}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{isUrdu ? 'آواز:' : 'Voice:'} {c.voiceProfileName} ({isUrdu ? ({ calm: 'پرسکون', emotional: 'جذباتی', angry: 'غصے والا', sad: 'اداس', happy: 'خوش', dramatic: 'ڈرامائی', young: 'نوجوان', mature: 'بالغ', elderly: 'عمر رسیدہ' }[c.voiceDeliveryStyle || 'calm'] || c.voiceDeliveryStyle || 'پرسکون') : (c.voiceDeliveryStyle || 'calm')})</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleLock(c)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            c.continuityLocked
                              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {c.continuityLocked ? (
                            <>
                              <Lock className="w-3.5 h-3.5" /> {isUrdu ? 'شناخت لاک ہے' : 'Identity Locked'}
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" /> {isUrdu ? 'اَن لاک' : 'Unlocked'}
                            </>
                          )}
                        </button>

                        {!c.continuityLocked && (
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{isUrdu ? 'حوالہ تبدیل کریں' : 'Replace Ref'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleUploadCharacterImage(c, f, false);
                              }}
                            />
                          </label>
                        )}

                        {!c.continuityLocked && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteUnlockedCharacter(
                                project.id,
                                c.id,
                                Math.max(0, characters.length - 1)
                              );
                              await onRefresh();
                            }}
                            aria-label={isUrdu ? `${c.name} کو حذف کریں` : `Delete ${c.name}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-700 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400 pt-1">
                      <div>
                        <span className="font-medium text-slate-800 dark:text-slate-200">{isUrdu ? 'چہرہ / بال / خصوصیات: ' : 'Face / Hair / Traits: '}</span>
                        {[c.facialFeatures, c.hairstyle, c.hairColour, c.bodyBuild, c.identifyingTraits, c.appearanceNotes]
                          .filter(Boolean)
                          .join(' · ') || (isUrdu ? 'درج نہیں' : 'Not recorded')}
                      </div>
                      <div>
                        <span className="font-medium text-slate-800 dark:text-slate-200">{isUrdu ? 'لباس اور تعلقات: ' : 'Costume & Relationships: '}</span>
                        {[c.wardrobeContinuity, c.relationships].filter(Boolean).join(' · ') || (isUrdu ? 'درج نہیں' : 'Not recorded')}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
                      <span>{isUrdu ? 'آواز کا حوالہ:' : 'Voice Ref:'} {c.voiceProviderRef || 'human-actor-direct'}</span>
                      {c.referenceAssetHash && (
                        <>
                          <span>·</span>
                          <span>Ref SHA-256: {c.referenceAssetHash.slice(0, 16)}…</span>
                        </>
                      )}
                      {c.rightsAuthorized && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                            <ShieldCheck className="w-3 h-3" /> {isUrdu ? 'استعمال کے حقوق کی اجازت موجود' : 'Rights Authorized'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

const IdentityDetailEditor: React.FC<{
  lang: 'en' | 'ur';
  character: CharacterProfile;
  previews: Record<string, string>;
  previewErrors: Record<string, string>;
  onToggleLock: () => void;
  onUploadImage: (file: File, extraAngle: boolean) => void;
  onSaveFields: (patch: Partial<CharacterProfile>) => Promise<void>;
}> = ({ lang, character, previews, previewErrors, onToggleLock, onUploadImage, onSaveFields }) => {
  const isUrdu = lang === 'ur';
  const [face, setFace] = useState(character.facialFeatures || '');
  const [hair, setHair] = useState(character.hairstyle || '');
  const [hairColor, setHairColor] = useState(character.hairColour || '');
  const [build, setBuild] = useState(character.bodyBuild || '');
  const [traits, setTraits] = useState(character.identifyingTraits || '');
  const [wardrobe, setWardrobe] = useState(character.wardrobeContinuity || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFace(character.facialFeatures || '');
    setHair(character.hairstyle || '');
    setHairColor(character.hairColour || '');
    setBuild(character.bodyBuild || '');
    setTraits(character.identifyingTraits || '');
    setWardrobe(character.wardrobeContinuity || '');
  }, [character]);

  const primaryUrl = character.referenceAssetId ? previews[character.referenceAssetId] : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row gap-5 items-start">
        <div className="space-y-2 shrink-0">
          <div className="w-36 h-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
            {primaryUrl ? (
              <img src={primaryUrl} alt={character.name} className="w-full h-full object-cover" />
            ) : (
              <span className="font-mono text-xs text-slate-500">{isUrdu ? 'بنیادی پورٹریٹ' : 'Primary Portrait'}</span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-center px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
              {isUrdu ? 'بنیادی حوالہ تصویر اپ لوڈ کریں' : 'Upload Primary Ref'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadImage(f, false);
                }}
              />
            </label>
            <label className="text-center px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
              {isUrdu ? '+ زاویے کی تصویر شامل کریں' : '+ Add Angle Ref'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadImage(f, true);
                }}
              />
            </label>
          </div>
          {(character.additionalRefAssetIds || []).length > 0 && (
            <div className="grid grid-cols-3 gap-2 max-w-36">
              {(character.additionalRefAssetIds || []).map((assetId, index) => (
                <div key={assetId} className="space-y-1">
                  <div className="aspect-square rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                    {previews[assetId] ? (
                      <img
                        src={previews[assetId]}
                        alt={`${character.name} reference angle ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        role={previewErrors[assetId] ? 'alert' : undefined}
                        title={previewErrors[assetId] || (isUrdu ? 'حوالہ تصویر لوڈ ہو رہی ہے' : 'Loading reference image')}
                        className={`h-full flex items-center justify-center p-1 text-center text-[9px] ${previewErrors[assetId] ? 'text-red-700 dark:text-red-300' : 'text-slate-500'}`}
                      >
                        {previewErrors[assetId] ? (isUrdu ? 'تصویر میں خرابی' : 'Image error') : (isUrdu ? 'لوڈ ہو رہی ہے' : 'Loading')}
                      </div>
                    )}
                  </div>
                  <div className="text-[9px] text-center text-slate-500">{isUrdu ? 'زاویہ' : 'Angle'} {index + 1}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                {character.name} <span className="font-mono text-xs text-slate-500">[{character.permanentCharacterCode}]</span>
              </div>
              {character.continuityLocked && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">{isUrdu ? 'شناختی خانے لاک ہیں۔ چہرہ، بال، جسمانی ساخت، خصوصیات، لباس یا آواز میں ترمیم سے پہلے کردار اَن لاک کریں۔ اضافی زاویوں کی تصاویر پھر بھی شامل کی جا سکتی ہیں۔' : 'Identity fields are locked. Unlock this character before editing face, hair, build, traits, wardrobe, or voice. Additional angle references can still be added.'}</div>
              )}
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isUrdu ? 'اضافی زاویوں کے حوالے:' : 'Additional angle references:'} {character.additionalRefAssetIds?.length || 0} / 6
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLock}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                character.continuityLocked
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
              }`}
            >
              {character.continuityLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {character.continuityLocked ? (isUrdu ? 'بنیادی شناخت لاک ہے' : 'Primary Identity Locked') : (isUrdu ? 'حوالہ اپ ڈیٹ کے لیے اَن لاک' : 'Unlocked for Ref Update')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'چہرے کی خصوصیات' : 'Facial Features'}</label>
              <input
                type="text"
                value={face}
                disabled={character.continuityLocked}
                onChange={(e) => setFace(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'بالوں کا انداز اور سر کا لباس' : 'Hairstyle & Headwear'}</label>
              <input
                type="text"
                value={hair}
                disabled={character.continuityLocked}
                onChange={(e) => setHair(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'بالوں کا رنگ' : 'Hair Colour'}</label>
              <input
                type="text"
                value={hairColor}
                disabled={character.continuityLocked}
                onChange={(e) => setHairColor(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'جسمانی ساخت اور قد' : 'Body Build & Height'}</label>
              <input
                type="text"
                value={build}
                disabled={character.continuityLocked}
                onChange={(e) => setBuild(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'نمایاں شناختی خصوصیات' : 'Identifying Traits'}</label>
              <input
                type="text"
                value={traits}
                disabled={character.continuityLocked}
                onChange={(e) => setTraits(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">{isUrdu ? 'لباس اور اشیا کا تسلسل' : 'Wardrobe & Props Continuity'}</label>
              <input
                type="text"
                value={wardrobe}
                disabled={character.continuityLocked}
                onChange={(e) => setWardrobe(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving || character.continuityLocked}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSaveFields({
                    facialFeatures: face,
                    hairstyle: hair,
                    hairColour: hairColor,
                    bodyBuild: build,
                    identifyingTraits: traits,
                    wardrobeContinuity: wardrobe,
                  });
                } finally {
                  setSaving(false);
                }
              }}
              className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
            >
              {saving ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (isUrdu ? 'ظاہری شناخت کی تفصیلات محفوظ کریں' : 'Save Visual Identity Specs')}
            </button>
          </div>
        </div>
      </div>

      {(character.additionalRefAssetIds || []).length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            {isUrdu ? 'اضافی زاویوں کی حوالہ شیٹ' : 'Additional Angle Reference Sheet'}
          </div>
          <div className="flex flex-wrap gap-3">
            {(character.additionalRefAssetIds || []).map((aid) => (
              <div
                key={aid}
                className="w-24 h-24 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                {previews[aid] ? (
                  <img src={previews[aid]} alt={isUrdu ? 'اضافی زاویے کی حوالہ تصویر' : 'Angle ref'} className="w-full h-full object-cover" />
                ) : (
                  <span className="font-mono text-[10px] text-slate-500">{aid}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const VoiceRowEditor: React.FC<{
  lang: 'en' | 'ur';
  character: CharacterProfile;
  onSave: (patch: Partial<CharacterProfile>) => Promise<void>;
}> = ({ lang, character, onSave }) => {
  const isUrdu = lang === 'ur';
  const matchedDirection = CHARACTER_VOICE_DIRECTIONS.find((item) => (character.voiceTone || '').includes(item.instruction));
  const [voiceName, setVoiceName] = useState(character.voiceProfileName);
  const [tone, setTone] = useState((character.voiceTone || '').replace(matchedDirection?.instruction || '', '').replace(/(?:Child voice profile|Teen voice profile|Adult voice profile|Elder voice profile):[^.]*\./g, '').trim());
  const [style, setStyle] = useState(String(character.voiceDeliveryStyle || 'calm'));
  const [directionId, setDirectionId] = useState(matchedDirection?.id || 'warm-lead');
  const [ageChoice, setAgeChoice] = useState<VoiceAgeChoice>(character.voiceAgeCategory && character.voiceAgeCategory !== inferVoiceAgeCategory(character.ageRange) ? character.voiceAgeCategory : 'auto');
  const resolvedAgeCategory = ageChoice === 'auto' ? inferVoiceAgeCategory(character.ageRange) : ageChoice;
  const audioVariant = getLocalUrduVoiceSettings(directionId, 'ur_male', resolvedAgeCategory);
  const [consent, setConsent] = useState(Boolean(character.voiceConsentVerified));
  const [saving, setSaving] = useState(false);

  return (
    <div className="py-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs">
      <div className="lg:col-span-3">
        <div className="font-semibold text-slate-900 dark:text-slate-100">{character.name}</div>
        <div className="font-mono text-[11px] text-slate-500">
          {character.permanentCharacterCode} · {character.continuityLocked ? (isUrdu ? 'آواز لاک ہے' : 'Voice Locked') : (isUrdu ? 'اَن لاک' : 'Unlocked')}
        </div>
      </div>
      <div className="lg:col-span-2">
        <input
          type="text"
          value={voiceName}
          disabled={character.continuityLocked}
          onChange={(e) => setVoiceName(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 disabled:opacity-60"
        />
      </div>
      <div className="lg:col-span-2">
        <select
          value={style}
          disabled={character.continuityLocked}
          onChange={(e) => setStyle(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
        >
          {VOICE_STYLES.map((st) => (
            <option key={st} value={st}>
              {isUrdu ? ({ calm: 'پرسکون', emotional: 'جذباتی', angry: 'غصے والا', sad: 'اداس', happy: 'خوش', dramatic: 'ڈرامائی', young: 'نوجوان', mature: 'بالغ', elderly: 'عمر رسیدہ' }[st] || st) : st}
            </option>
          ))}
        </select>
      </div>
      <div className="lg:col-span-2">
        <select
          value={ageChoice}
          disabled={character.continuityLocked}
          onChange={(e) => setAgeChoice(e.target.value as VoiceAgeChoice)}
          aria-label={isUrdu ? 'آواز کی عمر کا پروفائل' : 'Voice age profile'}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 disabled:opacity-60"
        >
          <option value="auto">{isUrdu ? `خودکار — عمر ${character.ageRange || 'نامعلوم'} (${resolvedAgeCategory})` : `Auto — age ${character.ageRange || 'unknown'} (${resolvedAgeCategory})`}</option>
          <option value="child">{isUrdu ? 'بچہ — اونچی پچ' : 'Child — higher pitch'}</option>
          <option value="teen">{isUrdu ? 'نوعمر' : 'Teen'}</option>
          <option value="adult">{isUrdu ? 'بالغ' : 'Adult'}</option>
          <option value="elder">{isUrdu ? 'اولڈ / بزرگ — نیچی پچ' : 'Elder — lower pitch'}</option>
        </select>
      </div>
      <div className="lg:col-span-3">
        <select value={directionId} disabled={character.continuityLocked} onChange={(e) => setDirectionId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 disabled:opacity-60">
          {CHARACTER_VOICE_DIRECTIONS.map((direction) => <option key={direction.id} value={direction.id}>{direction.label}</option>)}
        </select>
        <input
          type="text"
          value={tone}
          maxLength={1_000}
          disabled={character.continuityLocked}
          onChange={(e) => setTone(e.target.value)}
          placeholder={isUrdu ? 'لہجہ، آواز کی بلندی، بولنے کی رفتار...' : 'Accent, pitch, pace...'}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
        />
      </div>
      <div className="lg:col-span-2 flex items-center justify-end gap-2">
        <label className="inline-flex items-center gap-1 cursor-pointer" title={isUrdu ? 'رضامندی کی تصدیق ہو چکی ہے' : 'Consent verified'}>
          <input type="checkbox" checked={consent} disabled={character.continuityLocked} onChange={(e) => setConsent(e.target.checked)} />
          <span>{isUrdu ? 'رضامندی' : 'Consent'}</span>
        </label>
        <button
          type="button"
          disabled={saving || character.continuityLocked}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave({
                ...(character.continuityLocked ? {} : { voiceProfileName: voiceName, voiceProviderRef: getCharacterProviderVoice(directionId) }),
                voiceAgeCategory: resolvedAgeCategory,
                voiceTone: [buildCharacterVoiceStyle(directionId), buildAgeVoiceInstruction(resolvedAgeCategory), tone.trim()].filter(Boolean).join(' ').slice(0, 1_000),
                voiceDeliveryStyle: style,
                voiceConsentVerified: consent,
              });
            } finally {
              setSaving(false);
            }
          }}
          className="px-3 py-1.5 font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
        >
          {saving ? (isUrdu ? '...' : '...') : (isUrdu ? 'محفوظ کریں' : 'Save')}
        </button>
      </div>
      <div className="lg:col-span-12">
        <VoiceAudioSampleTester
          lang={lang}
          initialPitchSemitones={character.voicePitchSemitones ?? Math.round(audioVariant.pitchShift / 0.058)}
          initialSpeed={character.voicePlaybackRate ?? audioVariant.speed}
          settingsLocked={character.continuityLocked}
          onSaveSettings={async (pitchSemitones, playbackRate) => {
            await onSave({ voicePitchSemitones: pitchSemitones, voicePlaybackRate: playbackRate });
          }}
        />
      </div>
    </div>
  );
};
