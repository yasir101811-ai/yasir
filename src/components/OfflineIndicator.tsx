import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { StudioLang } from '../i18n/translations';

interface OfflineIndicatorProps {
  lang: StudioLang;
}

const OFFLINE_MESSAGES: Record<StudioLang, string> = {
  en: 'Internet connection lost. Reconnect to continue using online features.',
  ur: 'انٹرنیٹ کنکشن منقطع ہے۔ آن لائن سہولیات استعمال کرنے کے لیے دوبارہ کنیکٹ کریں۔',
};

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      lang={lang}
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-sm"
    >
      <WifiOff aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span>{OFFLINE_MESSAGES[lang]}</span>
    </div>
  );
};
