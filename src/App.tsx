import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Globe,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Mic,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { auth, FIREBASE_DB_META, signInWithGoogle, signOutStudio } from './lib/firebase';
import {
  enqueueFreeJob,
  estimateFreeJob,
  fetchCapabilities,
  fetchHealth,
  fetchProjectJobs,
} from './lib/api';
import {
  createDramaProject,
  ensureUserProfile,
  listProjectAssets,
  listProjectCharacters,
  listProjectEpisodes,
  listProjectExports,
  listUserProjects,
  syncJobToFirestore,
} from './lib/firestoreService';
import type {
  CapabilitiesResponse,
  CharacterProfile,
  DramaProject,
  Episode,
  ExportRecord,
  FreeTierModel,
  GenerationJob,
  JobType,
  ProjectAsset,
} from './types/studio';
import { TRANSLATIONS, type StudioLang } from './i18n/translations';
import { DashboardAndDramasView } from './components/DashboardAndDramasView';
import { StorySubmissionAndAnalysisView } from './components/StorySubmissionAndAnalysisView';
import { CharacterBibleTab } from './components/CharacterBibleTab';
import { EpisodeStudioTab } from './components/EpisodeStudioTab';
import { JobsAndFilesView } from './components/JobsAndFilesView';
import { SystemViews } from './components/SystemViews';
import { FreeModeConfirmModal } from './components/FreeModeConfirmModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { getGoogleSignInErrorMessage } from './lib/googleSignInErrors';

export type StudioSection =
  | 'dashboard'
  | 'dramas'
  | 'story-submit'
  | 'story-analysis'
  | 'story-bible'
  | 'characters'
  | 'identity-studio'
  | 'voice-studio'
  | 'episodes'
  | 'scenes'
  | 'video-prod'
  | 'voice-prod'
  | 'jobs'
  | 'files'
  | 'downloads'
  | 'providers'
  | 'free-mode'
  | 'diagnostics'
  | 'settings';

interface PendingEstimate {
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
  userNotes?: string;
  episode?: Episode;
  planOverrides?: {
    originalStory?: string;
    preferredEpisodeCount?: number;
    desiredEpisodeMinutes?: number;
    supportedClipSeconds?: number;
  };
}

