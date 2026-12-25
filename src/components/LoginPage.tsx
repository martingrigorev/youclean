import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { isWindowsDesktop } from '../hooks/usePWAInstall';
import { LANG_OPTIONS, useI18n } from '../i18n';
import type { ThemeMode } from '../types';
import { YouTubeLogo, YtEyeIcon, YtEyeOffIcon, YtMoonIcon, YtSunIcon } from './Icons';

interface LoginPageProps {
  needsSetup: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onBootstrapAdmin: (username: string, password: string) => Promise<void>;
}

export function LoginPage({
  needsSetup,
  theme,
  onToggleTheme,
  onLogin,
  onBootstrapAdmin,
}: LoginPageProps) {
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const winDesktop = isWindowsDesktop();
  const { lang, setLang, t } = useI18n();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (needsSetup) {
        await onBootstrapAdmin(username.trim(), password);
      } else {
        await onLogin(username.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.loginError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f9f9f9] dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] flex flex-col">
      <div
        className={`h-14 px-4 sm:px-6 flex items-center justify-between ${
          winDesktop ? 'win-drag-region pr-[144px] sm:pr-[144px] bg-white dark:bg-[#0f0f0f] border-b border-black/[0.06] dark:border-white/[0.07]' : ''
        }`}
      >
        <YouTubeLogo className="h-[22px]" />
        <div className={`flex items-center gap-2 ${winDesktop ? 'win-no-drag' : ''}`}>
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                className={`h-7 px-2.5 rounded-md text-[12px] font-semibold cursor-pointer transition-colors ${
                  lang === opt.code
                    ? 'bg-white dark:bg-[#2c2c2c] text-[#0f0f0f] dark:text-[#f1f1f1]'
                    : 'text-[#606060] dark:text-[#aaaaaa]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={t.toggleThemeAria}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/[0.07] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
          >
            {theme === 'dark' ? <YtSunIcon className="w-5 h-5" /> : <YtMoonIcon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-[400px] rounded-2xl bg-white dark:bg-[#1a1a1a] border border-black/[0.08] dark:border-white/[0.08] p-7 sm:p-8">
          <div className="mb-3">
            <YouTubeLogo className="h-[24px]" />
          </div>

          <h1 className="text-[22px] font-bold tracking-tight mb-1.5">
            {needsSetup ? t.loginSetupTitle : t.loginTitle}
          </h1>

          <p className="text-[14px] leading-[1.5] text-[#606060] dark:text-[#aaaaaa] mb-6">
            {needsSetup ? t.loginSetupDesc : t.loginDesc}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-[13px] font-medium mb-1.5"
              >
                {t.loginLabel}
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                minLength={3}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.loginPlaceholder}
                className="w-full h-11 px-4 rounded-xl border border-[#cccccc] dark:border-[#363636] bg-white dark:bg-[#121212] text-[15px] placeholder:text-[#717171] dark:placeholder:text-[#777777] focus:outline-none focus:border-[#065fd4] dark:focus:border-[#3ea6ff]"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[13px] font-medium mb-1.5"
              >
                {t.passwordLabel}
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  required
                  minLength={6}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? t.passwordPlaceholderSetup : t.passwordPlaceholder}
                  className="w-full h-11 pl-4 pr-11 rounded-xl border border-[#cccccc] dark:border-[#363636] bg-white dark:bg-[#121212] text-[15px] placeholder:text-[#717171] dark:placeholder:text-[#777777] focus:outline-none focus:border-[#065fd4] dark:focus:border-[#3ea6ff]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#606060] dark:text-[#aaaaaa] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                >
                  {showPassword ? <YtEyeOffIcon className="w-5 h-5" /> : <YtEyeIcon className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && <div className="text-[13px] text-red-600 dark:text-red-400">{error}</div>}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-full bg-[#ff0033] hover:bg-[#e0002d] disabled:opacity-60 text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{needsSetup ? t.createAdminBtn : t.signInBtn}</span>
            </button>
          </form>

          {!needsSetup && (
            <p className="mt-5 text-[12px] text-center text-[#606060] dark:text-[#888888]">
              {t.loginFooterNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
