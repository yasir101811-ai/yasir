export type FreeTierModel = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' | 'local-llm';

export type JobType =
  | 'full_story_analysis'
  | 'episode_plan'
  | 'story_outline'
  | 'scene_breakdown'
  | 'urdu_dialogue'
  | 'continuity_audit'
  | 'prompt_synthesis';

export type JobStatus =
  | 'pending'
  | 'queued'
  | 'processing'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type VoiceAgeCategory = 'child' | 'teen' | 'adult' | 'elder';

export type VoiceDeliveryStyle =
  | 'calm'
  | 'emotional'
  | 'angry'
  | 'sad'
  | 'happy'
  | 'dramatic'
  | 'young'
  | 'mature'
  | 'elderly';

export interface StoryLocation {
  locationId: string;
  name: string;
  interiorExterior: 'INT' | 'EXT' | 'INT/EXT';
  environment: string;
  timeOfDay: string;
  associatedCharacters: string[];
  continuityRequirements: string;
}

export interface StoryTimelineEvent {
  order: number;
  title: string;
  summary: string;
  locationName: string;
  charactersInvolved: string[];
  timeMarker: string;
}

export interface StoryAnalysis {
  mainPlot: string;
  subplots: string[];
  timeline: string;
  events: StoryTimelineEvent[];
  unresolvedStorylines: string[];
  analyzedAt?: string;
  analyzedByModel?: string;
  reviewedByUser?: boolean;
}

export interface SceneShot {
  episodeId?: string;
  episodeOrder?: number;
  sceneId?: string;
  sceneNumber: number;
  sceneOrder?: number;
  shotId?: string;
  clipOrder?: number;
  dramaOrder?: number;
  heading: string;
  sceneDescription?: string;
  locationId?: string;
  location: string;
  timeOfDay: string;
  charactersPresent: string[];
  characterCodes: string[];
  characterReferenceBindings?: Array<{
    permanentCharacterCode: string;
    characterName: string;
    referenceAssetId?: string;
    referenceAssetHash?: string;
    additionalRefAssetIds: string[];
    additionalRefAssetHashes?: Record<string, string>;
    identityLocked: boolean;
  }>;
  continuityWarnings?: string[];
  characterActions?: string;
  facialExpressions?: string;
  speakerId?: string;
  cameraFraming?: string;
  cameraMovement?: string;
  lighting?: string;
  visualPrompt: string;
  videoPrompt?: string;
  cameraDirection: string;
  urduDialogue: string;
  voiceDirection: string;
  emotion?: VoiceDeliveryStyle | string;
  pronunciationNotes?: string;
  soundEffects?: string;
  backgroundMusicEnabled?: boolean;
  durationSeconds: number;
  clipCount?: number;
  continuityNotes: string;
  mediaFileName?: string;
  manualMediaAssetId?: string;
  manualMediaName?: string;
  manualAudioAssetId?: string;
  manualAudioName?: string;
  clipStatus?: JobStatus;
}

