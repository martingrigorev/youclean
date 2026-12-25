import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  YouTubeLogo,
  YtBellIcon,
  YtCheckAllIcon,
  YtCloseIcon,
  YtMenuIcon,
  YtRefreshIcon,
  YtSearchIcon,
  YtSettingsIcon,
  YtSubscriptionsIcon,
} from './components/Icons';
import { api } from './api';
import { AdminPanel } from './components/AdminPanel';
import { AppsModal } from './components/AppsModal';
import { ChannelAvatar } from './components/ChannelAvatar';
import { Header } from './components/Header';
import { LoginPage } from './components/LoginPage';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Sidebar } from './components/Sidebar';
import { TvApp } from './components/tv/TvApp';
import { VideoCard } from './components/VideoCard';
import { WatchView } from './components/WatchView';
import {
  detectAndroidTvClient,
  getAppTarget,
  isWindowsDesktop,
  syncDesktopTheme,
  useOnlineStatus,
} from './hooks/usePWAInstall';
import { useI18n } from './i18n';
import type {
  AppSettings,
  Category,
  Channel,
  FeedResponse,
  ThemeMode,
  User,
  VideoItem,
  ViewMode,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  filterShorts: true,
  hideLive: true,
  blockedKeywords: '',
};

const THEME_STORAGE_KEY = 'cyt_theme';

function VideoGridSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6 sm:gap-y-8">
      {Array.from({ length: 8 }).map((_, idx) => (
        <div key={idx} className="yt-skeleton">
          <div className="w-full aspect-video rounded-none sm:rounded-xl bg-black/[0.08] dark:bg-white/[0.08]" />
          <div className="mt-2.5 px-3 sm:px-0 flex gap-3">
            <div className="w-9 h-9 rounded-full bg-black/[0.08] dark:bg-white/[0.08] shrink-0" />
            <div className="flex-1 space-y-2 pt-0.5">
              <div className="h-4 rounded bg-black/[0.08] dark:bg-white/[0.08] w-11/12" />
              <div className="h-3.5 rounded bg-black/[0.06] dark:bg-white/[0.06] w-2/3" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function YouTubeBootSkeleton() {
  const winDesktop = isWindowsDesktop();
  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] flex flex-col">
      <div className="yt-top-loader" aria-hidden="true" />
      <header
        className={`h-14 px-3 sm:px-4 flex items-center justify-between gap-4 shrink-0 ${
          winDesktop ? 'win-drag-region pr-[144px] sm:pr-[144px]' : ''
        }`}
      >
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="hidden md:flex w-10 h-10 items-center justify-center text-[#606060] dark:text-[#aaaaaa]">
            <YtMenuIcon className="w-6 h-6" />
          </div>
          <YouTubeLogo className="h-5" />
        </div>
        <div className="hidden sm:flex items-center w-full max-w-[560px] h-10 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.04]" />
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-black/[0.08] dark:bg-white/[0.08] yt-skeleton" />
        </div>
      </header>

      <div className="flex flex-1 min-w-0">
        <aside className="hidden md:flex flex-col gap-3 w-[72px] shrink-0 px-2 pt-3 items-center">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="w-10 h-10 rounded-xl bg-black/[0.06] dark:bg-white/[0.06] yt-skeleton" />
          ))}
        </aside>

        <main className="flex-1 min-w-0 px-0 sm:px-6 pt-3 pb-10">
          <div className="px-3 sm:px-0 mb-5 flex items-center gap-2 overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-8 rounded-lg bg-black/[0.07] dark:bg-white/[0.08] shrink-0 yt-skeleton"
                style={{ width: i === 0 ? 54 : 86 }}
              />
            ))}
          </div>
          <VideoGridSkeleton />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const { t, translateCategoryName, formatRelDate, pluralChannels } = useI18n();
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const appTarget = getAppTarget();
  const isMobileOnly = appTarget === 'mobile';
  const isAtvOnly = appTarget === 'atv';
  const showAppsButton = appTarget === 'web' || appTarget === 'desktop';

  const [categories, setCategories] = useState<Category[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [tvMode, setTvMode] = useState<boolean>(() =>
    isAtvOnly ? true : isMobileOnly ? false : detectAndroidTvClient()
  );
  const [appsOpen, setAppsOpen] = useState(false);
  const isOnline = useOnlineStatus();

  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [activeView, setActiveView] = useState<ViewMode>('home');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [watchingVideo, setWatchingVideo] = useState<VideoItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState('');

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 2600);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage failure
    }
    // Keep Windows native titlebar overlay blended with the active UI surface
    syncDesktopTheme(tvMode ? 'dark' : theme);
  }, [theme, tvMode]);

  const loadLibraryMeta = useCallback(async () => {
    const [catsRes, chRes] = await Promise.all([api.getCategories(), api.getChannels()]);
    setCategories(catsRes.categories);
    setChannels(chRes.channels);
  }, []);

  const fetchFeed = useCallback(
    async (opts?: {
      categoryId?: number | null;
      channelId?: string | null;
      forceRefresh?: boolean;
    }) => {
      setFeedLoading(true);
      setFeedError('');
      try {
        const data = await api.getFeed({
          categoryId: opts?.categoryId !== undefined ? opts.categoryId : selectedCategoryId,
          onlyChannelId: opts?.channelId !== undefined ? opts.channelId : selectedChannelId,
          forceRefresh: opts?.forceRefresh,
        });
        setFeed(data);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : t.feedLoadError);
      } finally {
        setFeedLoading(false);
      }
    },
    [selectedCategoryId, selectedChannelId]
  );

  // Boot auth check
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api.me();
        if (cancelled) return;
        setNeedsSetup(me.needsSetup);
        if (me.user) {
          setUser(me.user);
          if (me.settings) setSettings(me.settings);
          await loadLibraryMeta();
        }
      } catch {
        // stay on login
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadLibraryMeta]);

  // Load feed whenever authenticated user or active category/channel filter changes
  useEffect(() => {
    if (!user) return;
    fetchFeed({ categoryId: selectedCategoryId, channelId: selectedChannelId });
  }, [user?.id, selectedCategoryId, selectedChannelId]);

  const handleLogin = async (username: string, password: string) => {
    const res = await api.login(username, password);
    setUser(res.user);
    setNeedsSetup(false);
    setSettings(res.settings);
    setActiveView('home');
    setSelectedCategoryId(null);
    setSelectedChannelId(null);
    await loadLibraryMeta();
  };

  const handleBootstrapAdmin = async (username: string, password: string) => {
    const res = await api.bootstrapAdmin(username, password);
    setUser(res.user);
    setNeedsSetup(false);
    setSettings(res.settings);
    setActiveView('admin');
    await loadLibraryMeta();
    showNotice(t.noticeAdminCreated);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setFeed(null);
      setChannels([]);
      setCategories([]);
      setWatchingVideo(null);
      setActiveView('home');
      setSelectedCategoryId(null);
      setSelectedChannelId(null);
      setSearchQuery('');
    }
  };

  const handleNavigate = (
    view: ViewMode,
    opts?: { categoryId?: number | null; channelId?: string | null }
  ) => {
    if (view === 'admin' && user?.role !== 'admin') return;
    setWatchingVideo(null);
    setActiveView(view);
    if (opts?.categoryId !== undefined) setSelectedCategoryId(opts.categoryId);
    if (opts?.channelId !== undefined) setSelectedChannelId(opts.channelId);
    window.scrollTo({ top: 0 });
  };

  const handleWatch = async (video: VideoItem) => {
    setWatchingVideo(video);
    window.scrollTo({ top: 0 });
    if (video.isNew) {
      setFeed((prev) => {
        if (!prev) return prev;
        const videos = prev.videos.map((v) =>
          v.videoId === video.videoId ? { ...v, isNew: false, isSeen: true } : v
        );
        const channelUpdates = prev.channelUpdates.map((ch) =>
          ch.channelId === video.channelId && ch.newCount > 0
            ? { ...ch, newCount: ch.newCount - 1 }
            : ch
        );
        return {
          ...prev,
          videos,
          channelUpdates,
          newTotal: Math.max(0, prev.newTotal - 1),
        };
      });
      try {
        await api.markVideoSeen(video.videoId);
      } catch {
        // non-blocking
      }
    }
  };

  const handleAcknowledgeAll = async () => {
    try {
      await api.acknowledgeUpdates();
      setFeed((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          newTotal: 0,
          videos: prev.videos.map((v) => ({ ...v, isNew: false })),
          channelUpdates: prev.channelUpdates.map((c) => ({ ...c, newCount: 0 })),
        };
      });
      showNotice(t.noticeMarkedRead);
    } catch {
      showNotice(t.noticeStatusError);
    }
  };

  const handleAdminDataChanged = async () => {
    await loadLibraryMeta();
    await fetchFeed({ forceRefresh: false });
  };

  const filteredVideos = useMemo(() => {
    const raw = feed?.videos || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.channelTitle.toLowerCase().includes(q) ||
        v.categoryName.toLowerCase().includes(q)
    );
  }, [feed, searchQuery]);

  const newVideos = useMemo(() => filteredVideos.filter((v) => v.isNew), [filteredVideos]);
  const olderVideos = useMemo(() => filteredVideos.filter((v) => !v.isNew), [filteredVideos]);

  const channelsByCategory = useMemo(() => {
    const map = new Map<string, Channel[]>();
    const enabledChannels = channels.filter((c) => c.enabled);
    for (const ch of enabledChannels) {
      const key = ch.categoryName ? translateCategoryName(ch.categoryName) : t.noCategory;
      const list = map.get(key) || [];
      list.push(ch);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [channels, translateCategoryName, t.noCategory]);

  if (booting) {
    return <YouTubeBootSkeleton />;
  }

  // Strict Auth Gate: no anonymous browsing
  if (!user) {
    return (
      <LoginPage
        needsSetup={needsSetup}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onLogin={handleLogin}
        onBootstrapAdmin={handleBootstrapAdmin}
      />
    );
  }

  const enterTvMode = () => {
    if (isMobileOnly) return;
    setTvMode(true);
    setSelectedCategoryId(null);
    setSelectedChannelId(null);
    try {
      localStorage.setItem('cyt_ui_mode', 'tv');
    } catch {
      // ignore
    }
  };

  const exitTvMode = () => {
    if (isAtvOnly) return;
    setTvMode(false);
    try {
      localStorage.setItem('cyt_ui_mode', 'standard');
    } catch {
      // ignore
    }
  };

  const markVideoSeenOnly = (videoId: string) => {
    api.markVideoSeen(videoId).catch(() => {});
    setFeed((prev) =>
      prev
        ? {
            ...prev,
            videos: prev.videos.map((v) =>
              v.videoId === videoId ? { ...v, isSeen: true } : v
            ),
            newTotal: Math.max(
              0,
              prev.videos.filter((v) => v.videoId !== videoId && v.isNew && !v.isSeen).length
            ),
          }
        : prev
    );
  };

  if (isAtvOnly || (tvMode && !isMobileOnly)) {
    return (
      <TvApp
        user={user}
        categories={categories}
        channels={channels}
        feed={feed}
        feedLoading={feedLoading}
        allowExitToStandard={!isAtvOnly}
        onRefresh={() => fetchFeed({ categoryId: null, channelId: null, forceRefresh: true })}
        onMarkSeen={markVideoSeenOnly}
        onExitTvMode={exitTvMode}
        onLogout={handleLogout}
      />
    );
  }

  const isAdmin = user.role === 'admin';
  const enabledChannelCount = channels.filter((c) => c.enabled).length;

  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] flex flex-col">
      {feedLoading && <div className="yt-top-loader" aria-hidden="true" />}
      <Header
        user={user}
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (watchingVideo && val.trim()) {
            setWatchingVideo(null);
            setActiveView('home');
          }
        }}
        onSearchSubmit={() => {
          if (watchingVideo) setWatchingVideo(null);
          setActiveView('home');
        }}
        onToggleSidebar={() => setSidebarExpanded((v) => !v)}
        onLogoClick={() => {
          setSearchQuery('');
          handleNavigate('home', { categoryId: null, channelId: null });
        }}
        onOpenAdmin={() => handleNavigate('admin', { categoryId: null, channelId: null })}
        onOpenTvMode={enterTvMode}
        onOpenApps={() => setAppsOpen(true)}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        showTvToggle={!isMobileOnly}
        showAppsButton={showAppsButton}
      />

      <div className="flex flex-1 min-w-0">
        {!watchingVideo && (
          <Sidebar
            expanded={sidebarExpanded}
            isAdmin={isAdmin}
            activeView={activeView}
            selectedCategoryId={selectedCategoryId}
            selectedChannelId={selectedChannelId}
            categories={categories}
            channelUpdates={feed?.channelUpdates || []}
            newTotal={feed?.newTotal || 0}
            onNavigate={handleNavigate}
          />
        )}

        <main className="flex-1 min-w-0">
          {watchingVideo ? (
            <WatchView
              video={watchingVideo}
              queue={feed?.videos || []}
              onBack={() => setWatchingVideo(null)}
              onWatch={handleWatch}
              onSelectChannel={(chId) => handleNavigate('home', { categoryId: null, channelId: chId })}
            />
          ) : activeView === 'admin' && isAdmin ? (
            <AdminPanel
              currentUser={user}
              categories={categories}
              channels={channels}
              settings={settings}
              onDataChanged={handleAdminDataChanged}
              onSettingsChanged={(next) => {
                setSettings(next);
                fetchFeed({ forceRefresh: false });
              }}
              onNotice={showNotice}
            />
          ) : activeView === 'channels' ? (
            <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-5 pb-24 md:pb-12">
              <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-black/[0.08] dark:border-white/[0.1] mb-6">
                <div>
                  <h1 className="text-[22px] sm:text-[24px] font-bold">{t.channelsByCategoryTitle}</h1>
                  <p className="mt-1 text-[13px] text-[#606060] dark:text-[#aaaaaa] font-mono-tabular">
                    {enabledChannelCount} {pluralChannels(enabledChannelCount)}
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('admin')}
                    className="h-9 px-4 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[13px] font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <YtSettingsIcon className="w-5 h-5" />
                    <span>{t.configure}</span>
                  </button>
                )}
              </div>

              {channelsByCategory.length === 0 ? (
                <div className="py-16 text-center">
                  <YtSubscriptionsIcon className="w-12 h-12 mx-auto text-[#606060] dark:text-[#717171] mb-3" />
                  <p className="text-[15px] text-[#606060] dark:text-[#aaaaaa]">
                    {isAdmin ? t.noChannelsAdmin : t.noChannelsViewer}
                  </p>
                </div>
              ) : (
                <div className="space-y-8">
                  {channelsByCategory.map(([catName, catChannels]) => (
                    <section key={catName}>
                      <h2 className="text-[16px] font-bold mb-3">{catName}</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {catChannels.map((ch) => {
                          const upd = feed?.channelUpdates.find((u) => u.channelId === ch.channelId);
                          return (
                            <button
                              key={ch.channelId}
                              type="button"
                              onClick={() =>
                                handleNavigate('home', { categoryId: null, channelId: ch.channelId })
                              }
                              className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#181818] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] text-left cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="md" />
                                <div className="min-w-0">
                                  <div className="text-[14px] font-semibold truncate">{ch.title}</div>
                                  <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa] truncate font-mono-tabular">
                                    {upd?.latestPublishedAt
                                      ? `${t.updatedPrefix} ${formatRelDate(upd.latestPublishedAt)}`
                                      : ch.handle || t.channelFallback}
                                  </div>
                                </div>
                              </div>
                              {upd && upd.newCount > 0 && (
                                <span className="text-[12px] font-bold font-mono-tabular text-[#ff0033] shrink-0">
                                  +{upd.newCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'updates' ? (
            /* DEDICATED UPDATES VIEW */
            <div className="max-w-[1600px] mx-auto px-0 sm:px-6 py-4 sm:py-5 pb-24 md:pb-12">
              <div className="px-3 sm:px-0 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/[0.08] dark:border-white/[0.1] mb-5">
                <div className="flex items-center gap-3">
                  <YtBellIcon className="w-6 h-6 text-[#ff0033]" filled />
                  <div>
                    <h1 className="text-[20px] sm:text-[22px] font-bold">{t.freshUpdatesTitle}</h1>
                    <p className="text-[12.5px] text-[#606060] dark:text-[#aaaaaa] font-mono-tabular">
                      {feed?.newTotal ? t.newVideosCount(feed.newTotal) : t.allUpdatesSeen}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {feed && feed.newTotal > 0 && (
                    <button
                      type="button"
                      onClick={handleAcknowledgeAll}
                      className="h-9 px-3.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <YtCheckAllIcon className="w-5 h-5" />
                      <span>{t.markRead}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchFeed({ forceRefresh: true })}
                    disabled={feedLoading}
                    aria-label={t.refresh}
                    className="w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/[0.1] flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <YtRefreshIcon className={`w-5 h-5 ${feedLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {feed?.channelUpdates && feed.channelUpdates.length > 0 && (
                <div className="px-3 sm:px-0 mb-6 flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {feed.channelUpdates.slice(0, 14).map((ch) => (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() =>
                        handleNavigate('home', { categoryId: null, channelId: ch.channelId })
                      }
                      className="flex flex-col items-center gap-1.5 w-[72px] shrink-0 cursor-pointer group"
                    >
                      <span className={`relative rounded-full p-0.5 ${ch.newCount > 0 ? 'ring-2 ring-[#ff0033]' : ''}`}>
                        <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="lg" />
                        {ch.newCount > 0 && (
                          <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff0033] text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                            {ch.newCount}
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-center truncate w-full text-[#0f0f0f] dark:text-[#e5e5e5]">
                        {ch.title}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {feedLoading && !feed ? (
                <VideoGridSkeleton />
              ) : newVideos.length === 0 ? (
                <div className="px-4 py-16 text-center text-[#606060] dark:text-[#aaaaaa]">
                  <p className="text-[15px]">{t.noNewUpdates}</p>
                  <button
                    type="button"
                    onClick={() => handleNavigate('home', { categoryId: null, channelId: null })}
                    className="mt-4 h-9 px-4 rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#0f0f0f] dark:text-[#f1f1f1] text-[13px] font-medium cursor-pointer"
                  >
                    {t.goToAllVideos}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-0 sm:gap-x-4 gap-y-6 sm:gap-y-8">
                  {newVideos.map((v) => (
                    <VideoCard
                      key={v.videoId}
                      video={v}
                      onWatch={handleWatch}
                      onSelectChannel={(chId) =>
                        handleNavigate('home', { categoryId: null, channelId: chId })
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* HOME FEED — NEWEST UPDATES FIRST */
            <div className="max-w-[1800px] mx-auto px-0 sm:px-6 pb-24 md:pb-12">
              {/* Mobile Search Bar */}
              <div className="px-3 pt-2.5 sm:hidden">
                <div className="flex items-center h-10 rounded-full border border-[#cccccc] dark:border-[#303030] bg-white dark:bg-[#121212] px-3.5 gap-2">
                  <YtSearchIcon className="w-5 h-5 text-[#717171] shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full bg-transparent text-[14px] focus:outline-none"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')} className="text-[#717171]">
                      <YtCloseIcon className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Category chips row */}
              <div className="sticky top-14 z-30 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-sm py-2.5 px-3 sm:px-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(null);
                      setSelectedChannelId(null);
                    }}
                    className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      !selectedCategoryId && !selectedChannelId
                        ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                        : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                    }`}
                  >
                    {t.all}
                  </button>

                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedChannelId(null);
                        setSelectedCategoryId((curr) => (curr === cat.id ? null : cat.id));
                      }}
                      className={`h-8 px-3 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedCategoryId === cat.id
                          ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                          : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                      }`}
                    >
                      {translateCategoryName(cat.name)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => fetchFeed({ forceRefresh: true })}
                  disabled={feedLoading}
                  title={t.refreshFeedTitle}
                  aria-label={t.refreshFeedTitle}
                  className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center hover:bg-black/[0.08] dark:hover:bg-white/[0.12] cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <YtRefreshIcon className={`w-5 h-5 ${feedLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Active channel filter notice */}
              {selectedChannelId && (
                <div className="px-3 sm:px-0 mb-3 flex items-center gap-2 text-[13px]">
                  <span className="text-[#606060] dark:text-[#aaaaaa]">{t.channelFilterLabel}</span>
                  <span className="font-semibold">
                    {channels.find((c) => c.channelId === selectedChannelId)?.title || selectedChannelId}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedChannelId(null)}
                    className="ml-1 text-[#065fd4] dark:text-[#3ea6ff] hover:underline cursor-pointer"
                  >
                    {t.reset}
                  </button>
                </div>
              )}

              {/* Fresh channel updates strip (always shown first when videos exist) */}
              {!selectedChannelId && !searchQuery && feed && feed.channelUpdates.length > 0 && (
                <div className="px-3 sm:px-0 mb-5 flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
                  {feed.channelUpdates.slice(0, 12).map((ch) => (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() => setSelectedChannelId(ch.channelId)}
                      className="flex items-center gap-2 h-10 pl-1 pr-3 rounded-full bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer"
                    >
                      <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="sm" />
                      <span className="text-[13px] font-medium whitespace-nowrap">{ch.title}</span>
                      {ch.newCount > 0 && (
                        <span className="text-[11px] font-bold font-mono-tabular text-[#ff0033]">
                          +{ch.newCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {feedError && (
                <div className="mx-3 sm:mx-0 mb-5 p-4 rounded-xl border border-red-500/25 bg-red-500/5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[14px] text-red-700 dark:text-red-300">{feedError}</p>
                  <button
                    type="button"
                    onClick={() => fetchFeed({ forceRefresh: true })}
                    className="h-8 px-4 rounded-full bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] text-[12px] font-semibold cursor-pointer"
                  >
                    {t.retry}
                  </button>
                </div>
              )}

              {feedLoading && !feed ? (
                <VideoGridSkeleton />
              ) : enabledChannelCount === 0 ? (
                <div className="px-4 py-20 text-center flex flex-col items-center">
                  <YtSubscriptionsIcon className="w-12 h-12 text-[#606060] dark:text-[#717171] mb-4" />
                  <h2 className="text-[19px] font-bold">
                    {isAdmin ? t.fillChannelsTitle : t.emptyFeedTitle}
                  </h2>
                  <p className="mt-1.5 max-w-md text-[14px] text-[#606060] dark:text-[#aaaaaa]">
                    {isAdmin ? t.fillChannelsDesc : t.emptyFeedDesc}
                  </p>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('admin')}
                      className="mt-5 h-10 px-5 rounded-full bg-[#ff0033] hover:bg-[#e0002d] text-white text-[14px] font-semibold cursor-pointer"
                    >
                      {t.goToManage}
                    </button>
                  )}
                </div>
              ) : filteredVideos.length === 0 ? (
                <div className="px-4 py-16 text-center text-[#606060] dark:text-[#aaaaaa]">
                  <p className="text-[15px]">
                    {searchQuery ? t.searchNoResults : t.categoryEmptyAfterFilter}
                  </p>
                </div>
              ) : (
                <div className="space-y-8">
                  {/* Newest updates ALWAYS shown first */}
                  {newVideos.length > 0 && (
                    <section>
                      <div className="px-3 sm:px-0 mb-3 flex items-center justify-between gap-3">
                        <h2 className="text-[16px] font-bold flex items-center gap-2">
                          <span>{t.newUpdatesSection}</span>
                          <span className="text-[13px] font-mono-tabular font-semibold text-[#ff0033]">
                            {newVideos.length}
                          </span>
                        </h2>
                        <button
                          type="button"
                          onClick={handleAcknowledgeAll}
                          className="text-[12.5px] font-medium text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <YtCheckAllIcon className="w-5 h-5" />
                          <span>{t.markAllRead}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-0 sm:gap-x-4 gap-y-6 sm:gap-y-8">
                        {newVideos.map((video) => (
                          <VideoCard
                            key={video.videoId}
                            video={video}
                            onWatch={handleWatch}
                            onSelectChannel={(chId) => setSelectedChannelId(chId)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {olderVideos.length > 0 && (
                    <section>
                      {newVideos.length > 0 && (
                        <h2 className="px-3 sm:px-0 mb-3 text-[16px] font-bold text-[#606060] dark:text-[#aaaaaa]">
                          {t.earlierSection}
                        </h2>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-0 sm:gap-x-4 gap-y-6 sm:gap-y-8">
                        {olderVideos.map((video) => (
                          <VideoCard
                            key={video.videoId}
                            video={video}
                            onWatch={handleWatch}
                            onSelectChannel={(chId) => setSelectedChannelId(chId)}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {!watchingVideo && (
        <MobileBottomNav
          activeView={activeView}
          isAdmin={isAdmin}
          newTotal={feed?.newTotal || 0}
          onNavigate={(v) => handleNavigate(v, { categoryId: null, channelId: null })}
        />
      )}

      {showAppsButton && (
        <AppsModal
          open={appsOpen}
          onClose={() => setAppsOpen(false)}
          onOpenTvMode={enterTvMode}
        />
      )}

      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-50 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-[12.5px] font-medium shadow-lg">
          {t.offlineNotice}
        </div>
      )}

      {notice && (
        <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#212121] text-white text-[13px] font-medium shadow-xl border border-white/10 whitespace-nowrap">
          {notice}
        </div>
      )}
    </div>
  );
}
