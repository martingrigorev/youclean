import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, Channel, FeedResponse, User, VideoItem } from '../../types';
import { ChannelAvatar } from '../ChannelAvatar';
import {
  YouTubeLogo,
  YtBellIcon,
  YtHomeIcon,
  YtLogoutIcon,
  YtSearchIcon,
  YtSubscriptionsIcon,
} from '../Icons';
import { TvPlayer } from './TvPlayer';
import { isWindowsDesktop, syncDesktopTheme } from '../../hooks/usePWAInstall';
import { useI18n } from '../../i18n';

type TvSection = 'search' | 'home' | 'updates' | 'channels';
type FocusZone = 'rail' | 'content';

interface TvShelf {
  id: string;
  title: string;
  videos: VideoItem[];
}

interface TvAppProps {
  user: User;
  categories: Category[];
  channels: Channel[];
  feed: FeedResponse | null;
  feedLoading: boolean;
  allowExitToStandard?: boolean;
  onRefresh: () => void;
  onMarkSeen: (videoId: string) => void;
  onExitTvMode: () => void;
  onLogout: () => void;
}

const RU_KEYS = [
  ['а', 'б', 'в', 'г', 'д', 'е', 'ё'],
  ['ж', 'з', 'и', 'й', 'к', 'л', 'м'],
  ['н', 'о', 'п', 'р', 'с', 'т', 'у'],
  ['ф', 'х', 'ц', 'ч', 'ш', 'щ', 'ы'],
  ['э', 'ю', 'я', 'ь', 'ъ', ' ', '⌫'],
];

const EN_KEYS = [
  ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  ['h', 'i', 'j', 'k', 'l', 'm', 'n'],
  ['o', 'p', 'q', 'r', 's', 't', 'u'],
  ['v', 'w', 'x', 'y', 'z', ' ', '⌫'],
  ['0', '1', '2', '3', '4', '5', '6'],
];

