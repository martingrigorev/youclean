import { useState } from 'react';
import { Check, Copy, Download, Monitor, Smartphone, Tv } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n';
import { YtCloseIcon } from './Icons';

interface AppsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenTvMode: () => void;
}

function CopySnippet({ id, code, copiedId, onCopy }: {
  id: string;
  code: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  return (
    <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-black/[0.05] dark:bg-black/45 border border-black/[0.06] dark:border-white/[0.08] p-2.5">
      <code className="flex-1 text-[11.5px] leading-[1.45] font-mono text-[#0f0f0f] dark:text-[#d8d8d8] break-all whitespace-pre-wrap">
        {code}
      </code>
      <button
        type="button"
        onClick={() => onCopy(id, code)}
        aria-label="Скопировать команду"
        className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] cursor-pointer"
      >
        {copiedId === id ? (
          <Check className="w-3.5 h-3.5 text-emerald-500" />
        ) : (
          <Copy className="w-3.5 h-3.5 text-[#606060] dark:text-[#aaaaaa]" />
        )}
      </button>
    </div>
  );
}

export function AppsModal({ open, onClose, onOpenTvMode }: AppsModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ВАШ_СЕРВЕР';

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const winCmd = `npm i -D electron electron-builder && VITE_API_BASE_URL="${origin}" npm run win:build`;
  const androidCmd = `npm i @capacitor/core @capacitor/cli @capacitor/android && VITE_API_BASE_URL="${origin}" npm run android_mobile:init`;
  const tvCmd = `npm i @capacitor/core @capacitor/cli @capacitor/android && VITE_API_BASE_URL="${origin}" npm run android_atv:init`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1a1a1a] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div>
            <h2 className="text-[20px] font-bold">{t.appsModalTitle}</h2>
            <p className="mt-1 text-[13px] text-[#606060] dark:text-[#aaaaaa]">
              {t.appsModalDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/[0.07] dark:hover:bg-white/[0.1] cursor-pointer shrink-0"
          >
            <YtCloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          {/* Android TV Live Mode + Standalone _atv APK */}
          <div className="rounded-xl bg-[#f7f7f7] dark:bg-[#232323] border border-black/[0.06] dark:border-white/[0.08] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#ff0033]/12 text-[#ff0033] flex items-center justify-center shrink-0">
                  <Tv className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold">{t.androidAtvTitle}</h3>
                  <p className="text-[12.5px] text-[#606060] dark:text-[#aaaaaa]">
                    {t.androidAtvDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTvMode();
                }}
                className="h-9 px-4 rounded-full bg-[#ff0033] hover:bg-[#e0002d] text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap"
              >
                {t.openTvMode}
              </button>
            </div>
            <CopySnippet id="tv" code={tvCmd} copiedId={copiedId} onCopy={copyText} />
          </div>

          {/* Instant PWA Install */}
          {!isInstalled && (isInstallable || isIOS) && (
            <div className="rounded-xl bg-[#f7f7f7] dark:bg-[#232323] border border-black/[0.06] dark:border-white/[0.08] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-black/[0.07] dark:bg-white/[0.1] flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold">{t.pwaTitle}</h3>
                    <p className="text-[12.5px] text-[#606060] dark:text-[#aaaaaa]">
                      {isIOS ? t.pwaIosDesc : t.pwaOtherDesc}
                    </p>
                  </div>
                </div>
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={() => {
                      install().catch(() => {});
                    }}
                    className="h-9 px-4 rounded-full bg-[#0f0f0f] dark:bg-white text-white dark:text-[#0f0f0f] text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {t.installBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowIosGuide((v) => !v)}
                    className="h-9 px-4 rounded-full bg-[#0f0f0f] dark:bg-white text-white dark:text-[#0f0f0f] text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {t.howToInstall}
                  </button>
                )}
              </div>
              {showIosGuide && isIOS && (
                <p className="mt-2.5 text-[12.5px] text-[#606060] dark:text-[#cccccc]">
                  {t.iosSteps}
                </p>
              )}
            </div>
          )}

          {/* Android Smartphone APK */}
          <div className="rounded-xl bg-[#f7f7f7] dark:bg-[#232323] border border-black/[0.06] dark:border-white/[0.08] p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/[0.07] dark:bg-white/[0.1] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold">{t.androidMobileTitle}</h3>
                <p className="text-[12.5px] text-[#606060] dark:text-[#aaaaaa]">
                  {t.androidMobileDesc}
                </p>
              </div>
            </div>
            <CopySnippet id="android" code={androidCmd} copiedId={copiedId} onCopy={copyText} />
          </div>

          {/* Windows Electron EXE */}
          <div className="rounded-xl bg-[#f7f7f7] dark:bg-[#232323] border border-black/[0.06] dark:border-white/[0.08] p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/[0.07] dark:bg-white/[0.1] flex items-center justify-center shrink-0">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold">{t.windowsTitle}</h3>
                <p className="text-[12.5px] text-[#606060] dark:text-[#aaaaaa]">
                  {t.windowsDesc}
                </p>
              </div>
            </div>
            <CopySnippet id="win" code={winCmd} copiedId={copiedId} onCopy={copyText} />
          </div>
        </div>
      </div>
    </div>
  );
}
