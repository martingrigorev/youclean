import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CaptionCue, SubtitleMode, SubtitleSize } from '../types';
import {
  YtCaptionsIcon,
  YtFullscreenExitIcon,
  YtFullscreenIcon,
  YtNextIcon,
  YtPauseIcon,
  YtPlayIcon,
  YtPrevIcon,
  YtSettingsIcon,
  YtTheaterIcon,
  YtVoiceIcon,
  YtVolumeHighIcon,
  YtVolumeLowIcon,
  YtVolumeMuteIcon,
} from './Icons';

interface YTPlayerInstance {
  destroy: () => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  getVolume: () => number;
  setVolume: (vol: number) => void;
  isMuted: () => boolean;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate: () => number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface YouTubePlayerProps {
  videoId: string;
  theater: boolean;
  onToggleTheater: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  cues: CaptionCue[];
  translations: Record<number, string>;
  subtitleMode: SubtitleMode;
  onSubtitleModeChange: (mode: SubtitleMode) => void;
  subtitleSize: SubtitleSize;
  onSubtitleSizeChange: (size: SubtitleSize) => void;
  voiceoverEnabled: boolean;
  onToggleVoiceover: () => void;
  translating: boolean;
  onTimeUpdate?: (currentTime: number) => void;
  seekRequest?: { time: number; seq: number } | null;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function YouTubePlayer({
  videoId,
  theater,
  onToggleTheater,
  onNext,
  onPrev,
  cues,
  translations,
  subtitleMode,
  onSubtitleModeChange,
  subtitleSize,
  onSubtitleSizeChange,
  voiceoverEnabled,
  onToggleVoiceover,
  translating,
  onTimeUpdate,
  seekRequest,
}: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const lastSpokenCueRef = useRef<number>(-1);
  const userBaseVolumeRef = useRef<number>(100);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(100);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<'main' | 'speed' | 'subs' | 'size'>('main');
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [volDragging, setVolDragging] = useState(false);
  const [volFocused, setVolFocused] = useState(false);
  const volTrackRef = useRef<HTMLDivElement>(null);
  const [flashIcon, setFlashIcon] = useState<'play' | 'pause' | 'back' | 'fwd' | null>(null);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (!settingsOpen && playing) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, [playing, settingsOpen]);

  const showFlash = useCallback((kind: 'play' | 'pause' | 'back' | 'fwd') => {
    setFlashIcon(kind);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashIcon(null), 550);
  }, []);

  // Initialize official YouTube IFrame Player API with native chrome hidden
  useEffect(() => {
    let disposed = false;
    setReady(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    lastSpokenCueRef.current = -1;

    loadYouTubeIframeApi().then(() => {
      if (disposed || !mountRef.current || !window.YT?.Player) return;
      mountRef.current.innerHTML = '';
      const host = document.createElement('div');
      mountRef.current.appendChild(host);

      const player = new window.YT.Player(host, {
        videoId,
        playerVars: {
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          autoplay: 1,
        },
        events: {
          onReady: (e) => {
            if (disposed) return;
            playerRef.current = e.target;
            setReady(true);
            setDuration(e.target.getDuration() || 0);
            const v = e.target.getVolume();
            setVolume(v);
            userBaseVolumeRef.current = v || 100;
            setMuted(e.target.isMuted());
          },
          onStateChange: (e) => {
            if (disposed) return;
            // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
            if (e.data === 1) {
              setPlaying(true);
              setBuffering(false);
            } else if (e.data === 2) {
              setPlaying(false);
              setBuffering(false);
              setControlsVisible(true);
              window.speechSynthesis?.cancel();
            } else if (e.data === 3) {
              setBuffering(true);
            } else if (e.data === 0) {
              setPlaying(false);
              setBuffering(false);
              setControlsVisible(true);
              window.speechSynthesis?.cancel();
            }
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      disposed = true;
      window.speechSynthesis?.cancel();
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore destroy error
      }
      playerRef.current = null;
    };
  }, [videoId]);

  // Poll playback progress smoothly
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || dragging) return;
      try {
        const t = p.getCurrentTime() || 0;
        const d = p.getDuration() || 0;
        const f = p.getVideoLoadedFraction() || 0;
        setCurrentTime(t);
        if (d > 0) setDuration(d);
        setBuffered(Math.min(1, Math.max(0, f)));
        onTimeUpdate?.(t);
      } catch {
        // player transitioning
      }
    }, 180);
    return () => window.clearInterval(id);
  }, [ready, dragging, onTimeUpdate]);