export interface DramaProject {
  id: string;
  ownerId: string;
  title: string;
  genre: string;
  language: 'Urdu' | 'Urdu + English' | 'English';
  logline: string;
  storyBible: string;
  originalStory?: string;
  storySourceType?: 'pasted' | 'txt' | 'docx' | 'pdf';
  storySourceFileName?: string;
  storySourceAssetId?: string;
  storyAnalysis?: StoryAnalysis;
  locations?: StoryLocation[];
  preferredEpisodeCount?: number;
  desiredEpisodeMinutes?: number;
  supportedClipSeconds?: number;
  syntheticDisclosureRequired: boolean;
  status: 'active' | 'archived';
  episodeCount: number;
  characterCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterProfile {
  id: string;
  projectId: string;
  ownerId: string;
  permanentCharacterCode: string;
  name: string;
  role: string;
  ageRange?: string;
  appearanceNotes?: string;
  facialFeatures?: string;
  hairstyle?: string;
  hairColour?: string;
  bodyBuild?: string;
  identifyingTraits?: string;
  wardrobeContinuity?: string;
  speakingStyle?: string;
  relationships?: string;
  characterDevelopment?: string;
  voiceProfileName: string;
  /** Age-based acoustic direction saved with the permanent character voice. */
  voiceAgeCategory?: VoiceAgeCategory;
  /** Persistent per-character pitch offset in semitones for processed dialogue audio. */
  voicePitchSemitones?: number;
  /** Persistent per-character playback rate for processed dialogue audio. */
  voicePlaybackRate?: number;
  /** Stable project character voice identity reused across every episode. */
  voiceProfileId?: string;
  /** Incremented whenever the voice configuration changes. */
  voiceProfileRevision?: number;
  voiceTone?: string;
  voiceDeliveryStyle?: VoiceDeliveryStyle | string;
  voiceProviderRef?: string;
  voiceConsentVerified?: boolean;
  referenceAssetId?: string;
  referenceAssetHash?: string;
  referenceImageName?: string;
  additionalRefAssetIds?: string[];
  additionalRefAssetHashes?: Record<string, string>;
  continuityLocked: boolean;
  rightsAuthorized: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Episode {
  id: string;
  projectId: string;
  ownerId: string;
  episodeNumber: number;
  episodeOrder?: number;
  title: string;
  synopsis: string;
  targetDurationMinutes?: number;
  storyDivisionSummary?: string;
  urduScript: string;
  voiceDirectionNotes: string;
  aiModelUsed: 'manual' | FreeTierModel;
  scenes: SceneShot[];
  reviewStatus: 'draft' | 'reviewed' | 'approved';
  syntheticDisclosureLabel?: string;
  status: 'planning' | 'scripted' | 'ready_for_export' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectAsset {
  id: string;
  projectId: string;
  ownerId: string;
  kind:
    | 'character_ref'
    | 'manual_video'
    | 'manual_audio'
    | 'generated_audio'
    | 'script_export'
    | 'zip_bundle'
    | 'story_source'
    | 'manual_document';
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  characterId?: string;
  episodeId?: string;
  dramaOrder?: number;
  episodeOrder?: number;
  sceneOrder?: number;
  clipOrder?: number;
  durationSeconds?: number;
  sourceType?: 'manual_upload' | 'sample_demo' | 'ai_generated';
  rightsAuthorized: boolean;
  archived: boolean;
  createdAt?: unknown;
}

export interface ExportRecord {
  id: string;
  projectId: string;
  ownerId: string;
  bundleName: string;
  fileCount: number;
  totalBytes: number;
  zipSha256: string;
  integrityVerified: boolean;
  includedSections: string[];
  createdAt?: unknown;
}

export interface GenerationJob {
  id: string;
  projectId: string;
  ownerId: string;
  episodeId?: string;
  sceneId?: string;
  clipId?: string;
  jobType: JobType;
  provider?: string;
  model: FreeTierModel;
  idempotencyKey: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  estimatedCostUsd: number;
  errorMessage?: string;
  resultSummary?: string;
  result?: {
    storyAnalysis?: StoryAnalysis;
    storyBibleAddition?: string;
    locations?: StoryLocation[];
    extractedCharacters?: Array<Partial<CharacterProfile>>;
    episodePlans?: Array<{
      episodeNumber: number;
      title: string;
      synopsis: string;
      storyDivisionSummary: string;
      targetDurationMinutes: number;
      scenes: SceneShot[];
      urduScript: string;
      voiceDirectionNotes: string;
    }>;
    synopsis?: string;
    urduScript?: string;
    voiceDirectionNotes?: string;
    scenes?: SceneShot[];
    continuityReport?: string;
  };
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface ProviderStatusInfo {
  id: string;
  modality: 'text' | 'image' | 'video' | 'tts' | 'lipsync';
  name: string;
  configured: boolean;
  connected: boolean;
  freeTierEligible: boolean;
  modelOrEndpoint: string;
  statusMessage: string;
  hardwareNote?: string;
}

export interface CapabilitiesResponse {
  freeMode: true;
  paidFeaturesEnabled: false;
  dailyLimit: number;
  dailyUsed: number;
  remainingToday: number;
  quotaDate: string;
  allowedModels: readonly FreeTierModel[];
  providers: ProviderStatusInfo[];
  features: Record<
    string,
    {
      label: string;
      availableInFreeMode: boolean;
      model?: FreeTierModel;
      message?: string;
      freeAlternative: string;
    }
  >;
}

export interface DiagnosticCheckResult {
  name: string;
  status: 'pass' | 'warn' | 'fail' | 'blocked';
  detail: string;
  affectedFeature: string;
  troubleshooting?: string;
}
