import React, { useEffect, useState } from 'react';
import { processCharacterVoiceSample } from '../lib/voiceAudioProcessor';

interface Props {
  lang: 'en' | 'ur';
  initialPitchSemitones: number;
  initialSpeed: number;
  onSaveSettings: (pitchSemitones: number, playbackRate: number) => Promise<void>;
  settingsLocked?: boolean;
}

export const VoiceAudioSampleTester: React.FC<Props> = ({
  lang,
  initialPitchSemitones,
  initialSpeed,
  onSaveSettings,
  settingsLocked = false,
}) => {
  const isUrdu = lang === 'ur';
  const [file, setFile] = useState<File | null>(null);
  const [pitch, setPitch] = useState(Math.max(-4, Math.min(4, initialPitchSemitones)));
  const [speed, setSpeed] = useState(Math.max(0.88, Math.min(1.08, initialSpeed)));
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [error, setError] = useState('');
  const [resultUrl, setResultUrl] = useState('');

  useEffect(() => () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
  }, [resultUrl]);

  useEffect(() => {
    setPitch(Math.max(-4, Math.min(4, initialPitchSemitones)));
    setSpeed(Math.max(0.88, Math.min(1.08, initialSpeed)));
    setSettingsSaved(false);
  }, [initialPitchSemitones, initialSpeed]);

  const process = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const output = await processCharacterVoiceSample(file, {
        pitchShift: pitch * 0.058,
        speed,
      });
      setResultUrl(URL.createObjectURL(output));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Audio processing failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3">
      <div className="font-medium text-slate-800 dark:text-slate-200">
        {isUrdu ? 'آواز کی عملی آزمائش اور پچ ایڈیٹر' : 'Voice audio test & pitch editor'}
      </div>
      <p className="text-[11px] text-slate-500">
        {isUrdu
          ? 'اپنی تیار شدہ مکالمے کی آڈیو منتخب کریں۔ پچ اور رفتار اسی براؤزر میں تبدیل ہوں گی؛ فائل سرور پر اپ لوڈ نہیں ہوتی۔'
          : 'Choose a generated dialogue audio file. Pitch and pace are processed in this browser; the file is not uploaded.'}
      </p>
      <input
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg"
        onChange={(event) => {
          setFile(event.target.files?.[0] || null);
          setError('');
        }}
        className="block w-full text-xs text-slate-600 dark:text-slate-300"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs text-slate-700 dark:text-slate-300">
          {isUrdu ? 'پچ' : 'Pitch'}: {pitch > 0 ? '+' : ''}{pitch} {isUrdu ? 'سیمی ٹون' : 'semitones'}
          <input type="range" min="-4" max="4" step="1" value={pitch} disabled={settingsLocked} onChange={(event) => { setPitch(Number(event.target.value)); setSettingsSaved(false); }} className="block w-full mt-1" />
        </label>
        <label className="text-xs text-slate-700 dark:text-slate-300">
          {isUrdu ? 'رفتار' : 'Speed'}: {speed.toFixed(2)}x
          <input type="range" min="0.88" max="1.08" step="0.01" value={speed} disabled={settingsLocked} onChange={(event) => { setSpeed(Number(event.target.value)); setSettingsSaved(false); }} className="block w-full mt-1" />
        </label>
      </div>
      <button
        type="button"
        disabled={savingSettings || settingsLocked}
        onClick={async () => {
          setSavingSettings(true);
          setError('');
          try {
            await onSaveSettings(pitch, speed);
            setSettingsSaved(true);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not save voice settings.');
          } finally {
            setSavingSettings(false);
          }
        }}
        className="mr-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-medium disabled:opacity-50"
      >
        {savingSettings ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : settingsSaved ? (isUrdu ? 'سیٹنگز محفوظ ہیں' : 'Settings saved') : (isUrdu ? 'کردار کی آواز محفوظ کریں' : 'Save character voice')}
      </button>
      <button
        type="button"
        disabled={!file || busy}
        onClick={() => void process()}
        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 text-xs font-medium disabled:opacity-50"
      >
        {busy ? (isUrdu ? 'آڈیو پروسیس ہو رہی ہے...' : 'Processing audio...') : (isUrdu ? 'آواز تیار کریں' : 'Process voice sample')}
      </button>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      {resultUrl && (
        <div className="space-y-2">
          <audio controls src={resultUrl} className="w-full" />
          <a href={resultUrl} download="character-voice-processed.wav" className="text-xs underline text-blue-700 dark:text-blue-300">
            {isUrdu ? 'پروسیس شدہ WAV محفوظ کریں' : 'Download processed WAV'}
          </a>
        </div>
      )}
    </div>
  );
};