export function TvApp({
  user,
  categories,
  channels,
  feed,
  feedLoading,
  allowExitToStandard = true,
  onRefresh,
  onMarkSeen,
  onExitTvMode,
  onLogout,
}: TvAppProps) {
  const { lang, t, translateCategoryName, formatRelDate, pluralChannels } = useI18n();
  const railItems = useMemo(() => {
    const base: Array<{ id: TvSection | 'exit' | 'logout'; label: string }> = [
      { id: 'search', label: t.tvSearch },
      { id: 'home', label: t.tvHome },
      { id: 'updates', label: t.tvUpdates },
      { id: 'channels', label: t.tvChannels },
      { id: 'exit', label: t.tvExit },
      { id: 'logout', label: t.tvLogout },
    ];
    return allowExitToStandard ? base : base.filter((item) => item.id !== 'exit');
  }, [allowExitToStandard, t]);
  const winDesktop = isWindowsDesktop();
  const [section, setSection] = useState<TvSection>('home');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [focusZone, setFocusZone] = useState<FocusZone>('content');
  const [railIdx, setRailIdx] = useState(1); // Главная
  const [shelfRow, setShelfRow] = useState(0);
  const [shelfCol, setShelfCol] = useState(0);

  // TV Search with D-Pad on-screen keyboard
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLang, setSearchLang] = useState<'ru' | 'en'>('ru');
  const [kbRow, setKbRow] = useState(0);
  const [kbCol, setKbCol] = useState(0);
  const [searchArea, setSearchArea] = useState<'kb' | 'results'>('kb');
  const [resultIdx, setResultIdx] = useState(0);

  const [watching, setWatching] = useState<VideoItem | null>(null);
  const [clock, setClock] = useState('');
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());

  useEffect(() => {
    syncDesktopTheme('dark');
    const updateClock = () => {
      const now = new Date();
      setClock(
        now.toLocaleTimeString(lang === 'ru' ? 'ru-RU' : lang === 'es' ? 'es-ES' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(id);
  }, [lang]);

  const enabledChannels = useMemo(
    () => channels.filter((c) => c.enabled),
    [channels]
  );

  const allVideos = useMemo(() => feed?.videos || [], [feed]);

  const newVideos = useMemo(
    () => allVideos.filter((v) => v.isNew && !v.isSeen),
    [allVideos]
  );

  const shelves = useMemo<TvShelf[]>(() => {
    if (selectedChannelId) {
      const ch = enabledChannels.find((c) => c.channelId === selectedChannelId);
      const vids = allVideos.filter((v) => v.channelId === selectedChannelId);
      return [
        {
          id: `ch-${selectedChannelId}`,
          title: ch?.title || 'Канал',
          videos: vids,
        },
      ];
    }

    if (section === 'updates') {
      return [
        {
          id: 'updates-fresh',
          title: newVideos.length > 0 ? t.tvFreshUpdatesCount(newVideos.length) : t.tvNoNewVideos,
          videos: newVideos.length > 0 ? newVideos : allVideos.slice(0, 12),
        },
      ];
    }

    const list: TvShelf[] = [];
    if (newVideos.length > 0) {
      list.push({
        id: 'fresh',
        title: t.freshUpdatesTitle,
        videos: newVideos.slice(0, 16),
      });
    }
    if (allVideos.length > 0) {
      list.push({
        id: 'all',
        title: t.tvAllLatest,
        videos: allVideos.slice(0, 20),
      });
    }
    for (const cat of categories) {
      const vids = allVideos.filter((v) => v.categoryId === cat.id);
      if (vids.length > 0) {
        list.push({
          id: `cat-${cat.id}`,
          title: translateCategoryName(cat.name),
          videos: vids.slice(0, 16),
        });
      }
    }
    return list;
  }, [allVideos, categories, enabledChannels, newVideos, section, selectedChannelId, t, translateCategoryName]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allVideos.slice(0, 12);
    return allVideos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.channelTitle.toLowerCase().includes(q) ||
        v.categoryName.toLowerCase().includes(q)
    );
  }, [allVideos, searchQuery]);

  const activeShelf = shelves[Math.min(shelfRow, Math.max(0, shelves.length - 1))];
  const focusedVideo: VideoItem | null = useMemo(() => {
    if (section === 'search') return searchResults[resultIdx] || null;
    if (section === 'channels' && !selectedChannelId) return null;
    return activeShelf?.videos[Math.min(shelfCol, Math.max(0, (activeShelf?.videos.length || 1) - 1))] || allVideos[0] || null;
  }, [activeShelf, allVideos, resultIdx, searchResults, section, selectedChannelId, shelfCol]);

  // Smoothly scroll focused card into view like Android TV Leanback
  useEffect(() => {
    if (watching || focusZone !== 'content') return;
    let key = '';
    if (section === 'home' || section === 'updates' || (section === 'channels' && selectedChannelId)) {
      key = `shelf-${shelfRow}-${shelfCol}`;
    } else if (section === 'channels') {
      key = `ch-grid-${shelfCol}`;
    } else if (section === 'search' && searchArea === 'results') {
      key = `res-${resultIdx}`;
    }
    if (!key) return;
    const el = cardRefs.current.get(key);
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [focusZone, resultIdx, searchArea, section, selectedChannelId, shelfCol, shelfRow, watching]);

  const openVideo = useCallback(
    (video: VideoItem) => {
      onMarkSeen(video.videoId);
      setWatching(video);
    },
    [onMarkSeen]
  );

  const watchQueue = useMemo(() => {
    if (section === 'search') return searchResults;
    if (selectedChannelId) return allVideos.filter((v) => v.channelId === selectedChannelId);
    if (section === 'updates' && newVideos.length > 0) return newVideos;
    return allVideos;
  }, [allVideos, newVideos, searchResults, section, selectedChannelId]);

  const kbRows = searchLang === 'ru' ? RU_KEYS : EN_KEYS;

  // Main Android TV D-Pad remote navigation controller
  useEffect(() => {
    if (watching) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      // Let native typing work if user uses a physical/Bluetooth keyboard inside search
      const activeTag = (document.activeElement as HTMLElement)?.tagName;
      if (activeTag === 'INPUT') {
        if (key === 'Escape' || key === 'ArrowDown') {
          (document.activeElement as HTMLElement).blur();
        }
        return;
      }

      if (key === 'Escape' || key === 'Backspace' || key === 'BrowserBack') {
        e.preventDefault();
        if (selectedChannelId) {
          setSelectedChannelId(null);
          setShelfRow(0);
          setShelfCol(0);
          return;
        }
        if (focusZone === 'content') {
          setFocusZone('rail');
        }
        return;
      }

      // 1) Navigation inside Left Icon Rail
      if (focusZone === 'rail') {
        if (key === 'ArrowUp') {
          e.preventDefault();
          setRailIdx((i) => Math.max(0, i - 1));
        } else if (key === 'ArrowDown') {
          e.preventDefault();
          setRailIdx((i) => Math.min(railItems.length - 1, i + 1));
        } else if (key === 'ArrowRight' || key === 'Enter') {
          e.preventDefault();
          const item = railItems[Math.min(railIdx, railItems.length - 1)];
          if (item.id === 'exit') {
            if (allowExitToStandard) onExitTvMode();
          } else if (item.id === 'logout') {
            onLogout();
          } else {
            setSection(item.id);
            setSelectedChannelId(null);
            setShelfRow(0);
            setShelfCol(0);
            setFocusZone('content');
            if (item.id === 'search') setSearchArea('kb');
          }
        }
        return;
      }

      // 2) Navigation inside TV Search screen (Virtual Keyboard ↔ Results Grid)
      if (section === 'search') {
        if (searchArea === 'kb') {
          const rowLen = kbRows[kbRow].length;
          if (key === 'ArrowUp') {
            e.preventDefault();
            setKbRow((r) => Math.max(0, r - 1));
          } else if (key === 'ArrowDown') {
            e.preventDefault();
            setKbRow((r) => Math.min(kbRows.length - 1, r + 1));
          } else if (key === 'ArrowLeft') {
            e.preventDefault();
            if (kbCol === 0) setFocusZone('rail');
            else setKbCol((c) => c - 1);
          } else if (key === 'ArrowRight') {
            e.preventDefault();
            if (kbCol >= rowLen - 1) {
              setSearchArea('results');
              setResultIdx(0);
            } else {
              setKbCol((c) => c + 1);
            }
          } else if (key === 'Enter') {
            e.preventDefault();
            const ch = kbRows[kbRow][kbCol];
            if (ch === '⌫') setSearchQuery((q) => q.slice(0, -1));
            else setSearchQuery((q) => q + ch);
          }
        } else {
          const cols = 3;
          if (key === 'ArrowLeft') {
            e.preventDefault();
            if (resultIdx % cols === 0) setSearchArea('kb');
            else setResultIdx((i) => Math.max(0, i - 1));
          } else if (key === 'ArrowRight') {
            e.preventDefault();
            setResultIdx((i) => Math.min(Math.max(0, searchResults.length - 1), i + 1));
          } else if (key === 'ArrowUp') {
            e.preventDefault();
            setResultIdx((i) => Math.max(0, i - cols));
          } else if (key === 'ArrowDown') {
            e.preventDefault();
            setResultIdx((i) => Math.min(Math.max(0, searchResults.length - 1), i + cols));
          } else if (key === 'Enter') {
            e.preventDefault();
            const vid = searchResults[resultIdx];
            if (vid) openVideo(vid);
          }
        }
        return;
      }

      // 3) Navigation inside Channels Grid
      if (section === 'channels' && !selectedChannelId) {
        const cols = 4;
        const max = Math.max(0, enabledChannels.length - 1);
        if (key === 'ArrowLeft') {
          e.preventDefault();
          if (shelfCol % cols === 0) setFocusZone('rail');
          else setShelfCol((c) => Math.max(0, c - 1));
        } else if (key === 'ArrowRight') {
          e.preventDefault();
          setShelfCol((c) => Math.min(max, c + 1));
        } else if (key === 'ArrowUp') {
          e.preventDefault();
          setShelfCol((c) => Math.max(0, c - cols));
        } else if (key === 'ArrowDown') {
          e.preventDefault();
          setShelfCol((c) => Math.min(max, c + cols));
        } else if (key === 'Enter') {
          e.preventDefault();
          const ch = enabledChannels[shelfCol];
          if (ch) {
            setSelectedChannelId(ch.channelId);
            setShelfRow(0);
            setShelfCol(0);
          }
        }
        return;
      }

      // 4) Navigation inside Home / Updates / Channel Shelves
      if (key === 'ArrowLeft') {
        e.preventDefault();
        if (shelfCol === 0) setFocusZone('rail');
        else setShelfCol((c) => c - 1);
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        const maxCol = Math.max(0, (activeShelf?.videos.length || 1) - 1);
        setShelfCol((c) => Math.min(maxCol, c + 1));
      } else if (key === 'ArrowUp') {
        e.preventDefault();
        if (shelfRow > 0) {
          setShelfRow((r) => r - 1);
          setShelfCol(0);
        }
      } else if (key === 'ArrowDown') {
        e.preventDefault();
        if (shelfRow < shelves.length - 1) {
          setShelfRow((r) => r + 1);
          setShelfCol(0);
        }
      } else if (key === 'Enter') {
        e.preventDefault();
        const vid = activeShelf?.videos[shelfCol];
        if (vid) openVideo(vid);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeShelf,
    enabledChannels,
    focusZone,
    kbCol,
    kbRow,
    kbRows,
    allowExitToStandard,
    onExitTvMode,
    onLogout,
    openVideo,
    railIdx,
    railItems,
    resultIdx,
    searchArea,
    searchResults,
    section,
    selectedChannelId,
    shelfCol,
    shelfRow,
    shelves.length,
    watching,
  ]);

  if (watching) {
    const idx = watchQueue.findIndex((v) => v.videoId === watching.videoId);
    const prevVid = idx > 0 ? watchQueue[idx - 1] : undefined;
    const nextVid = idx >= 0 && idx < watchQueue.length - 1 ? watchQueue[idx + 1] : undefined;
    return (
      <TvPlayer
        video={watching}
        onBack={() => setWatching(null)}
        onPrev={prevVid ? () => openVideo(prevVid) : undefined}
        onNext={nextVid ? () => openVideo(nextVid) : undefined}
      />
    );
  }

  const railExpanded = focusZone === 'rail';

  const renderRailIcon = (id: string, active: boolean) => {
    switch (id) {
      case 'search':
        return <YtSearchIcon className="w-7 h-7 shrink-0" />;
      case 'home':
        return <YtHomeIcon className="w-7 h-7 shrink-0" filled={active} />;
      case 'updates':
        return (
          <span className="relative shrink-0">
            <YtBellIcon className="w-7 h-7" filled={active} />
            {newVideos.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#ff0033]" />
            )}
          </span>
        );
      case 'channels':
        return <YtSubscriptionsIcon className="w-7 h-7 shrink-0" filled={active} />;
      case 'logout':
        return <YtLogoutIcon className="w-7 h-7 shrink-0" />;
      default:
        return (
          <svg className="w-7 h-7 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            <path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v10h14V7H5z" />
          </svg>
        );
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0f0f0f] text-[#f1f1f1] flex overflow-hidden select-none">
      {winDesktop && (
        <div
          className="fixed top-0 left-0 right-[144px] h-8 z-50 win-drag-region"
          aria-hidden="true"
        />
      )}
      {feedLoading && <div className="yt-top-loader" aria-hidden="true" />}

      {/* Authentic YouTube for Android TV collapsible left icon rail */}
      <aside
        className={`relative z-30 h-full shrink-0 flex flex-col py-7 transition-[width] duration-200 ease-out ${
          railExpanded
            ? 'w-[260px] bg-[#0f0f0f]/95 border-r border-white/10 shadow-2xl px-4'
            : 'w-[84px] bg-[#0f0f0f] items-center'
        }`}
      >
        <div className={`mb-10 flex items-center ${railExpanded ? 'px-3' : 'justify-center'}`}>
          {railExpanded ? (
            <YouTubeLogo className="h-[24px]" />
          ) : (
            <svg viewBox="0 0 28.57 20" className="h-6 w-auto">
              <path
                fill="#FF0033"
                d="M27.973 3.123A3.578 3.578 0 0 0 25.447.597C23.22 0 14.285 0 14.285 0S5.35 0 3.123.597A3.578 3.578 0 0 0 .597 3.123C0 5.35 0 10 0 10s0 4.65.597 6.877a3.578 3.578 0 0 0 2.526 2.526C5.35 20 14.285 20 14.285 20s8.935 0 11.162-.597a3.578 3.578 0 0 0 2.526-2.526C28.57 14.65 28.57 10 28.57 10s0-4.65-.597-6.877z"
              />
              <path fill="#FFFFFF" d="M11.425 14.285 18.848 10l-7.423-4.285v8.57z" />
            </svg>
          )}
        </div>

        <nav className="flex-1 flex flex-col gap-2 w-full">
          {railItems.map((item, idx) => {
            const focused = railExpanded && railIdx === idx;
            const isActive = item.id === section && !selectedChannelId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'exit') {
                    if (allowExitToStandard) onExitTvMode();
                  } else if (item.id === 'logout') onLogout();
                  else {
                    setSection(item.id);
                    setSelectedChannelId(null);
                    setShelfRow(0);
                    setShelfCol(0);
                    setFocusZone('content');
                  }
                }}
                onMouseEnter={() => {
                  setFocusZone('rail');
                  setRailIdx(idx);
                }}
                className={`h-14 rounded-xl flex items-center gap-4 transition-all duration-150 cursor-pointer ${
                  railExpanded ? 'px-3.5 justify-start' : 'w-14 mx-auto justify-center'
                } ${
                  focused
                    ? 'bg-white text-[#0f0f0f] font-bold scale-[1.03]'
                    : isActive
                      ? 'bg-white/14 text-white font-semibold'
                      : 'text-[#aaaaaa] hover:text-white'
                }`}
              >
                {renderRailIcon(item.id, isActive)}
                {railExpanded && (
                  <span className="text-[18px] whitespace-nowrap">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className={`pt-4 text-[14px] text-[#888888] ${railExpanded ? 'px-3' : 'text-center'}`}>
          {railExpanded ? `${user.username} · ${clock}` : clock}
        </div>
      </aside>

      {/* Main 10-foot Android TV viewport */}
      <main className="relative flex-1 h-full overflow-y-auto overflow-x-hidden">
        {/* === SEARCH VIEW (Virtual D-Pad Keyboard + Live Grid) === */}
        {section === 'search' ? (
          <div className="p-10 xl:p-12 flex flex-col lg:flex-row gap-10 h-full">
            <div className="w-full lg:w-[440px] shrink-0">
              <h1 className="text-[30px] font-bold mb-5">{t.tvSearch}</h1>
              <div className="h-14 px-5 rounded-xl bg-white/10 border border-white/15 flex items-center text-[22px] mb-4">
                <span className={searchQuery ? 'text-white' : 'text-white/40'}>
                  {searchQuery || t.tvSearchPlaceholder}
                </span>
              </div>

              <div className="flex gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setSearchLang((l) => (l === 'ru' ? 'en' : 'ru'))}
                  className="h-10 px-4 rounded-lg bg-white/12 text-[15px] font-semibold cursor-pointer hover:bg-white/20"
                >
                  {t.tvLangPrefix}: {searchLang.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="h-10 px-4 rounded-lg bg-white/12 text-[15px] font-semibold cursor-pointer hover:bg-white/20"
                >
                  {t.tvClear}
                </button>
              </div>

              <div className="space-y-2">
                {kbRows.map((row, rIdx) => (
                  <div key={rIdx} className="grid grid-cols-7 gap-2">
                    {row.map((ch, cIdx) => {
                      const focused =
                        focusZone === 'content' && searchArea === 'kb' && kbRow === rIdx && kbCol === cIdx;
                      return (
                        <button
                          key={`${rIdx}-${cIdx}`}
                          type="button"
                          onClick={() => {
                            if (ch === '⌫') setSearchQuery((q) => q.slice(0, -1));
                            else setSearchQuery((q) => q + ch);
                          }}
                          className={`h-12 rounded-lg text-[20px] font-semibold uppercase flex items-center justify-center transition-all cursor-pointer ${
                            focused
                              ? 'bg-white text-[#0f0f0f] scale-105 ring-2 ring-white'
                              : 'bg-white/10 text-white hover:bg-white/20'
                          }`}
                        >
                          {ch === ' ' ? '␣' : ch}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-[20px] font-semibold text-white/80 mb-5">
                {searchQuery ? t.tvFound(searchResults.length) : t.tvRecentVideos}
              </div>
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-6 pb-12">
                {searchResults.map((vid, idx) => {
                  const focused = focusZone === 'content' && searchArea === 'results' && resultIdx === idx;
                  return (
                    <button
                      key={vid.videoId}
                      ref={(el) => {
                        if (el) cardRefs.current.set(`res-${idx}`, el);
                      }}
                      type="button"
                      onClick={() => openVideo(vid)}
                      className={`text-left rounded-xl transition-all duration-150 cursor-pointer ${
                        focused ? 'scale-[1.04]' : ''
                      }`}
                    >
                      <div
                        className={`aspect-video rounded-xl overflow-hidden bg-white/10 ${
                          focused ? 'ring-[3px] ring-white shadow-2xl' : ''
                        }`}
                      >
                        <img src={vid.thumbnailUrl} alt={vid.title} className="w-full h-full object-cover" />
                      </div>
                      <p className="mt-2.5 text-[16px] font-semibold line-clamp-2 leading-snug">
                        {vid.title}
                      </p>
                      <p className="mt-1 text-[14px] text-[#aaaaaa] truncate">{vid.channelTitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : section === 'channels' && !selectedChannelId ? (
          /* === CHANNELS GRID === */
          <div className="p-10 xl:p-12">
            <h1 className="text-[32px] font-bold mb-2">{t.tvChannels}</h1>
            <p className="text-[17px] text-[#aaaaaa] mb-8">
              {enabledChannels.length} {pluralChannels(enabledChannels.length)}
            </p>
            {enabledChannels.length === 0 ? (
              <p className="text-[20px] text-[#aaaaaa]">{t.tvNoChannelsViewer}</p>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                {enabledChannels.map((ch, idx) => {
                  const focused = focusZone === 'content' && shelfCol === idx;
                  return (
                    <button
                      key={ch.channelId}
                      ref={(el) => {
                        if (el) cardRefs.current.set(`ch-grid-${idx}`, el);
                      }}
                      type="button"
                      onClick={() => {
                        setSelectedChannelId(ch.channelId);
                        setShelfRow(0);
                        setShelfCol(0);
                      }}
                      className={`p-6 rounded-2xl bg-[#181818] flex flex-col items-center text-center transition-all duration-150 cursor-pointer ${
                        focused ? 'scale-[1.05] ring-[3px] ring-white bg-[#242424] shadow-2xl' : 'hover:bg-[#222222]'
                      }`}
                    >
                      <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="lg" />
                      <span className="mt-4 text-[18px] font-bold line-clamp-1">{ch.title}</span>
                      {ch.categoryName && (
                        <span className="mt-1 text-[14px] text-[#aaaaaa]">{translateCategoryName(ch.categoryName)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* === HOME / UPDATES / CHANNEL SHELVES WITH AUTHENTIC HERO PREVIEW === */
          <div className="pb-16">
            {/* Hero Featured Banner (like YouTube Android TV preview backdrop) */}
            {focusedVideo ? (
              <div className="relative h-[44vh] min-h-[300px] max-h-[440px] w-full overflow-hidden">
                <img
                  src={focusedVideo.thumbnailUrl}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-65 transition-opacity duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0f0f0f] via-[#0f0f0f]/80 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f0f] via-[#0f0f0f]/30 to-transparent" />

                <div className="relative z-10 h-full flex flex-col justify-end px-10 xl:px-12 pb-8 max-w-[780px]">
                  <div className="flex items-center gap-3 mb-3">
                    {focusedVideo.isNew && !focusedVideo.isSeen && (
                      <span className="px-2.5 py-0.5 rounded bg-[#ff0033] text-white text-[12px] font-bold uppercase tracking-wider">
                        {t.newBadge}
                      </span>
                    )}
                    <span className="text-[16px] text-white/80 font-medium">
                      {[
                        focusedVideo.channelTitle,
                        focusedVideo.categoryName ? translateCategoryName(focusedVideo.categoryName) : '',
                        formatRelDate(focusedVideo.publishedAt),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <h1 className="text-[32px] xl:text-[40px] font-extrabold leading-[1.15] line-clamp-2">
                    {focusedVideo.title}
                  </h1>
                  {focusedVideo.description && (
                    <p className="mt-3 text-[16px] text-white/75 line-clamp-2 leading-relaxed">
                      {focusedVideo.description}
                    </p>
                  )}
                  <div className="mt-5 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => openVideo(focusedVideo)}
                      className="h-12 px-7 rounded-full bg-white text-[#0f0f0f] text-[16px] font-bold flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                    >
                      <span>{t.tvWatch}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onRefresh}
                      className="h-12 px-5 rounded-full bg-white/14 text-white text-[15px] font-semibold cursor-pointer hover:bg-white/22"
                    >
                      {t.tvRefresh}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="px-10 xl:px-12 pt-14 pb-8">
                <h1 className="text-[34px] font-bold">{t.tvEmptyTitle}</h1>
                <p className="mt-2 text-[18px] text-[#aaaaaa]">
                  {feedLoading
                    ? t.tvLoadingVideos
                    : allowExitToStandard
                      ? t.tvNoChannelsAdmin
                      : t.tvNoChannelsViewer}
                </p>
              </div>
            )}

            {/* Horizontal Shelves */}
            <div className="space-y-9 px-10 xl:px-12 mt-2">
              {shelves.map((shelf, rIdx) => (
                <section key={shelf.id}>
                  <h2
                    className={`text-[21px] font-bold mb-4 transition-colors ${
                      focusZone === 'content' && shelfRow === rIdx ? 'text-white' : 'text-white/70'
                    }`}
                  >
                    {shelf.title}
                  </h2>
                  <div className="flex gap-5 overflow-x-auto no-scrollbar pb-4 pt-1 px-1 -mx-1">
                    {shelf.videos.map((vid, cIdx) => {
                      const focused =
                        focusZone === 'content' && shelfRow === rIdx && shelfCol === cIdx;
                      return (
                        <button
                          key={vid.videoId}
                          ref={(el) => {
                            if (el) cardRefs.current.set(`shelf-${rIdx}-${cIdx}`, el);
                          }}
                          type="button"
                          onClick={() => openVideo(vid)}
                          onMouseEnter={() => {
                            setFocusZone('content');
                            setShelfRow(rIdx);
                            setShelfCol(cIdx);
                          }}
                          className={`w-[290px] xl:w-[320px] shrink-0 text-left transition-transform duration-150 cursor-pointer ${
                            focused ? 'scale-[1.05]' : ''
                          }`}
                        >
                          <div
                            className={`relative aspect-video rounded-xl overflow-hidden bg-white/10 transition-all ${
                              focused ? 'ring-[3px] ring-white shadow-2xl' : 'opacity-90'
                            }`}
                          >
                            <img
                              src={vid.thumbnailUrl}
                              alt={vid.title}
                              className="w-full h-full object-cover"
                            />
                            {vid.isNew && !vid.isSeen && (
                              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#ff0033] text-white text-[11px] font-bold uppercase">
                                {t.newBadge}
                              </span>
                            )}
                          </div>
                          <div className="mt-2.5 flex gap-3 items-start">
                            <ChannelAvatar src={vid.channelAvatarUrl} name={vid.channelTitle} size="sm" />
                            <div className="min-w-0">
                              <p
                                className={`text-[16px] leading-snug line-clamp-2 ${
                                  focused ? 'font-bold text-white' : 'font-medium text-white/90'
                                }`}
                              >
                                {vid.title}
                              </p>
                              <p className="mt-1 text-[13.5px] text-[#aaaaaa] truncate">
                                {vid.channelTitle} · {formatRelDate(vid.publishedAt)}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
