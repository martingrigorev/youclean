import { useEffect, useState } from 'react';

export type AppTarget = 'web' | 'mobile' | 'atv' | 'desktop';

interface CleanYtDesktopBridge {
  platform: string;
  isDesktop: boolean;
  setTheme?: (theme: 'dark' | 'light') => void;
}

declare global {
  interface Window {
    cleanYtDesktop?: CleanYtDesktopBridge;
  }
}

export function getAppTarget(): AppTarget {
  const raw = (import.meta.env?.VITE_APP_TARGET as string | undefined)?.trim().toLowerCase();
  if (raw === 'mobile' || raw === 'atv' || raw === 'desktop') return raw;
  return 'web';
}

export function isWindowsDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.cleanYtDesktop?.isDesktop && window.cleanYtDesktop.platform === 'win32');
}

export function syncDesktopTheme(theme: 'dark' | 'light'): void {
  if (typeof window === 'undefined') return;
  try {
    window.cleanYtDesktop?.setTheme?.(theme);
  } catch {
    // ignore non-desktop environments
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      Boolean(window.cleanYtDesktop?.isDesktop);
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function detectAndroidTvClient(): boolean {
  const target = getAppTarget();
  // Strict locked builds: mobile APK never enters TV mode; ATV APK always runs TV mode
  if (target === 'mobile') return false;
  if (target === 'atv') return true;

  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (mode === 'tv') return true;
  if (mode === 'desktop' || mode === 'mobile') return false;

  const stored = window.localStorage.getItem('cyt_ui_mode');
  if (stored === 'tv') return true;
  if (stored === 'standard') return false;

  const ua = window.navigator.userAgent || '';
  return /Android.*TV|BRAVIA|AFT[A-Z]|SmartTV|GoogleTV|Shield|MIBOX|Leanback|CleanYTTV/i.test(ua);
}
