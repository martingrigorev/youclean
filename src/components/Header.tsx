import { useEffect, useRef, useState } from 'react';
import { Download, Globe, MonitorSmartphone, Tv } from 'lucide-react';
import { isWindowsDesktop, usePWAInstall } from '../hooks/usePWAInstall';
import { LANG_OPTIONS, useI18n } from '../i18n';
import type { ThemeMode, User } from '../types';
import {
  YouTubeLogo,
  YtCloseIcon,
  YtLogoutIcon,
  YtMenuIcon,
  YtMoonIcon,
  YtSearchIcon,
  YtSettingsIcon,
  YtSunIcon,
} from './Icons';

interface HeaderProps {
  user: User;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onSearchSubmit: () => void;
  onToggleSidebar: () => void;
  onLogoClick: () => void;
  onOpenAdmin: () => void;
  onOpenTvMode: () => void;
  onOpenApps: () => void;
  onLogout: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  showTvToggle?: boolean;
  showAppsButton?: boolean;
}

export function Header({
  user,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onToggleSidebar,
  onLogoClick,
  onOpenAdmin,
  onOpenTvMode,
  onOpenApps,
  onLogout,
  theme,
  onToggleTheme,
  showTvToggle = true,
  showAppsButton = true,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { lang, setLang, t } = useI18n();
  const winDesktop = isWindowsDesktop();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  return (
    <header
      className={`sticky top-0 z-40 h-14 bg-white dark:bg-[#0f0f0f] border-b border-black/[0.06] dark:border-white/[0.07] px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-6 ${
        winDesktop ? 'win-drag-region pr-[144px] sm:pr-[144px]' : 'bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-sm'
      }`}
    >
      {/* Left: Hamburger + Authentic Vector YouTube Logo */}
      <div className={`flex items-center gap-1 sm:gap-3 shrink-0 ${winDesktop ? 'win-no-drag' : ''}`}>
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={t.menuAria}
          className="hidden md:flex w-10 h-10 rounded-full items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors cursor-pointer shrink-0"
        >
          <YtMenuIcon className="w-6 h-6" />
        </button>

        <button
          type="button"
          onClick={onLogoClick}
          aria-label={t.homeAria}
          className="flex items-center pl-1 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#ff0033] rounded"
        >
          <YouTubeLogo className="h-[20px]" />
        </button>
      </div>

      {/* Center: Authentic YouTube search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit();
        }}
        className={`flex-1 max-w-[600px] hidden sm:flex items-center ${winDesktop ? 'win-no-drag' : ''}`}
      >
        <div className="flex flex-1 items-center h-10 rounded-l-full border border-[#cccccc] dark:border-[#303030] bg-white dark:bg-[#121212] pl-4 pr-2 focus-within:border-[#1c62b9] dark:focus-within:border-[#3ea6ff] transition-colors">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full bg-transparent text-[15px] text-[#0f0f0f] dark:text-[#f1f1f1] placeholder:text-[#717171] dark:placeholder:text-[#888888] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label={t.clear}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
            >
              <YtCloseIcon className="w-5 h-5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          aria-label={t.searchAria}
          className="h-10 w-16 rounded-r-full border border-l-0 border-[#cccccc] dark:border-[#303030] bg-[#f8f8f8] dark:bg-[#222222] hover:bg-[#efefef] dark:hover:bg-[#303030] flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors cursor-pointer shrink-0"
        >
          <YtSearchIcon className="w-6 h-6" />
        </button>
      </form>

      {/* Right: Admin button (admin only) + Theme + Profile */}
      <div className={`flex items-center gap-1 sm:gap-2 shrink-0 ${winDesktop ? 'win-no-drag' : ''}`}>
        {user.role === 'admin' && (
          <button
            type="button"
            onClick={onOpenAdmin}
            aria-label={t.manage}
            className="hidden sm:flex h-9 px-3.5 rounded-full bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] text-[13px] font-medium items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <YtSettingsIcon className="w-5 h-5 shrink-0" />
            <span className="hidden lg:inline">{t.manage}</span>
          </button>
        )}

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => {
              install().catch(() => {});
            }}
            aria-label={t.installApp}
            title={t.installApp}
            className="hidden sm:flex h-9 px-3 rounded-full bg-[#ff0033] hover:bg-[#e0002d] text-white text-[13px] font-medium items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline">{t.installApp}</span>
          </button>
        )}

        {showTvToggle && (
          <button
            type="button"
            onClick={onOpenTvMode}
            aria-label={t.tvMode}
            title={t.tvModeTitle}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors cursor-pointer shrink-0"
          >
            <Tv className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? t.lightTheme : t.darkTheme}
          className="w-10 h-10 rounded-full flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] transition-colors cursor-pointer shrink-0"
        >
          {theme === 'dark' ? <YtSunIcon className="w-5 h-5" /> : <YtMoonIcon className="w-5 h-5" />}
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={t.profileAria}
            className="w-8 h-8 rounded-full bg-[#ff0033] text-white text-[13px] font-bold flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity shrink-0"
          >
            {user.username.charAt(0).toUpperCase()}
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-[#282828] border border-black/[0.08] dark:border-white/[0.1] shadow-xl py-2 z-50">
              <div className="px-4 py-2.5 border-b border-black/[0.07] dark:border-white/[0.1]">
                <p className="text-[14px] font-semibold truncate">{user.username}</p>
                <p className="text-[12px] text-[#606060] dark:text-[#aaaaaa]">
                  {user.role === 'admin' ? t.roleAdmin : t.roleViewer}
                </p>
              </div>
              <div className="px-4 py-2.5 border-b border-black/[0.07] dark:border-white/[0.1] flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[13px] text-[#606060] dark:text-[#cccccc]">
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>{lang.toUpperCase()}</span>
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]">
                  {LANG_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLang(opt.code)}
                      className={`h-6 px-2 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        lang === opt.code
                          ? 'bg-white dark:bg-[#141414] text-[#0f0f0f] dark:text-[#f1f1f1] shadow-xs'
                          : 'text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {showTvToggle && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenTvMode();
                  }}
                  className="w-full px-4 py-2.5 text-left text-[14px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center gap-3 cursor-pointer"
                >
                  <Tv className="w-5 h-5 shrink-0" />
                  <span>{t.tvMode}</span>
                </button>
              )}
              {showAppsButton && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenApps();
                  }}
                  className="w-full px-4 py-2.5 text-left text-[14px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center gap-3 cursor-pointer"
                >
                  <MonitorSmartphone className="w-5 h-5 shrink-0" />
                  <span>{t.appsAndBuilds}</span>
                </button>
              )}
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="w-full px-4 py-2.5 text-left text-[14px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center gap-3 cursor-pointer"
                >
                  <YtSettingsIcon className="w-5 h-5 shrink-0" />
                  <span>{t.manage}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="w-full px-4 py-2.5 text-left text-[14px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center gap-3 cursor-pointer"
              >
                <YtLogoutIcon className="w-5 h-5 shrink-0" />
                <span>{t.logout}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
