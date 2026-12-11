export type StudioLang = 'en' | 'ur';

export interface StudioTranslations {
  appName: string;
  freeModeActive: string;
  noBillingNote: string;
  signInGoogle: string;
  signOut: string;
  newProject: string;
  sections: {
    dashboard: string;
    dramas: string;
    storySubmit: string;
    storyAnalysis: string;
    storyBible: string;
    characters: string;
    identityStudio: string;
    voiceStudio: string;
    episodes: string;
    scenes: string;
    videoProd: string;
    voiceProd: string;
    jobs: string;
    files: string;
    downloads: string;
    providers: string;
    freeMode: string;
    diagnostics: string;
    settings: string;
  };
  groups: {
    overview: string;
    story: string;
    identity: string;
    production: string;
    delivery: string;
    system: string;
  };
  common: {
    save: string;
    saving: string;
    cancel: string;
    download: string;
    deleteLabel: string;
    archive: string;
    restore: string;
    duplicate: string;
    rename: string;
    unavailableFreeMode: string;
    noVideoProvider: string;
  };
}

export const TRANSLATIONS: Record<StudioLang, StudioTranslations> = {
  en: {
    appName: 'Dastaan Studio',
    freeModeActive: 'Free Mode Active',
    noBillingNote: 'No Paid API Keys / No Billing Required',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign out',
    newProject: 'New Drama',
    sections: {
      dashboard: '1. Dashboard',
      dramas: '2. My Dramas',
      storySubmit: '3. Story Submission',
      storyAnalysis: '4. Story Analysis',
      storyBible: '5. Story Bible',
      characters: '6. Character Library',
      identityStudio: '7. Identity Studio',
      voiceStudio: '8. Voice Studio',
      episodes: '9. Episodes',
      scenes: '10. Scene & Shot Planner',
      videoProd: '11. Video Production',
      voiceProd: '12. Voice-over Production',
      jobs: '13. Production Jobs',
      files: '14. File Manager',
      downloads: '15. Downloads',
      providers: '16. Provider Settings',
      freeMode: '17. Free Mode Status',
      diagnostics: '18. Diagnostics',
      settings: '19. Application Settings',
    },
    groups: {
      overview: 'Workspace',
      story: 'Story & Analysis',
      identity: 'Bible & Continuity',
      production: 'Episodes & Media',
      delivery: 'Jobs & Files',
      system: 'System & Health',
    },
    common: {
      save: 'Save Changes',
      saving: 'Saving...',
      cancel: 'Cancel',
      download: 'Download',
      deleteLabel: 'Delete',
      archive: 'Archive',
      restore: 'Restore',
      duplicate: 'Duplicate',
      rename: 'Rename',
      unavailableFreeMode: 'This feature is unavailable in Free Mode.',
      noVideoProvider: 'Video generation is currently unavailable because no working video provider is connected.',
    },
  },
  ur: {
    appName: 'داستان اسٹوڈیو',
    freeModeActive: 'فری موڈ فعال ہے',
    noBillingNote: 'کوئی ادائیگی یا بلنگ درکار نہیں',
    signInGoogle: 'گوگل کے ساتھ سائن ان کریں',
    signOut: 'سائن آؤٹ',
    newProject: 'نیا ڈرامہ',
    sections: {
      dashboard: '1. ڈیش بورڈ',
      dramas: '2. میرے ڈرامے',
      storySubmit: '3. کہانی جمع کروائیں',
      storyAnalysis: '4. کہانی کا تجزیہ',
      storyBible: '5. اسٹوری بائبل',
      characters: '6. کردار لائبریری',
      identityStudio: '7. شناخت اسٹوڈیو',
      voiceStudio: '8. آواز اسٹوڈیو',
      episodes: '9. اقساط',
      scenes: '10. سین اور شاٹ پلانر',
      videoProd: '11. ویڈیو پروڈکشن',
      voiceProd: '12. وائس اوور پروڈکشن',
      jobs: '13. پروڈکشن جابز',
      files: '14. فائل مینیجر',
      downloads: '15. ڈاؤن لوڈز',
      providers: '16. پرووائیڈر سیٹنگز',
      freeMode: '17. فری موڈ اسٹیٹس',
      diagnostics: '18. تشخیص (Diagnostics)',
      settings: '19. ایپ سیٹنگز',
    },
    groups: {
      overview: 'ورک اسپیس',
      story: 'کہانی اور تجزیہ',
      identity: 'بائبل اور تسلسل',
      production: 'اقساط اور میڈیا',
      delivery: 'جابز اور فائلیں',
      system: 'سسٹم اور صحت',
    },
    common: {
      save: 'محفوظ کریں',
      saving: 'محفوظ ہو رہا ہے...',
      cancel: 'منسوخ کریں',
      download: 'ڈاؤن لوڈ',
      deleteLabel: 'حذف کریں',
      archive: 'آرکائیو',
      restore: 'بحال کریں',
      duplicate: 'کاپی بنائیں',
      rename: 'نام بدلیں',
      unavailableFreeMode: 'یہ فیچر فری موڈ میں دستیاب نہیں ہے۔',
      noVideoProvider: 'فی الحال کوئی ویڈیو پرووائیڈر منسلک نہ ہونے کی وجہ سے ویڈیو جنریشن دستیاب نہیں ہے۔',
    },
  },
};
