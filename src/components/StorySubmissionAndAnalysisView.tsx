import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  DramaProject,
  FreeTierModel,
  JobType,
  StoryAnalysis,
  StoryTimelineEvent,
} from '../types/studio';
import { extractStoryFile } from '../lib/api';
import { registerProjectAsset, updateDramaProject } from '../lib/firestoreService';

interface Props {
  mode: 'submit' | 'analysis';
  lang: 'en' | 'ur';
  project: DramaProject;
  onRefresh: () => Promise<void>;
  onRequestAiJob: (jobType: JobType, model: FreeTierModel, userNotes?: string, overrides?: { originalStory?: string }) => void;
  onNavigateSection: (sec: string) => void;
}

export const StorySubmissionAndAnalysisView: React.FC<Props> = ({
  mode,
  lang,
  project,
  onRefresh,
  onRequestAiJob,
  onNavigateSection,
}) => {
  const isUrdu = lang === 'ur';
  const draftKey = `dastaan_story_draft_${project.id}`;
  const [storyMethod, setStoryMethod] = useState<'paste' | 'upload'>('paste');
  const [storyDraft, setStoryDraft] = useState(project.originalStory || '');
  const [sourceType, setSourceType] = useState<'pasted' | 'txt' | 'docx' | 'pdf'>(
    project.storySourceType || 'pasted'
  );
  const [sourceFileName, setSourceFileName] = useState(project.storySourceFileName || '');
  const [sourceAssetId, setSourceAssetId] = useState(project.storySourceAssetId || '');
  const [extractWarnings, setExtractWarnings] = useState<string[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractedPreviewReady, setExtractedPreviewReady] = useState(false);
  const [savingStory, setSavingStory] = useState(false);
  const [storyStatusMsg, setStoryStatusMsg] = useState('');
  const [aiModelChoice, setAiModelChoice] = useState<FreeTierModel>('gemini-4-hydrogen');

  // Story Analysis review state
  const [analysis, setAnalysis] = useState<StoryAnalysis>(
    project.storyAnalysis || {
      mainPlot: '',
      subplots: [],
      timeline: '',
      events: [],
      unresolvedStorylines: [],
      reviewedByUser: false,
    }
  );
  const [newSubplot, setNewSubplot] = useState('');
  const [newUnresolved, setNewUnresolved] = useState('');
  const [savingAnalysis, setSavingAnalysis] = useState(false);
  const [analysisMsg, setAnalysisMsg] = useState('');

  useEffect(() => {
    const localDraft = localStorage.getItem(draftKey);
    if (localDraft && !project.originalStory) {
      setStoryDraft(localDraft);
    } else {
      setStoryDraft(project.originalStory || '');
    }
    setSourceType(project.storySourceType || 'pasted');
    setSourceFileName(project.storySourceFileName || '');
    setSourceAssetId(project.storySourceAssetId || '');
    setExtractedPreviewReady(false);
    setExtractWarnings([]);
    setExtractError('');
    setRightsConfirmed(false);
    setAnalysis(
      project.storyAnalysis || {
        mainPlot: '',
        subplots: [],
        timeline: '',
        events: [],
        unresolvedStorylines: [],
        reviewedByUser: false,
      }
    );
  }, [project.id, project.originalStory, project.storyAnalysis, draftKey]);

  // Autosave draft locally so page reloads never lose typed stories
  useEffect(() => {
    if (storyDraft !== (project.originalStory || '')) {
      localStorage.setItem(draftKey, storyDraft);
    }
  }, [storyDraft, draftKey, project.originalStory]);

  const wordCount = storyDraft.trim() ? storyDraft.trim().split(/\s+/).length : 0;
  const hasUrduChars = /[\u0600-\u06FF]/.test(storyDraft);

  const handleUploadStoryDocument = async (file: File) => {
    if (!rightsConfirmed) {
      setExtractError(isUrdu
        ? 'اپ لوڈ کرنے سے پہلے تصدیق کریں کہ آپ کو اس کہانی اور فائل کو استعمال کرنے کے حقوق حاصل ہیں۔'
        : 'Before uploading, confirm that you have the rights or permission to use this story and file.');
      return;
    }
    setExtracting(true);
    setExtractError('');
    setExtractWarnings([]);
    setStoryStatusMsg('');
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('Could not read selected file.'));
        r.readAsDataURL(file);
      });

      const res = await extractStoryFile({
        projectId: project.id,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        preserveFile: true,
      });

      if (res.assetId) {
        await registerProjectAsset(project.id, {
          id: res.assetId,
          kind: 'story_source',
          fileName: res.fileName,
          mimeType: file.type || 'application/octet-stream',
          byteSize: file.size,
          sha256: res.sha256,
          sourceType: 'manual_upload',
          rightsAuthorized: rightsConfirmed,
          archived: false,
        });
        setSourceAssetId(res.assetId);
      }

      setStoryDraft(res.extractedText);
      setSourceType(res.sourceType);
      setSourceFileName(res.fileName);
      setExtractWarnings(res.warnings || []);
      setExtractedPreviewReady(true);
      setStoryStatusMsg(
        isUrdu
          ? `${res.wordCount.toLocaleString()} الفاظ نکال لیے گئے (${res.sourceType.toUpperCase()})۔ نیچے متن کا جائزہ لیں اور تجزیے سے پہلے "اصل کہانی محفوظ کریں" پر کلک کریں۔`
          : `Extracted ${res.wordCount.toLocaleString()} words (${res.sourceType.toUpperCase()}). Review the extracted text below and click "Save Original Story" before analyzing.`
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : (isUrdu ? 'کہانی سے متن حاصل نہیں ہو سکا۔' : 'Story extraction failed.'));
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveOriginalStory = async () => {
    if (!storyDraft.trim()) {
      setStoryStatusMsg(isUrdu ? 'پہلے اپنی اصل کہانی لکھیں، پیسٹ کریں یا فائل سے متن حاصل کریں۔' : 'Please write, paste, or extract your original story first.');
      return;
    }
    setSavingStory(true);
    setStoryStatusMsg('');
    try {
      await updateDramaProject(project.id, {
        originalStory: storyDraft,
        storySourceType: sourceType,
        ...(sourceFileName ? { storySourceFileName: sourceFileName } : {}),
        ...(sourceAssetId ? { storySourceAssetId: sourceAssetId } : {}),
      });
      localStorage.removeItem(draftKey);
      setExtractedPreviewReady(false);
      await onRefresh();
      setStoryStatusMsg(
        isUrdu
          ? 'اصل کہانی Firestore میں محفوظ ہو گئی ہے۔ متن جوں کا توں رکھا گیا ہے اور AI اسے تبدیل نہیں کرتا۔'
          : 'Original story saved safely to Firestore. It is preserved verbatim and never altered by AI.'
      );
    } catch (err) {
      setStoryStatusMsg(err instanceof Error ? err.message : (isUrdu ? 'محفوظ نہیں ہو سکی۔' : 'Save failed.'));
    } finally {
      setSavingStory(false);
    }
  };

  const handleSaveReviewedAnalysis = async (reviewed: boolean) => {
    setSavingAnalysis(true);
    setAnalysisMsg('');
    try {
      const next: StoryAnalysis = {
        ...analysis,
        reviewedByUser: reviewed,
      };
      await updateDramaProject(project.id, { storyAnalysis: next });
      await onRefresh();
      setAnalysisMsg(
        isUrdu
          ? (reviewed
            ? 'کہانی کا تجزیہ دیکھ کر منظور کر لیا گیا ہے۔ اب کرداروں کی لائبریری یا اقساط کی منصوبہ بندی پر جائیں۔'
            : 'کہانی کے تجزیے کا مسودہ Firestore میں محفوظ ہو گیا ہے۔')
          : (reviewed
            ? 'Story analysis reviewed and approved. Proceed to Character Library or Episode Planning.'
            : 'Story analysis draft saved to Firestore.')
      );
    } catch (err) {
      setAnalysisMsg(err instanceof Error ? err.message : (isUrdu ? 'تجزیہ محفوظ نہیں ہو سکا۔' : 'Could not save analysis.'));
    } finally {
      setSavingAnalysis(false);
    }
  };

  const handleAddTimelineEvent = () => {
    const nextOrder = (analysis.events?.length || 0) + 1;
    const ev: StoryTimelineEvent = {
      order: nextOrder,
      title: `Event ${nextOrder}`,
      summary: '',
      locationName: '',
      charactersInvolved: [],
      timeMarker: `Scene/Day ${nextOrder}`,
    };
    setAnalysis((prev) => ({
      ...prev,
      events: [...(prev.events || []), ev],
    }));
  };

  if (mode === 'submit') {
    return (
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isUrdu ? 'اصل ڈرامے کی کہانی جمع کروائیں' : 'Original Drama Story Submission'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isUrdu ? 'آپ کی مکمل اصل کہانی بغیر تبدیلی محفوظ رہتی ہے۔ داستان اسٹوڈیو اسے دوبارہ نہیں لکھتا اور نہ ہی نئی کہانی گھڑتا ہے۔' : 'Your complete original story is preserved untouched. Dastaan Studio never rewrites or invents a different story.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStoryMethod('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  storyMethod === 'paste'
                    ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {isUrdu ? 'آپشن A · لکھیں / پیسٹ کریں' : 'Option A · Write / Paste Text'}
              </button>
              <button
                type="button"
                onClick={() => setStoryMethod('upload')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  storyMethod === 'upload'
                    ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {isUrdu ? 'آپشن B · TXT / DOCX / PDF اپ لوڈ کریں' : 'Option B · Upload TXT / DOCX / PDF'}
              </button>
            </div>
          </div>

          {storyMethod === 'upload' && (
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <FileUp className="w-4 h-4" />
                    {isUrdu ? 'کہانی کی فائل اپ لوڈ کریں (.txt، .docx، قابلِ مطالعہ .pdf)' : 'Upload Story Document (.txt, .docx, readable .pdf)'}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {isUrdu
                      ? 'اصل فائل پروجیکٹ میں محفوظ ہوگی اور نکالا گیا متن تجزیے سے پہلے آپ کے جائزے کے لیے نیچے دکھایا جائے گا۔ اسکین شدہ یا صرف تصاویر پر مشتمل PDF کے لیے OCR کا جھوٹا دعویٰ نہیں کیا جاتا۔'
                      : 'The original file is stored intact as a project source asset, and extracted text opens below for your review before any analysis runs. Scanned/image-only PDFs are detected honestly without fake OCR.'}
                  </p>
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 sm:max-w-xs">
                  <input
                    type="checkbox"
                    checked={rightsConfirmed}
                    onChange={(e) => setRightsConfirmed(e.target.checked)}
                    disabled={extracting}
                    className="mt-0.5"
                  />
                  <span>{isUrdu
                    ? 'میں تصدیق کرتا/کرتی ہوں کہ مجھے اس کہانی اور فائل کو استعمال کرنے کے حقوق یا اجازت حاصل ہے۔'
                    : 'I confirm that I own or have permission to use this story and file.'}</span>
                </label>
                <label className="px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0">
                  {extracting ? (isUrdu ? 'متن نکالا جا رہا ہے...' : 'Extracting Text...') : (isUrdu ? 'کہانی کی فائل منتخب کریں' : 'Choose Story File')}
                  <input
                    type="file"
                    accept=".txt,.docx,.pdf,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    disabled={extracting}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadStoryDocument(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {extractError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{extractError}</span>
                </div>
              )}

              {extractWarnings.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  {extractWarnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Story Editor / Extracted Text Review Box */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {extractedPreviewReady
                  ? `Extracted Text Review (${sourceFileName})`
                  : (isUrdu ? 'ڈرامے کی مکمل اصل کہانی (اردو اور انگریزی دستیاب · مسودہ خودکار محفوظ)' : 'Complete Original Drama Story (Urdu & English supported · Draft autosaved locally)')}
              </span>
              <span className="font-mono tabular-nums">
                {wordCount.toLocaleString()} words · {storyDraft.length.toLocaleString()} / 180,000 chars
                {hasUrduChars ? (isUrdu ? ' · اردو RTL شناخت ہوئی' : ' · Urdu RTL detected') : ''}
              </span>
            </div>
            <textarea
              rows={14}
              dir="auto"
              value={storyDraft}
              onChange={(e) => {
                setStoryDraft(e.target.value);
                if (sourceType !== 'pasted' && !extractedPreviewReady) {
                  // Keep sourceType if previously uploaded
                }
              }}
              maxLength={180000}
              placeholder={isUrdu ? 'یہاں اپنی مکمل اصل ڈرامہ کہانی لکھیں یا پیسٹ کریں (اردو یا انگریزی)۔ داستان اسٹوڈیو پلاٹ تبدیل کیے بغیر کرداروں، مقامات، واقعات اور اقساط کا تجزیہ کرے گا۔' : 'Paste or write your complete drama story here. Dastaan Studio will analyze characters, locations, events, and episodes faithfully without changing your plot.'}
              className="font-urdu w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-amber-400"
            />
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">مکمل کہانی کا AI تجزیہ 180,000 حروف تک محفوظ حصوں میں چلتا ہے؛ ہر حصہ الگ روزانہ کوٹہ استعمال کرتا ہے۔ اقساط کی منصوبہ بندی کی حد 100,000 مشترکہ حروف ہے۔ AI فراہم کنندہ کی مفت دستیابی آپ کے اکاؤنٹ پر منحصر ہے۔</p>
          </div>

          {storyStatusMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{storyStatusMsg}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>{isUrdu ? 'AI ٹیکسٹ ماڈل:' : 'AI Text Model:'}</span>
              <select
                value={aiModelChoice}
                onChange={(e) => setAiModelChoice(e.target.value as FreeTierModel)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen ({isUrdu ? 'مفت موڈ · اکاؤنٹ کی دستیابی کی تصدیق نہیں ہوئی' : 'Free Mode · account access unverified'})</option>
                
                <option value="local-llm">local-llm ({isUrdu ? 'مقامی سرور · LOCAL_LLM_BASE_URL' : 'Self-hosted LOCAL_LLM_BASE_URL'})</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleSaveOriginalStory()}
                disabled={savingStory}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Save className="w-3.5 h-3.5" />
                {savingStory ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (isUrdu ? 'اصل کہانی محفوظ کریں (مفت / آف لائن)' : 'Save Original Story (Free / Offline)')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!storyDraft.trim()) {
                    setStoryStatusMsg(isUrdu ? 'تجزیہ شروع کرنے سے پہلے کہانی پیسٹ کریں یا فائل سے متن حاصل کریں۔' : 'Please paste or extract a story before running analysis.');
                    return;
                  }
                  onRequestAiJob('full_story_analysis', aiModelChoice, undefined, {
                    originalStory: storyDraft,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800 dark:hover:bg-amber-300"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isUrdu ? 'مکمل کہانی کا تجزیہ کریں' : 'Analyze Complete Story'}
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // Section 4: Story Analysis Review & Approval
  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'کہانی اور ساخت کا تجزیہ' : 'Story Analysis & Structure Review'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isUrdu ? 'اقساط میں تقسیم سے پہلے مرکزی کہانی، ذیلی کہانیوں، زمانی ترتیب، واقعات اور [UNKNOWN - NEEDS REVIEW] نشان زدہ نکات کا جائزہ لیں۔' : 'Review main plot, subplots, timeline, chronological events, and items marked [UNKNOWN - NEEDS REVIEW] before episode division'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!project.originalStory && !storyDraft) {
                  onNavigateSection('story-submit');
                  return;
                }
                onRequestAiJob('full_story_analysis', aiModelChoice, undefined, {
                  originalStory: project.originalStory || storyDraft,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isUrdu ? 'تجزیہ دوبارہ چلائیں' : 'Re-run Analysis'}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveReviewedAnalysis(true)}
              disabled={savingAnalysis}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 bg-slate-900 dark:bg-amber-400 rounded-lg hover:bg-slate-800"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savingAnalysis ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (isUrdu ? 'تجزیہ محفوظ اور منظور کریں' : 'Save & Approve Analysis')}
            </button>
          </div>
        </div>

        {analysisMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
            {analysisMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {isUrdu ? 'مرکزی کہانی کا خلاصہ (اصل کہانی کے مطابق)' : 'Main Plot Summary (Faithful to Original Story)'}
            </label>
            <textarea
              rows={4}
              dir="auto"
              value={analysis.mainPlot}
              onChange={(e) => setAnalysis((p) => ({ ...p, mainPlot: e.target.value }))}
              placeholder={isUrdu ? 'مرکزی کہانی کا خلاصہ لکھیں یا اس کا جائزہ لیں...' : 'Summarize or review the central plot...'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {isUrdu ? 'واقعات کی مدت اور ادوار' : 'Timeline Span & Eras'}
            </label>
            <textarea
              rows={4}
              dir="auto"
              value={analysis.timeline}
              onChange={(e) => setAnalysis((p) => ({ ...p, timeline: e.target.value }))}
              placeholder={isUrdu ? 'مثلاً لاہور اور مری میں خزاں 1998 سے بہار 2001 تک...' : 'e.g. Autumn 1998 to Spring 2001 across Lahore and Murree...'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Subplots */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'ذیلی کہانیاں (' : 'Subplots ('}{analysis.subplots?.length || 0})
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubplot}
                onChange={(e) => setNewSubplot(e.target.value)}
                placeholder={isUrdu ? 'ذیلی کہانی خود شامل کریں...' : 'Add subplot manually...'}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newSubplot.trim()) return;
                  setAnalysis((p) => ({ ...p, subplots: [...(p.subplots || []), newSubplot.trim()] }));
                  setNewSubplot('');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {isUrdu ? 'شامل کریں' : 'Add'}
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {(analysis.subplots || []).map((sp, i) => (
                <li key={i} className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 rounded-lg">
                  <span>{sp}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAnalysis((p) => ({
                        ...p,
                        subplots: (p.subplots || []).filter((_, idx) => idx !== i),
                      }))
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Unresolved / Needs Review */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'غیر حل شدہ کہانی کے پہلو / نامعلوم خصوصیات برائے تخلیق کار جائزہ (' : 'Unresolved Storylines / Unknown Traits for Creator Review ('}{analysis.unresolvedStorylines?.length || 0})
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newUnresolved}
                onChange={(e) => setNewUnresolved(e.target.value)}
                placeholder={isUrdu ? 'کوئی زیرِ بحث سوال یا نامکمل تفصیل درج کریں...' : 'Flag open question or missing detail...'}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newUnresolved.trim()) return;
                  setAnalysis((p) => ({
                    ...p,
                    unresolvedStorylines: [...(p.unresolvedStorylines || []), newUnresolved.trim()],
                  }));
                  setNewUnresolved('');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {isUrdu ? 'شامل کریں' : 'Add'}
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {(analysis.unresolvedStorylines || []).map((u, i) => (
                <li key={i} className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 rounded-lg">
                  <span>{u}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAnalysis((p) => ({
                        ...p,
                        unresolvedStorylines: (p.unresolvedStorylines || []).filter((_, idx) => idx !== i),
                      }))
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Chronological Events Table */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isUrdu ? 'کہانی کے زمانی ترتیب والے واقعات (' : 'Chronological Story Events ('}{analysis.events?.length || 0})
            </h3>
            <button
              type="button"
              onClick={handleAddTimelineEvent}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              {isUrdu ? 'واقعہ خود شامل کریں' : 'Add Event Manually'}
            </button>
          </div>
          {(analysis.events || []).length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              {isUrdu ? 'ابھی واقعات کا تجزیہ نہیں ہوا۔ اصل کہانی جمع کر کے مکمل تجزیہ چلائیں یا واقعات خود شامل کریں۔' : <>No events analyzed yet. Submit your original story and run &ldquo;Analyze Complete Story&rdquo;, or add timeline events manually.</>}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {(analysis.events || []).map((ev, idx) => (
                <div key={idx} className="p-4 bg-white dark:bg-slate-950/40 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                  <div className="md:col-span-1 font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                    #{ev.order}
                  </div>
                  <div className="md:col-span-3 space-y-1">
                    <input
                      type="text"
                      value={ev.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAnalysis((p) => ({
                          ...p,
                          events: p.events.map((item, i) => (i === idx ? { ...item, title: val } : item)),
                        }));
                      }}
                      className="w-full font-semibold bg-transparent border-b border-slate-200 dark:border-slate-700 py-0.5 text-slate-900 dark:text-slate-100"
                    />
                    <div className="text-[11px] text-slate-500">{ev.timeMarker} · {ev.locationName}</div>
                  </div>
                  <div className="md:col-span-7">
                    <textarea
                      rows={2}
                      dir="auto"
                      value={ev.summary}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAnalysis((p) => ({
                          ...p,
                          events: p.events.map((item, i) => (i === idx ? { ...item, summary: val } : item)),
                        }));
                      }}
                      className="w-full rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                  <div className="md:col-span-1 flex justify-end items-start">
                    <button
                      type="button"
                      onClick={() =>
                        setAnalysis((p) => ({
                          ...p,
                          events: p.events.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