  // External seek requests (e.g., clicking a transcript line)
  useEffect(() => {
    if (!seekRequest || !playerRef.current) return;
    playerRef.current.seekTo(seekRequest.time, true);
    setCurrentTime(seekRequest.time);
    lastSpokenCueRef.current = -1;
    window.speechSynthesis?.cancel();
  }, [seekRequest?.seq]);

  // Duck original volume slightly when Russian TTS voiceover is active
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ready) return;
    if (voiceoverEnabled) {
      userBaseVolumeRef.current = volume > 25 ? volume : userBaseVolumeRef.current;
      p.setVolume(Math.min(20, userBaseVolumeRef.current));
    } else {
      p.setVolume(userBaseVolumeRef.current);
      window.speechSynthesis?.cancel();
    }
  }, [voiceoverEnabled, ready]);

  // Auto-hide controls management
  useEffect(() => {
    if (!playing || settingsOpen) {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    } else {
      scheduleHide();
    }
  }, [playing, settingsOpen, scheduleHide]);

  // Track fullscreen changes
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (playing) {
      p.pauseVideo();
      showFlash('pause');
    } else {
      p.playVideo();
      showFlash('play');
    }
  }, [playing, showFlash]);

  const seekBy = useCallback(
    (delta: number) => {
      const p = playerRef.current;
      if (!p) return;
      const target = Math.max(0, Math.min(duration || 99999, (p.getCurrentTime() || 0) + delta));
      p.seekTo(target, true);
      setCurrentTime(target);
      lastSpokenCueRef.current = -1;
      window.speechSynthesis?.cancel();
      showFlash(delta < 0 ? 'back' : 'fwd');
      scheduleHide();
    },
    [duration, showFlash, scheduleHide]
  );

  const toggleMute = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (muted || volume === 0) {
      const restore = volume > 0 ? volume : userBaseVolumeRef.current > 0 ? userBaseVolumeRef.current : 100;
      p.unMute();
      p.setVolume(restore);
      setVolume(restore);
      setMuted(false);
    } else {
      userBaseVolumeRef.current = volume;
      p.mute();
      setMuted(true);
    }
  }, [muted, volume]);

  const handleVolumeChange = useCallback(
    (rawVal: number) => {
      const p = playerRef.current;
      const val = Math.round(Math.min(100, Math.max(0, rawVal)));
      setVolume(val);
      if (val > 0) userBaseVolumeRef.current = val;
      if (!p) return;
      p.setVolume(val);
      if (val === 0) {
        p.mute();
        setMuted(true);
      } else if (muted) {
        p.unMute();
        setMuted(false);
      }
    },
    [muted]
  );

  const setVolumeFromClientX = useCallback(
    (clientX: number) => {
      const track = volTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      handleVolumeChange(ratio * 100);
    },
    [handleVolumeChange]
  );

  const effectiveVolume = muted ? 0 : volume;
  const volExpanded = volDragging || volFocused;

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Full YouTube keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          break;
        case 'j':
          e.preventDefault();
          seekBy(-10);
          break;
        case 'l':
          e.preventDefault();
          seekBy(10);
          break;
        case 'arrowleft':
          e.preventDefault();
          seekBy(-5);
          break;
        case 'arrowright':
          e.preventDefault();
          seekBy(5);
          break;
        case 'm':
          e.preventDefault();
          toggleMute();
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 't':
          e.preventDefault();
          onToggleTheater();
          break;
        case 'c':
          e.preventDefault();
          onSubtitleModeChange(subtitleMode === 'off' ? 'ru' : 'off');
          break;
        default:
          if (/^[0-9]$/.test(e.key) && duration > 0 && playerRef.current) {
            e.preventDefault();
            const frac = Number(e.key) / 10;
            playerRef.current.seekTo(duration * frac, true);
            setCurrentTime(duration * frac);
          }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duration, onSubtitleModeChange, onToggleTheater, seekBy, subtitleMode, toggleFullscreen, toggleMute, togglePlay]);

  // Active subtitle cue matching playback timestamp
  const activeCue = useMemo(() => {
    if (cues.length === 0) return null;
    for (let i = 0; i < cues.length; i += 1) {
      const c = cues[i];
      if (currentTime >= c.start - 0.1 && currentTime <= c.end + 0.15) {
        return c;
      }
    }
    return null;
  }, [cues, currentTime]);

  // Optional Russian SpeechSynthesis live voiceover synced with cues
  useEffect(() => {
    if (!voiceoverEnabled || !playing || !activeCue) return;
    if (lastSpokenCueRef.current === activeCue.index) return;
    const ruText = translations[activeCue.index];
    if (!ruText || !('speechSynthesis' in window)) return;

    lastSpokenCueRef.current = activeCue.index;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(ruText);
    utter.lang = 'ru-RU';
    utter.rate = Math.min(1.65, Math.max(1.05, playbackRate * 1.15));
    window.speechSynthesis.speak(utter);
  }, [activeCue, playbackRate, playing, translations, voiceoverEnabled]);

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const seekFromClientX = (clientX: number, barEl: HTMLDivElement) => {
    const rect = barEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const newTime = ratio * duration;
    setCurrentTime(newTime);
    playerRef.current?.seekTo(newTime, true);
    lastSpokenCueRef.current = -1;
    window.speechSynthesis?.cancel();
  };

  const sizeClass =
    subtitleSize === 'sm'
      ? 'text-[13px] sm:text-[15px]'
      : subtitleSize === 'lg'
        ? 'text-[17px] sm:text-[24px]'
        : 'text-[14px] sm:text-[19px]';

  const ruText = activeCue ? translations[activeCue.index] : '';
  const showRu = (subtitleMode === 'ru' || subtitleMode === 'dual') && activeCue;
  const showOrig = (subtitleMode === 'orig' || subtitleMode === 'dual') && activeCue;

  const subtitleLabel =
    subtitleMode === 'ru'
      ? 'Русский (ИИ)'
      : subtitleMode === 'orig'
        ? 'Оригинал'
        : subtitleMode === 'dual'
          ? 'RU + EN'
          : 'Выкл';

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHide}
      onMouseLeave={() => {
        if (playing && !settingsOpen) setControlsVisible(false);
      }}
      className={`relative w-full aspect-video bg-black overflow-hidden select-none group ${
        isFullscreen ? 'rounded-none' : 'rounded-none sm:rounded-xl'
      }`}
    >
      {/* Official YouTube IFrame API target (native chrome disabled) */}
      <div
        ref={mountRef}
        className="w-full h-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0 pointer-events-none"
      />

      {/* Transparent click/double-click gesture layer */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          if (settingsOpen) {
            setSettingsOpen(false);
            return;
          }
          togglePlay();
          scheduleHide();
        }}
        onDoubleClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const xRatio = (e.clientX - rect.left) / rect.width;
          if (xRatio < 0.35) seekBy(-10);
          else if (xRatio > 0.65) seekBy(10);
          else toggleFullscreen();
        }}
        className="absolute inset-0 z-10 cursor-pointer"
      />

      {/* Authentic YouTube buffering spinner (open white rotating arc) */}
      {buffering && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <svg
            className="ytp-spinner-svg w-14 h-14 sm:w-16 sm:h-16 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]"
            viewBox="0 0 50 50"
            aria-label="Загрузка видео"
          >
            <circle
              className="ytp-spinner-circle"
              cx="25"
              cy="25"
              r="20"
              fill="none"
              strokeWidth="4"
            />
          </svg>
        </div>
      )}

      {/* Center YouTube action flash */}
      {flashIcon && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center transition-opacity duration-200">
            {flashIcon === 'play' && <YtPlayIcon className="w-8 h-8 ml-0.5" />}
            {flashIcon === 'pause' && <YtPauseIcon className="w-8 h-8" />}
            {flashIcon === 'back' && <span className="text-[14px] font-bold font-mono-tabular">−10с</span>}
            {flashIcon === 'fwd' && <span className="text-[14px] font-bold font-mono-tabular">+10с</span>}
          </div>
        </div>
      )}

      {/* Synced Subtitle Overlay (exact YouTube dark translucent caption style) */}
      {(showRu || showOrig || (translating && (subtitleMode === 'ru' || subtitleMode === 'dual'))) && (
        <div
          className={`pointer-events-none absolute inset-x-4 z-20 flex flex-col items-center gap-1 transition-[bottom] duration-200 ${
            controlsVisible ? 'bottom-16 sm:bottom-[68px]' : 'bottom-4 sm:bottom-6'
          }`}
        >
          {showRu ? (
            <div
              className={`max-w-[90%] px-3 py-1 rounded bg-black/80 text-white font-medium text-center leading-[1.35] ${sizeClass}`}
            >
              {ruText || (translating ? 'Перевод...' : activeCue.text)}
            </div>
          ) : (
            translating && (subtitleMode === 'ru' || subtitleMode === 'dual') && (
              <div className="px-3 py-1 rounded bg-black/75 text-white/90 text-[13px] font-medium">
                Перевод фрагмента…
              </div>
            )
          )}
          {showOrig && (
            <div
              className={`max-w-[88%] px-2.5 py-0.5 rounded bg-black/70 text-[#e0e0e0] text-center leading-[1.3] ${
                subtitleMode === 'dual' ? 'text-[12px] sm:text-[14px]' : sizeClass
              }`}
            >
              {activeCue.text}
            </div>
          )}
        </div>
      )}

      {/* Settings Popup (authentic YouTube dark translucent menu) */}
      {settingsOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2 sm:right-3 bottom-14 z-40 w-[250px] rounded-xl bg-[#1c1c1c]/95 backdrop-blur-md text-white text-[13px] py-2 shadow-2xl border border-white/10"
        >
          {settingsPage === 'main' && (
            <>
              <button
                type="button"
                onClick={() => setSettingsPage('subs')}
                className="w-full px-4 py-2.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span>Субтитры</span>
                <span className="text-[#aaaaaa]">{subtitleLabel} ›</span>
              </button>
              <button
                type="button"
                onClick={onToggleVoiceover}
                className="w-full px-4 py-2.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span>Озвучка перевода</span>
                <span className={voiceoverEnabled ? 'text-[#ff4e6a] font-semibold' : 'text-[#aaaaaa]'}>
                  {voiceoverEnabled ? 'Вкл' : 'Выкл'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsPage('size')}
                className="w-full px-4 py-2.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span>Размер шрифта</span>
                <span className="text-[#aaaaaa]">
                  {subtitleSize === 'sm' ? 'Мелкие' : subtitleSize === 'lg' ? 'Крупные' : 'Обычные'} ›
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsPage('speed')}
                className="w-full px-4 py-2.5 hover:bg-white/10 flex items-center justify-between cursor-pointer"
              >
                <span>Скорость</span>
                <span className="text-[#aaaaaa] font-mono-tabular">
                  {playbackRate === 1 ? 'Обычная' : `${playbackRate}x`} ›
                </span>
              </button>
            </>
          )}

          {settingsPage === 'speed' && (
            <>
              <button
                type="button"
                onClick={() => setSettingsPage('main')}
                className="w-full px-4 py-2 border-b border-white/10 text-left font-semibold cursor-pointer hover:bg-white/10"
              >
                ‹ Скорость
              </button>
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    setPlaybackRate(rate);
                    playerRef.current?.setPlaybackRate(rate);
                    setSettingsPage('main');
                  }}
                  className="w-full px-4 py-2 hover:bg-white/10 flex items-center justify-between cursor-pointer font-mono-tabular"
                >
                  <span>{rate === 1 ? 'Обычная' : `${rate}x`}</span>
                  {playbackRate === rate && <span className="text-[#ff4e6a]">●</span>}
                </button>
              ))}
            </>
          )}

          {settingsPage === 'subs' && (
            <>
              <button
                type="button"
                onClick={() => setSettingsPage('main')}
                className="w-full px-4 py-2 border-b border-white/10 text-left font-semibold cursor-pointer hover:bg-white/10"
              >
                ‹ Субтитры
              </button>
              {(
                [
                  { id: 'off', label: 'Выключены' },
                  { id: 'ru', label: 'Русский (перевод)' },
                  { id: 'orig', label: 'Оригинал (EN)' },
                  { id: 'dual', label: 'Двойные (RU + EN)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSubtitleModeChange(opt.id);
                    setSettingsPage('main');
                  }}
                  className="w-full px-4 py-2 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span>{opt.label}</span>
                  {subtitleMode === opt.id && <span className="text-[#ff4e6a]">●</span>}
                </button>
              ))}
            </>
          )}

          {settingsPage === 'size' && (
            <>
              <button
                type="button"
                onClick={() => setSettingsPage('main')}
                className="w-full px-4 py-2 border-b border-white/10 text-left font-semibold cursor-pointer hover:bg-white/10"
              >
                ‹ Размер шрифта
              </button>
              {(
                [
                  { id: 'sm', label: 'Мелкие' },
                  { id: 'md', label: 'Обычные' },
                  { id: 'lg', label: 'Крупные' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSubtitleSizeChange(opt.id);
                    setSettingsPage('main');
                  }}
                  className="w-full px-4 py-2 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                >
                  <span>{opt.label}</span>
                  {subtitleSize === opt.id && <span className="text-[#ff4e6a]">●</span>}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Bottom YouTube Controls Overlay */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-30 pt-10 pb-1.5 sm:pb-2 px-2 sm:px-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Signature Red Scrubbable Progress Bar */}
        <div
          className="relative h-4 flex items-center cursor-pointer group/bar mb-0.5"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHoverProgress(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
            if (dragging) seekFromClientX(e.clientX, e.currentTarget);
          }}
          onMouseLeave={() => {
            setHoverProgress(null);
            setDragging(false);
          }}
          onMouseDown={(e) => {
            setDragging(true);
            seekFromClientX(e.clientX, e.currentTarget);
          }}
          onMouseUp={() => setDragging(false)}
          onClick={(e) => seekFromClientX(e.clientX, e.currentTarget)}
        >
          {hoverProgress !== null && duration > 0 && (
            <div
              style={{ left: `${hoverProgress * 100}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[11px] font-mono-tabular whitespace-nowrap"
            >
              {formatTime(hoverProgress * duration)}
            </div>
          )}

          <div className="w-full h-[3px] group-hover/bar:h-[5px] bg-white/25 relative transition-[height] duration-100">
            <div
              style={{ width: `${buffered * 100}%` }}
              className="absolute inset-y-0 left-0 bg-white/45"
            />
            {hoverProgress !== null && (
              <div
                style={{ width: `${hoverProgress * 100}%` }}
                className="absolute inset-y-0 left-0 bg-white/30"
              />
            )}
            <div
              style={{ width: `${progressRatio * 100}%` }}
              className="absolute inset-y-0 left-0 bg-[#FF0033]"
            />
            <div
              style={{ left: `${progressRatio * 100}%` }}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#FF0033] scale-0 group-hover/bar:scale-100 transition-transform"
            />
          </div>
        </div>

        {/* Control Buttons Row */}
        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
            {onPrev && (
              <button
                type="button"
                onClick={onPrev}
                aria-label="Предыдущее видео"
                className="hidden sm:flex w-9 h-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <YtPrevIcon className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Пауза' : 'Воспроизвести'}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
            >
              {playing ? <YtPauseIcon className="w-6 h-6" /> : <YtPlayIcon className="w-6 h-6" />}
            </button>

            {onNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label="Следующее видео"
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <YtNextIcon className="w-5 h-5" />
              </button>
            )}

            {/* Volume group (authentic YouTube 3px bar + 12px white handle) */}
            <div className="flex items-center group/vol">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={effectiveVolume === 0 ? 'Включить звук' : 'Без звука'}
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer shrink-0"
              >
                {effectiveVolume === 0 ? (
                  <YtVolumeMuteIcon className="w-6 h-6" />
                ) : effectiveVolume < 50 ? (
                  <YtVolumeLowIcon className="w-6 h-6" />
                ) : (
                  <YtVolumeHighIcon className="w-6 h-6" />
                )}
              </button>

              <div
                className={`hidden sm:flex items-center h-9 overflow-hidden transition-[width,opacity,margin] duration-200 ease-out shrink-0 ${
                  volExpanded
                    ? 'w-[64px] opacity-100 mr-1'
                    : 'w-0 opacity-0 mr-0 group-hover/vol:w-[64px] group-hover/vol:opacity-100 group-hover/vol:mr-1'
                }`}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Громкость"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={effectiveVolume}
                  onFocus={() => setVolFocused(true)}
                  onBlur={() => setVolFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      e.nativeEvent.stopPropagation();
                      handleVolumeChange(effectiveVolume - 5);
                    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      e.nativeEvent.stopPropagation();
                      handleVolumeChange(effectiveVolume + 5);
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setVolDragging(true);
                    setVolumeFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!volDragging) return;
                    e.stopPropagation();
                    setVolumeFromClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    setVolDragging(false);
                  }}
                  onPointerCancel={() => setVolDragging(false)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-[64px] h-9 px-[6px] flex items-center cursor-pointer outline-none shrink-0 touch-none"
                >
                  <div ref={volTrackRef} className="relative w-full h-[3px] bg-white/25">
                    <div
                      style={{ width: `${effectiveVolume}%` }}
                      className="absolute inset-y-0 left-0 bg-white"
                    />
                    <div
                      style={{ left: `${effectiveVolume}%` }}
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[12px] h-[12px] rounded-full bg-white shadow-[0_0_2px_rgba(0,0,0,0.45)]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <span className="ml-1 text-[12px] sm:text-[13px] font-mono-tabular whitespace-nowrap text-white/95">
              {formatTime(currentTime)} <span className="text-white/60">/ {formatTime(duration)}</span>
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {/* Voiceover toggle */}
            <button
              type="button"
              onClick={onToggleVoiceover}
              title={voiceoverEnabled ? 'Выключить озвучку перевода' : 'Включить русскую озвучку (TTS)'}
              aria-label="Озвучка перевода"
              className={`relative w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer ${
                voiceoverEnabled ? 'text-white' : 'text-white/80'
              }`}
            >
              <YtVoiceIcon className="w-5 h-5" />
              {voiceoverEnabled && (
                <span className="absolute bottom-1.5 inset-x-2 h-[2px] bg-[#FF0033] rounded-full" />
              )}
            </button>

            {/* CC Subtitles toggle with signature YouTube red underline */}
            <button
              type="button"
              onClick={() => onSubtitleModeChange(subtitleMode === 'off' ? 'ru' : 'off')}
              title="Субтитры (C)"
              aria-label="Субтитры"
              className="relative w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
            >
              <YtCaptionsIcon className="w-6 h-6" filled={subtitleMode !== 'off'} />
              {subtitleMode !== 'off' && (
                <span className="absolute bottom-1.5 inset-x-1.5 h-[2.5px] bg-[#FF0033] rounded-full" />
              )}
            </button>

            {/* Settings Gear */}
            <button
              type="button"
              onClick={() => {
                setSettingsPage('main');
                setSettingsOpen((o) => !o);
              }}
              title="Настройки"
              aria-label="Настройки плеера"
              className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
            >
              <YtSettingsIcon
                className={`w-5 h-5 transition-transform duration-150 ${settingsOpen ? 'rotate-45' : ''}`}
              />
            </button>

            {/* Theater Mode */}
            <button
              type="button"
              onClick={onToggleTheater}
              title="Широкий экран (T)"
              aria-label="Широкий экран"
              className="hidden lg:flex w-9 h-9 items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
            >
              <YtTheaterIcon className="w-6 h-6" filled={theater} />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Во весь экран (F)"
              aria-label="Во весь экран"
              className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
            >
              {isFullscreen ? (
                <YtFullscreenExitIcon className="w-6 h-6" />
              ) : (
                <YtFullscreenIcon className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