const JOB_LABELS: Record<JobType, string> = {
  full_story_analysis: 'Complete Original Story Analysis',
  episode_plan: 'Chronological Episode & Shot Division',
  story_outline: 'Story Bible & Episode Outline',
  scene_breakdown: 'Automatic Scene & Shot Breakdown',
  urdu_dialogue: 'Urdu Dialogue & Voice Direction Script',
  continuity_audit: 'Character Continuity Audit',
  prompt_synthesis: 'Scene Prompt & Timing Synthesis',
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const projectListRequestRef = useRef(0);
  const projectDataRequestRef = useRef(0);
  const projectJobsRequestRef = useRef(0);

  // Appearance & Language Preferences
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('dastaan_theme') === 'dark' ? 'dark' : 'light'
  );
  const [lang, setLang] = useState<StudioLang>(() =>
    localStorage.getItem('dastaan_lang') === 'ur' ? 'ur' : 'en'
  );
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('dastaan_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('dastaan_lang', lang);
    // Keep document-level language and direction in sync with the selected UI.
    // This improves screen-reader pronunciation and native RTL behavior beyond
    // the app shell (dialogs, browser-managed controls, and portal content).
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  const [health, setHealth] = useState<{
    hasGeminiKey: boolean;
    dailyLimit: number;
  } | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);

  const [projects, setProjects] = useState<DramaProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [characters, setCharacters] = useState<CharacterProfile[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [exportsHistory, setExportsHistory] = useState<ExportRecord[]>([]);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<StudioSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [globalNotice, setGlobalNotice] = useState('');

  // New project modal/drawer
  const [showNewProject, setShowNewProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projGenre, setProjGenre] = useState('Social Family Drama');
  const [projLanguage, setProjLanguage] = useState<'Urdu' | 'Urdu + English' | 'English'>('Urdu');
  const [projLogline, setProjLogline] = useState('');
  const [creatingProj, setCreatingProj] = useState(false);

  // Confirmation modal state
  const [pendingEstimate, setPendingEstimate] = useState<PendingEstimate | null>(null);
  const [submittingJob, setSubmittingJob] = useState(false);

  useEffect(() => {
    void fetchHealth()
      .then((h) => setHealth({ hasGeminiKey: h.hasGeminiKey, dailyLimit: h.dailyLimit }))
      .catch(() => null);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(
      auth,
      (u) => {
        setAuthError('');
        setUser(u);
        setAuthReady(true);
      },
      (err) => {
        setUser(null);
        setAuthError(err instanceof Error ? err.message : 'Firebase authentication state could not be loaded.');
        setAuthReady(true);
      }
    );
    return unsub;
  }, []);

  const loadProjects = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const requestId = ++projectListRequestRef.current;
    setLoadingProjects(true);
    try {
      const [list, caps] = await Promise.all([
        listUserProjects(),
        fetchCapabilities().catch(() => null),
      ]);
      // Ignore results from a session or request that is no longer current.
      if (requestId !== projectListRequestRef.current || auth.currentUser?.uid !== uid) return;
      setProjects(list);
      if (caps) {
        setCapabilities(caps);
        await ensureUserProfile().catch(() => null);
      } else {
        // Project assets have not loaded yet; preserve the last known storage total.
        await ensureUserProfile().catch(() => null);
      }
      if (requestId !== projectListRequestRef.current || auth.currentUser?.uid !== uid) return;
      if (list.length > 0 && (!selectedProjectId || !list.some((p) => p.id === selectedProjectId))) {
        setSelectedProjectId(list[0].id);
      } else if (list.length === 0) {
        setSelectedProjectId(null);
      }
    } finally {
      if (requestId === projectListRequestRef.current) setLoadingProjects(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    if (authReady && user) {
      void loadProjects().catch((err) => {
        setGlobalNotice(err instanceof Error ? err.message : 'Unable to load projects. Please try again.');
      });
    } else if (authReady && !user) {
      setProjects([]);
      setSelectedProjectId(null);
      setCharacters([]);
      setEpisodes([]);
      setAssets([]);
      setExportsHistory([]);
      setJobs([]);
    }
  }, [authReady, user, loadProjects]);

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const refreshProjectData = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!activeProject || !uid) return;
    const requestId = ++projectDataRequestRef.current;
    const projectId = activeProject.id;
    const [chars, eps, ast, exps] = await Promise.all([
      listProjectCharacters(projectId),
      listProjectEpisodes(projectId),
      listProjectAssets(projectId),
      listProjectExports(projectId),
    ]);
    // A late response must not overwrite a newer project selection or auth session.
    if (requestId !== projectDataRequestRef.current || auth.currentUser?.uid !== uid) return;
    setCharacters(chars);
    setEpisodes(eps);
    setAssets(ast);
    setExportsHistory(exps);
    if (eps.length > 0 && (!selectedEpisodeId || !eps.some((e) => e.id === selectedEpisodeId))) {
      setSelectedEpisodeId(eps[0].id);
    }
    await ensureUserProfile().catch(() => null);
  }, [activeProject, selectedEpisodeId]);

  const refreshJobs = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!activeProject || !uid) return;
    const projectId = activeProject.id;
    const requestId = ++projectJobsRequestRef.current;
    try {
      const [{ jobs: serverJobs }, caps] = await Promise.all([
        fetchProjectJobs(projectId),
        fetchCapabilities().catch(() => null),
      ]);
      // Ignore late polling responses after a project switch or newer poll.
      if (requestId !== projectJobsRequestRef.current || auth.currentUser?.uid !== uid) return;
      setJobs(serverJobs);
      if (caps) setCapabilities(caps);
      for (const j of serverJobs.slice(0, 12)) {
        if (requestId !== projectJobsRequestRef.current || auth.currentUser?.uid !== uid) return;
        await syncJobToFirestore(j).catch(() => null);
      }
    } catch {
      // Ignore transient poll hiccup
    }
  }, [activeProject]);

  useEffect(() => {
    return () => {
      // Invalidate in-flight reads as soon as the selected project or user changes.
      projectDataRequestRef.current += 1;
      projectJobsRequestRef.current += 1;
    };
  }, [activeProject?.id, user?.uid]);

  useEffect(() => {
    if (activeProject && user) {
      void refreshProjectData().catch((err) => {
        setGlobalNotice(err instanceof Error ? err.message : 'Unable to refresh project data. Please try again.');
      });
      void refreshJobs();
    }
  }, [activeProject?.id, user, refreshProjectData, refreshJobs]);

  const hasActiveJobs = jobs.some(
    (j) => j.status === 'pending' || j.status === 'queued' || j.status === 'processing' || j.status === 'running'
  );
  useEffect(() => {
    if (!hasActiveJobs || !activeProject) return;
    const timer = setInterval(() => {
      void refreshJobs();
    }, 2500);
    return () => clearInterval(timer);
  }, [hasActiveJobs, activeProject, refreshJobs]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(getGoogleSignInErrorMessage(err));
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim() || !projLogline.trim()) return;
    setCreatingProj(true);
    try {
      const created = await createDramaProject({
        title: projTitle.trim(),
        genre: projGenre.trim(),
        language: projLanguage,
        logline: projLogline.trim(),
        storyBible: '',
        syntheticDisclosureRequired: true,
      });
      setProjTitle('');
      setProjLogline('');
      setShowNewProject(false);
      await loadProjects();
      setSelectedProjectId(created.id);
      setActiveSection('story-submit');
    } catch (err) {
      setGlobalNotice(err instanceof Error ? err.message : 'Project creation failed. Please try again.');
    } finally {
      setCreatingProj(false);
    }
  };

  const handleRequestAiJob = async (
    jobType: JobType,
    model: FreeTierModel,
    userNotes?: string,
    episode?: Episode,
    planOverrides?: PendingEstimate['planOverrides']
  ) => {
    setGlobalNotice('');
    try {
      const est = await estimateFreeJob({
        jobType,
        model,
        plannedUnits:
          jobType === 'episode_plan'
            ? planOverrides?.preferredEpisodeCount || activeProject?.preferredEpisodeCount || 3
            : jobType === 'scene_breakdown'
              ? 5
              : 1,
      });
      setPendingEstimate({
        jobLabel: JOB_LABELS[jobType],
        jobType,
        model: est.model,
        plannedUnits: est.plannedUnits,
        estimatedCostUsd: est.estimatedCostUsd,
        dailyUsed: est.dailyUsed,
        dailyLimit: est.dailyLimit,
        remainingToday: est.remainingToday,
        idempotencyKey: est.idempotencyKey,
        warning: est.warning,
        userNotes,
        episode,
        planOverrides,
      });
    } catch (err) {
      setGlobalNotice(err instanceof Error ? err.message : 'Unable to estimate free-tier job.');
    }
  };

  const handleConfirmJob = async () => {
    if (!pendingEstimate || !activeProject) return;
    setSubmittingJob(true);
    setGlobalNotice('');
    try {
      const { job } = await enqueueFreeJob({
        projectId: activeProject.id,
        episodeId: pendingEstimate.episode?.id,
        jobType: pendingEstimate.jobType,
        model: pendingEstimate.model,
        idempotencyKey: pendingEstimate.idempotencyKey,
        confirmed: true,
        payload: {
          projectTitle: activeProject.title,
          genre: activeProject.genre,
          language: activeProject.language,
          logline: activeProject.logline,
          storyBible: activeProject.storyBible,
          originalStory: pendingEstimate.planOverrides?.originalStory ?? activeProject.originalStory,
          preferredEpisodeCount:
            pendingEstimate.planOverrides?.preferredEpisodeCount ?? activeProject.preferredEpisodeCount,
          desiredEpisodeMinutes:
            pendingEstimate.planOverrides?.desiredEpisodeMinutes ?? activeProject.desiredEpisodeMinutes,
          supportedClipSeconds:
            pendingEstimate.planOverrides?.supportedClipSeconds ?? activeProject.supportedClipSeconds,
          episodeNumber: pendingEstimate.episode?.episodeNumber,
          episodeTitle: pendingEstimate.episode?.title,
          episodeSynopsis: pendingEstimate.episode?.synopsis,
          existingUrduScript: pendingEstimate.episode?.urduScript,
          userNotes: pendingEstimate.userNotes,
          characters: characters.map((c) => ({
            permanentCharacterCode: c.permanentCharacterCode,
            name: c.name,
            role: c.role,
            ageRange: c.ageRange,
            appearanceNotes: c.appearanceNotes,
            facialFeatures: c.facialFeatures,
            hairstyle: c.hairstyle,
            hairColour: c.hairColour,
            bodyBuild: c.bodyBuild,
            identifyingTraits: c.identifyingTraits,
            wardrobeContinuity: c.wardrobeContinuity,
            speakingStyle: c.speakingStyle,
            voiceProfileName: c.voiceProfileName,
            voiceTone: c.voiceTone,
            voiceDeliveryStyle: c.voiceDeliveryStyle,
            referenceAssetId: c.referenceAssetId,
            referenceAssetHash: c.referenceAssetHash,
            additionalRefAssetIds: c.additionalRefAssetIds,
            continuityLocked: c.continuityLocked,
          })),
        },
      });
      await syncJobToFirestore(job).catch(() => null);
      setPendingEstimate(null);
      setActiveSection('jobs');
      await refreshJobs();
      setGlobalNotice(
        `Queued durable Free Mode job ${job.id} (${job.model}, $0.00). Close/reload safely — server keeps processing.`
      );
    } catch (err) {
      setGlobalNotice(err instanceof Error ? err.message : 'Job submission failed.');
      setPendingEstimate(null);
    } finally {
      setSubmittingJob(false);
    }
  };

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{ id: StudioSection; label: string; icon: React.ReactNode }>;
  }> = [
    {
      groupLabel: t.groups.overview,
      items: [
        { id: 'dashboard', label: t.sections.dashboard, icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'dramas', label: t.sections.dramas, icon: <BookOpen className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t.groups.story,
      items: [
        { id: 'story-submit', label: t.sections.storySubmit, icon: <FileText className="w-4 h-4" /> },
        { id: 'story-analysis', label: t.sections.storyAnalysis, icon: <Sparkles className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t.groups.identity,
      items: [
        { id: 'story-bible', label: t.sections.storyBible, icon: <Layers className="w-4 h-4" /> },
        { id: 'characters', label: t.sections.characters, icon: <Users className="w-4 h-4" /> },
        { id: 'identity-studio', label: t.sections.identityStudio, icon: <UserCheck className="w-4 h-4" /> },
        { id: 'voice-studio', label: t.sections.voiceStudio, icon: <Mic className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t.groups.production,
      items: [
        { id: 'episodes', label: t.sections.episodes, icon: <Film className="w-4 h-4" /> },
        { id: 'scenes', label: t.sections.scenes, icon: <ListChecks className="w-4 h-4" /> },
        { id: 'video-prod', label: t.sections.videoProd, icon: <Video className="w-4 h-4" /> },
        { id: 'voice-prod', label: t.sections.voiceProd, icon: <Volume2 className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t.groups.delivery,
      items: [
        { id: 'jobs', label: t.sections.jobs, icon: <Cpu className="w-4 h-4" /> },
        { id: 'files', label: t.sections.files, icon: <FolderOpen className="w-4 h-4" /> },
        { id: 'downloads', label: t.sections.downloads, icon: <Download className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t.groups.system,
      items: [
        { id: 'providers', label: t.sections.providers, icon: <Cpu className="w-4 h-4" /> },
        { id: 'free-mode', label: t.sections.freeMode, icon: <ShieldCheck className="w-4 h-4" /> },
        { id: 'diagnostics', label: t.sections.diagnostics, icon: <Activity className="w-4 h-4" /> },
        { id: 'settings', label: t.sections.settings, icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const selectSection = (sec: StudioSection) => {
    setActiveSection(sec);
    setMobileNavOpen(false);
  };

  return (
    <div
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('dashboard');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            {t.appName}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setActiveSection('story-submit')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'story-submit' || activeSection === 'story-analysis'
                  ? 'text-slate-900 dark:text-amber-400 underline underline-offset-8'
                  : ''
              }`}
            >
              Story & Analysis
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('characters')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'story-bible' ||
                activeSection === 'characters' ||
                activeSection === 'identity-studio' ||
                activeSection === 'voice-studio'
                  ? 'text-slate-900 dark:text-amber-400 underline underline-offset-8'
                  : ''
              }`}
            >
              Bible & Characters
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('episodes')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'episodes' ||
                activeSection === 'scenes' ||
                activeSection === 'video-prod' ||
                activeSection === 'voice-prod'
                  ? 'text-slate-900 dark:text-amber-400 underline underline-offset-8'
                  : ''
              }`}
            >
              Episodes & Clips
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('downloads')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'jobs' ||
                activeSection === 'files' ||
                activeSection === 'downloads'
                  ? 'text-slate-900 dark:text-amber-400 underline underline-offset-8'
                  : ''
              }`}
            >
              Jobs & Downloads
            </button>
          </nav>

          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setShowNewProject(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {t.newProject}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                {t.signInGoogle}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Free Mode Banner */}
      <div className="bg-slate-900 text-slate-100 px-6 py-2 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-amber-400">{t.freeModeActive}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>{t.noBillingNote}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {capabilities && (
              <span className="font-mono tabular-nums text-slate-200">
                Quota: {capabilities.dailyUsed}/{capabilities.dailyLimit} ({capabilities.remainingToday} left)
              </span>
            )}
            <span className="text-amber-300 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Paid providers disabled
            </span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {!authReady ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
            Initializing Dastaan Studio authentication and Firestore connection...
          </div>
        ) : !user ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Original Story-to-Series Production Studio (Zero-Cost Free Mode)
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
                  Submit your original Urdu or English story, lock character & voice continuity, and export organized drama packs.
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                  Dastaan Studio organizes your original story into episode plans, character identity records, scripts, scene prompts, and production packs. You can upload and manage your own authorized MP4/audio files. This build does not generate AI video, images, Urdu speech, or lip-sync; those outputs require an integrated provider that is not currently available.
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
                >
                  Sign in with Google (Free)
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Free Mode Architecture Guarantee
              </h2>
              <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Firebase Workspace:</strong> Uses Google Sign-In and the configured Cloud Firestore database (<span className="font-mono">{FIREBASE_DB_META.databaseId}</span>). Access and quota depend on the Firebase project configuration; this app does not enable billing.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Story Input Option A & B:</strong> Write/paste long Urdu stories or extract text from TXT, DOCX, and readable PDF documents while preserving originals untouched.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>User-supplied Media:</strong> Upload, organize, and download authorized MP4/audio files; AI-generated clips are not produced by this build.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        ) : (
          <>
            {/* Workspace Control Strip */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                  Studio Menu
                </button>

                <label className="text-xs font-medium text-slate-500 dark:text-slate-400" htmlFor="project-select">
                  Active Drama:
                </label>
                <select
                  id="project-select"
                  value={selectedProjectId || ''}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  {projects.length === 0 && <option value="">No drama projects yet</option>}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.language})
                    </option>
                  ))}
                </select>

                {activeProject && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {characters.length} chars · {episodes.length} eps
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                  aria-label="Toggle color theme"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  {theme === 'light' ? 'Dark' : 'Light'}
                </button>

                <button
                  type="button"
                  onClick={() => setLang((prev) => (prev === 'en' ? 'ur' : 'en'))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang === 'en' ? 'اردو' : 'English'}
                </button>

                <span className="hidden sm:inline text-xs text-slate-600 dark:text-slate-400 truncate max-w-[160px]">
                  {user.email}
                </span>

                <button
                  type="button"
                  onClick={() => void signOutStudio()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.signOut}
                </button>
              </div>
            </div>

            {globalNotice && (
              <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 flex items-center justify-between gap-4">
                <span>{globalNotice}</span>
                <button
                  type="button"
                  onClick={() => setGlobalNotice('')}
                  className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-medium"
                >
                  Dismiss
                </button>
              </div>
            )}

            {health && !health.hasGeminiKey && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                Server note: No <span className="font-mono">GEMINI_API_KEY</span> detected in environment secrets. Story editing, file extraction, character records, scripts/prompts, and user-supplied media management do not require a paid AI provider. Firebase sign-in and cloud storage still require internet access.
              </div>
            )}

            {showNewProject && (
              <form
                onSubmit={handleCreateProject}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Create New Drama Project
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <input
                    type="text"
                    required
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Drama Title (e.g. Noor-e-Zindagi)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    required
                    value={projGenre}
                    onChange={(e) => setProjGenre(e.target.value)}
                    placeholder="Genre"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={projLanguage}
                    onChange={(e) =>
                      setProjLanguage(e.target.value as 'Urdu' | 'Urdu + English' | 'English')
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="Urdu">Urdu</option>
                    <option value="Urdu + English">Urdu + English</option>
                    <option value="English">English</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={projLogline}
                  onChange={(e) => setProjLogline(e.target.value)}
                  placeholder="One-sentence series premise..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewProject(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingProj}
                    className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                  >
                    {creatingProj ? 'Creating...' : 'Create Project'}
                  </button>
                </div>
              </form>
            )}

            {/* Studio Layout: 19-Section Sidebar + Active Module */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <aside
                className={`lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-4 ${
                  mobileNavOpen ? 'block' : 'hidden lg:block'
                }`}
              >
                {navGroups.map((grp) => (
                  <div key={grp.groupLabel} className="space-y-1">
                    <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {grp.groupLabel}
                    </div>
                    <div className="space-y-0.5">
                      {grp.items.map((item) => {
                        const isActive = activeSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => selectSection(item.id)}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors text-left ${
                              isActive
                                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {item.icon}
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </aside>

              <div className="lg:col-span-9 min-w-0">
                {loadingProjects ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                    Loading drama projects from Cloud Firestore...
                  </div>
                ) : activeSection === 'providers' ||
                  activeSection === 'free-mode' ||
                  activeSection === 'diagnostics' ||
                  activeSection === 'settings' ? (
                  <SystemViews
                    activeSection={activeSection}
                    capabilities={capabilities}
                    theme={theme}
                    onToggleTheme={setTheme}
                    lang={lang}
                    onToggleLang={setLang}
                  />
                ) : activeSection === 'dashboard' || activeSection === 'dramas' ? (
                  <DashboardAndDramasView
                    lang={lang}
                    mode={activeSection}
                    projects={projects}
                    activeProject={activeProject}
                    characters={characters}
                    episodes={episodes}
                    assets={assets}
                    jobs={jobs}
                    onSelectProject={(id) => setSelectedProjectId(id)}
                    onCreateNewClick={() => setShowNewProject(true)}
                    onNavigateSection={(sec) => setActiveSection(sec as StudioSection)}
                    onReloadProjects={loadProjects}
                  />
                ) : !activeProject ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-4">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      Start Your First Drama Project
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      Create a drama workspace to submit your original story, lock character & voice identities, plan episodes, and download production packs.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewProject(true)}
                      className="px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg"
                    >
                      Create Drama Project
                    </button>
                  </div>
                ) : activeSection === 'story-submit' || activeSection === 'story-analysis' ? (
                  <StorySubmissionAndAnalysisView
                    lang={lang}
                    mode={activeSection === 'story-submit' ? 'submit' : 'analysis'}
                    project={activeProject}
                    onRefresh={refreshProjectData}
                    onRequestAiJob={(jt, m, notes, overrides) =>
                      void handleRequestAiJob(jt, m, notes, undefined, overrides)
                    }
                    onNavigateSection={(sec) => setActiveSection(sec as StudioSection)}
                  />
                ) : activeSection === 'story-bible' ||
                  activeSection === 'characters' ||
                  activeSection === 'identity-studio' ||
                  activeSection === 'voice-studio' ? (
                  <CharacterBibleTab
                    lang={lang}
                    activeSection={activeSection}
                    project={activeProject}
                    characters={characters}
                    onRefresh={refreshProjectData}
                    onRequestAiJob={(jt, m, notes) => void handleRequestAiJob(jt, m, notes)}
                  />
                ) : activeSection === 'episodes' ||
                  activeSection === 'scenes' ||
                  activeSection === 'video-prod' ||
                  activeSection === 'voice-prod' ? (
                  <EpisodeStudioTab
                    lang={lang}
                    activeSection={activeSection}
                    project={activeProject}
                    episodes={episodes}
                    characters={characters}
                    selectedEpisodeId={selectedEpisodeId}
                    onSelectEpisode={setSelectedEpisodeId}
                    onRefresh={refreshProjectData}
                    onRequestAiJob={(jt, m, notes, ep, overrides) =>
                      void handleRequestAiJob(jt, m, notes, ep, overrides)
                    }
                  />
                ) : (
                  <JobsAndFilesView
                    lang={lang}
                    activeSection={activeSection}
                    project={activeProject}
                    characters={characters}
                    episodes={episodes}
                    assets={assets}
                    exportsHistory={exportsHistory}
                    jobs={jobs}
                    onRefresh={refreshProjectData}
                    onRefreshJobs={refreshJobs}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>Dastaan Studio · Free Mode ($0.00 Paid AI Services)</span>
          <span>Original story preserved · Numeric clip ordering · Authorized references only</span>
        </div>
      </footer>

      <FreeModeConfirmModal
        lang={lang}
        open={Boolean(pendingEstimate)}
        jobLabel={pendingEstimate?.jobLabel || ''}
        jobType={pendingEstimate?.jobType || 'scene_breakdown'}
        model={pendingEstimate?.model || 'gemini-4-hydrogen'}
        plannedUnits={pendingEstimate?.plannedUnits || 1}
        estimatedCostUsd={pendingEstimate?.estimatedCostUsd || 0}
        dailyUsed={pendingEstimate?.dailyUsed || 0}
        dailyLimit={pendingEstimate?.dailyLimit || 40}
        remainingToday={pendingEstimate?.remainingToday || 0}
        idempotencyKey={pendingEstimate?.idempotencyKey || ''}
        warning={pendingEstimate?.warning || ''}
        submitting={submittingJob}
        onCancel={() => setPendingEstimate(null)}
        onConfirm={() => void handleConfirmJob()}
      />

      <OfflineIndicator lang={lang} />
    </div>
  );
}
