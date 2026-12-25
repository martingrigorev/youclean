import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import type { CaptionCue, SubtitleMode, VideoItem } from '../../types';
import { formatRelativeDate } from '../../utils';
import {
  YtBackIcon,
  YtCaptionsIcon,
  YtNextIcon,
  YtPauseIcon,
  YtPlayIcon,
  YtPrevIcon,
  YtSettingsIcon,
  YtVoiceIcon,
} from '../Icons';

interface YTPlayerInstance {
  destroy: () => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getVolume: () => number;
  setVolume: (vol: number) => void;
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
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface TvPlayerProps {
  video: VideoItem;
  onBack: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

// Focus rows: row 0 = timeline scrubber, row 1 = control buttons
type TvControlId = 'back' | 'prev' | 'play' | 'next' | 'cc' | 'voice' | 'speed';

export function TvPlayer({ video, onBack, onPrev, onNext }: TvPlayerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const activeVideoIdRef = useRef(video.videoId);
  const lastSpokenCueRef = useRef(-1);
  const baseVolRef = useRef(100);
  const inFlightBatchesRef = useRef<Set<number>>(new Set());
  const inFlightSegmentsRef = useRef<Set<number>>(new Set());
  const failedSegmentsRef = useRef<Map<number, number>>(new Map());
  activeVideoIdRef.current = video.videoId;

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(1);

  const [osdVisible, setOsdVisible] = useState(true);
  const [focusRow, setFocusRow] = useState<0 | 1>(1);
  const [focusBtnIdx, setFocusBtnIdx] = useState(2); // play/pause default
  const [flashText, setFlashText] = useState<string | null>(null);

  // Live translation & TTS state
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [captionMode, setCaptionMode] = useState<'timedtext' | 'gemini-video'>('gemini-video');
  const [translatedSegments, setTranslatedSegments] = useState<number[]>([]);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('off');
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');

  const buttons = useMemo<TvControlId[]>(() => {
    const list: TvControlId[] = ['back'];
    if (onPrev) list.push('prev');
    list.push('play');
    if (onNext) list.push('next');
    list.push('cc', 'voice', 'speed');
    return list;
  }, [onPrev, onNext]);

  const safeBtnIdx = Math.min(focusBtnIdx, buttons.length - 1);
  const focusedControl = buttons[safeBtnIdx];

  const wakeOsd = useCallback(() => {
    setOsdVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (playing) {
      hideTimerRef.current = window.setTimeout(() => {
        setOsdVisible(false);
      }, 4200);
    }
  }, [playing]);

  const showFlash = useCallback((label: string) => {
    setFlashText(label);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashText(null), 700);
  }, []);

  // Init YouTube IFrame player
  useEffect(() => {
    let disposed = false;
    setReady(false);
    setPlaying(false);
    setBuffering(true);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setCues([]);
    setTranslations({});
    setTranslatedSegments([]);
    setSubtitleMode('off');
    setVoiceoverEnabled(false);
    setTranslateError('');
    lastSpokenCueRef.current = -1;
    inFlightBatchesRef.current.clear();
    inFlightSegmentsRef.current.clear();
    failedSegmentsRef.current.clear();

    loadYouTubeIframeApi().then(() => {
      if (disposed || !mountRef.current || !window.YT?.Player) return;
      mountRef.current.innerHTML = '';
      const host = document.createElement('div');
      mountRef.current.appendChild(host);

      const player = new window.YT.Player(host, {
        videoId: video.videoId,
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
            playerRef.current = e.target as unknown as YTPlayerInstance;
            setReady(true);
            setDuration(e.target.getDuration() || 0);
            baseVolRef.current = e.target.getVolume() || 100;
          },
          onStateChange: (e) => {
            if (disposed) return;
            if (e.data === 1) {
              setPlaying(true);
              setBuffering(false);
            } else if (e.data === 2) {
              setPlaying(false);
              setBuffering(false);
              setOsdVisible(true);
              window.speechSynthesis?.cancel();
            } else if (e.data === 3) {
              setBuffering(true);
            } else if (e.data === 0) {
              setPlaying(false);
              setBuffering(false);
              setOsdVisible(true);
              window.speechSynthesis?.cancel();
              if (onNext) onNext();
            }
          },
        },
      });
      playerRef.current = player as unknown as YTPlayerInstance;
    });

    api
      .getVideoCaptions(video.videoId)
      .then((res) => {
        if (disposed) return;
        setCues(res.cues);
        setCaptionMode(res.mode || 'gemini-video');
        setTranslations(res.translations || {});
        setTranslatedSegments(res.translatedSegments || []);
      })
      .catch(() => {
        if (!disposed) setCaptionMode('gemini-video');
      });

    return () => {
      disposed = true;
      window.speechSynthesis?.cancel();
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [video.videoId]);

  // Smooth playback timer
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const t = p.getCurrentTime() || 0;
        const d = p.getDuration() || 0;
        setCurrentTime(t);
        if (d > 0) setDuration(d);
        setBuffered(Math.min(1, Math.max(0, p.getVideoLoadedFraction() || 0)));
      } catch {
        // ignore transition error
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [ready]);

  useEffect(() => {
    if (!playing) {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setOsdVisible(true);
    } else {
      wakeOsd();
    }
  }, [playing, wakeOsd]);

  // Duck volume while Russian TTS voiceover plays
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ready) return;
    if (voiceoverEnabled) {
      p.setVolume(Math.min(20, baseVolRef.current));
    } else {
      p.setVolume(baseVolRef.current);
      window.speechSynthesis?.cancel();
    }
  }, [voiceoverEnabled, ready]);

  // Live translation helpers
  const requestSegment = useCallback(
    async (timeSec: number, force = false) => {
      const segStart = Math.floor(Math.max(0, timeSec) / 60) * 60;
      if (translatedSegments.includes(segStart) || inFlightSegmentsRef.current.has(segStart)) return;
      const lastFail = failedSegmentsRef.current.get(segStart);
      if (!force && lastFail && Date.now() - lastFail < 15000) return;

      const reqVid = video.videoId;
      inFlightSegmentsRef.current.add(segStart);
      setTranslating(true);
      setTranslateError('');
      try {
        const res = await api.translateSegment(reqVid, segStart);
        if (activeVideoIdRef.current !== reqVid) return;
        setCues(res.cues);
        setTranslations(res.translations);
        setTranslatedSegments(res.translatedSegments);
      } catch (err) {
        if (activeVideoIdRef.current === reqVid) {
          failedSegmentsRef.current.set(segStart, Date.now());
          setTranslateError(err instanceof Error ? err.message : 'Ошибка перевода');
        }
      } finally {
        if (activeVideoIdRef.current === reqVid) {
          inFlightSegmentsRef.current.delete(segStart);
          setTranslating(inFlightSegmentsRef.current.size > 0);
        }
      }
    },
    [translatedSegments, video.videoId]
  );

  const requestBatch = useCallback(
    async (startIdx: number) => {
      if (cues.length === 0) return;
      const bucket = Math.floor(Math.max(0, startIdx) / 20) * 20;
      if (inFlightBatchesRef.current.has(bucket)) return;
      const slice = cues.slice(bucket, bucket + 20);
      if (!slice.some((c) => !(c.index in translations))) return;

      const reqVid = video.videoId;
      inFlightBatchesRef.current.add(bucket);
      setTranslating(true);
      setTranslateError('');
      try {
        const res = await api.translateCues(reqVid, bucket, 20);
        if (activeVideoIdRef.current !== reqVid) return;
        setTranslations((prev) => ({ ...prev, ...res.translated }));
      } catch (err) {
        if (activeVideoIdRef.current === reqVid) {
          setTranslateError(err instanceof Error ? err.message : 'Ошибка перевода');
        }
      } finally {
        if (activeVideoIdRef.current === reqVid) {
          inFlightBatchesRef.current.delete(bucket);
          setTranslating(inFlightBatchesRef.current.size > 0);
        }
      }
    },
    [cues, translations, video.videoId]
  );

  useEffect(() => {
    if (subtitleMode !== 'ru' && subtitleMode !== 'dual' && !voiceoverEnabled) return;
    if (captionMode === 'timedtext' && cues.length > 0) {
      const idx = cues.findIndex((c) => c.end >= currentTime);
      requestBatch(idx >= 0 ? idx : 0);
    } else {
      const curSeg = Math.floor(Math.max(0, currentTime) / 60) * 60;
      if (!translatedSegments.includes(curSeg)) {
        requestSegment(curSeg);
      } else if (currentTime - curSeg >= 35) {
        requestSegment(curSeg + 60);
      }
    }
  }, [
    captionMode,
    cues,
    currentTime,
    requestBatch,
    requestSegment,
    subtitleMode,
    translatedSegments,
    voiceoverEnabled,
  ]);

  const activeCue = useMemo(() => {
    for (let i = 0; i < cues.length; i += 1) {
      if (currentTime >= cues[i].start - 0.1 && currentTime <= cues[i].end + 0.15) return cues[i];
    }
    return null;
  }, [cues, currentTime]);

  useEffect(() => {
    if (!voiceoverEnabled || !playing || !activeCue) return;
    if (lastSpokenCueRef.current === activeCue.index) return;
    const ruText = translations[activeCue.index];
    if (!ruText || !('speechSynthesis' in window)) return;
    lastSpokenCueRef.current = activeCue.index;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(ruText);
    u.lang = 'ru-RU';
    u.rate = Math.min(1.6, Math.max(1.05, SPEEDS[speedIdx] * 1.15));
    window.speechSynthesis.speak(u);
  }, [activeCue, playing, speedIdx, translations, voiceoverEnabled]);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (playing) {
      p.pauseVideo();
      showFlash('Пауза');
    } else {
      p.playVideo();
      showFlash('Пуск');
    }
    wakeOsd();
  }, [playing, showFlash, wakeOsd]);

  const seekBy = useCallback(
    (delta: number) => {
      const p = playerRef.current;
      if (!p) return;
      const target = Math.max(0, Math.min(duration || 99999, (p.getCurrentTime() || 0) + delta));
      p.seekTo(target, true);
      setCurrentTime(target);
      lastSpokenCueRef.current = -1;
      window.speechSynthesis?.cancel();
      showFlash(delta > 0 ? `+${delta}с` : `${delta}с`);
      wakeOsd();
    },
    [duration, showFlash, wakeOsd]
  );

  const cycleSubtitles = useCallback(() => {
    const order: SubtitleMode[] = ['off', 'ru', 'dual', 'orig'];
    const next = order[(order.indexOf(subtitleMode) + 1) % order.length];
    setSubtitleMode(next);
    if (next === 'ru' || next === 'dual') {
      if (captionMode === 'timedtext' && cues.length > 0) {
        const idx = cues.findIndex((c) => c.end >= currentTime);
        requestBatch(idx >= 0 ? idx : 0);
      } else {
        requestSegment(currentTime, true);
      }
      showFlash(next === 'ru' ? 'Субтитры RU' : 'RU + EN');
    } else {
      showFlash(next === 'orig' ? 'Оригинал' : 'Субтитры выкл');
    }
    wakeOsd();
  }, [captionMode, cues, currentTime, requestBatch, requestSegment, showFlash, subtitleMode, wakeOsd]);

  const toggleVoice = useCallback(() => {
    const next = !voiceoverEnabled;
    setVoiceoverEnabled(next);
    if (next && subtitleMode === 'off') {
      setSubtitleMode('ru');
      if (captionMode === 'gemini-video') requestSegment(currentTime, true);
    }
    showFlash(next ? 'Озвучка вкл' : 'Озвучка выкл');
    wakeOsd();
  }, [captionMode, currentTime, requestSegment, showFlash, subtitleMode, voiceoverEnabled, wakeOsd]);

  const cycleSpeed = useCallback(() => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    const rate = SPEEDS[nextIdx];
    (playerRef.current as unknown as { setPlaybackRate?: (r: number) => void })?.setPlaybackRate?.(rate);
    showFlash(`${rate}x`);
    wakeOsd();
  }, [showFlash, speedIdx, wakeOsd]);

  const activateControl = useCallback(
    (id: TvControlId) => {
      switch (id) {
        case 'back':
          onBack();
          break;
        case 'prev':
          onPrev?.();
          break;
        case 'play':
          togglePlay();
          break;
        case 'next':
          onNext?.();
          break;
        case 'cc':
          cycleSubtitles();
          break;
        case 'voice':
          toggleVoice();
          break;
        case 'speed':
          cycleSpeed();
          break;
      }
    },
    [cycleSpeed, cycleSubtitles, onBack, onNext, onPrev, togglePlay, toggleVoice]
  );

  // Full Android TV remote control handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const code = e.code;

      if (key === 'MediaPlayPause') {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (key === 'MediaPlay' && !playing) {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (key === 'MediaPause' && playing) {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (key === 'MediaFastForward') {
        e.preventDefault();
        seekBy(10);
        return;
      }
      if (key === 'MediaRewind') {
        e.preventDefault();
        seekBy(-10);
        return;
      }
      if (key === 'MediaTrackNext' && onNext) {
        e.preventDefault();
        onNext();
        return;
      }
      if (key === 'MediaTrackPrevious' && onPrev) {
        e.preventDefault();
        onPrev();
        return;
      }

      if (key === 'Escape' || key === 'Backspace' || key === 'BrowserBack') {
        e.preventDefault();
        if (osdVisible && playing) {
          setOsdVisible(false);
        } else {
          onBack();
        }
        return;
      }

      // Any D-Pad press wakes OSD first
      if (!osdVisible) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(key)) {
          e.preventDefault();
          wakeOsd();
          if (key === 'ArrowLeft') seekBy(-10);
          else if (key === 'ArrowRight') seekBy(10);
          else if (key === 'Enter' || key === ' ') togglePlay();
          return;
        }
      }

      if (key === 'ArrowUp') {
        e.preventDefault();
        setFocusRow(0);
        wakeOsd();
      } else if (key === 'ArrowDown') {
        e.preventDefault();
        setFocusRow(1);
        wakeOsd();
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        if (focusRow === 0) seekBy(-10);
        else setFocusBtnIdx((i) => Math.max(0, i - 1));
        wakeOsd();
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        if (focusRow === 0) seekBy(10);
        else setFocusBtnIdx((i) => Math.min(buttons.length - 1, i + 1));
        wakeOsd();
      } else if (key === 'Enter' || key === ' ' || code === 'NumpadEnter') {
        e.preventDefault();
        if (focusRow === 0) togglePlay();
        else activateControl(focusedControl);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activateControl,
    buttons.length,
    focusRow,
    focusedControl,
    onBack,
    onNext,
    onPrev,
    osdVisible,
    playing,
    seekBy,
    togglePlay,
    wakeOsd,
  ]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const ruText = activeCue ? translations[activeCue.index] : '';
  const showRu = (subtitleMode === 'ru' || subtitleMode === 'dual') && activeCue;
  const showOrig = (subtitleMode === 'orig' || subtitleMode === 'dual') && activeCue;

  const renderControl = (id: TvControlId, idx: number) => {
    const focused = osdVisible && focusRow === 1 && safeBtnIdx === idx;
    const baseCls = `h-14 px-5 rounded-full flex items-center gap-2.5 text-[16px] font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
      focused
        ? 'bg-white text-[#0f0f0f] scale-105 ring-[3px] ring-white/80 shadow-xl'
        : 'bg-white/12 text-white hover:bg-white/20'
    }`;

    switch (id) {
      case 'back':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            className={baseCls}
          >
            <YtBackIcon className="w-6 h-6" />
            <span>Назад</span>
          </button>
        );
      case 'prev':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            aria-label="Предыдущее"
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
              focused ? 'bg-white text-[#0f0f0f] scale-110 ring-[3px] ring-white/80' : 'bg-white/12 text-white'
            }`}
          >
            <YtPrevIcon className="w-7 h-7" />
          </button>
        );
      case 'play':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            aria-label={playing ? 'Пауза' : 'Пуск'}
            className={`w-16 h-16 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
              focused
                ? 'bg-white text-[#0f0f0f] scale-110 ring-[3px] ring-white shadow-2xl'
                : 'bg-white/20 text-white'
            }`}
          >
            {playing ? <YtPauseIcon className="w-8 h-8" /> : <YtPlayIcon className="w-8 h-8 ml-0.5" />}
          </button>
        );
      case 'next':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            aria-label="Следующее"
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer ${
              focused ? 'bg-white text-[#0f0f0f] scale-110 ring-[3px] ring-white/80' : 'bg-white/12 text-white'
            }`}
          >
            <YtNextIcon className="w-7 h-7" />
          </button>
        );
      case 'cc': {
        const label =
          subtitleMode === 'ru'
            ? 'Субтитры RU'
            : subtitleMode === 'dual'
              ? 'RU + EN'
              : subtitleMode === 'orig'
                ? 'EN'
                : 'Субтитры';
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            className={`${baseCls} ${
              !focused && subtitleMode !== 'off' ? 'bg-[#ff0033] text-white' : ''
            }`}
          >
            <YtCaptionsIcon className="w-6 h-6" filled={subtitleMode !== 'off'} />
            <span>{label}</span>
          </button>
        );
      }
      case 'voice':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            className={`${baseCls} ${
              !focused && voiceoverEnabled ? 'bg-[#ff0033] text-white' : ''
            }`}
          >
            <YtVoiceIcon className="w-6 h-6" />
            <span>Озвучка</span>
          </button>
        );
      case 'speed':
        return (
          <button
            key={id}
            type="button"
            onFocus={() => { setFocusRow(1); setFocusBtnIdx(idx); }}
            onClick={() => activateControl(id)}
            className={baseCls}
          >
            <YtSettingsIcon className="w-6 h-6" />
            <span className="font-mono-tabular">{SPEEDS[speedIdx]}x</span>
          </button>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black text-white select-none overflow-hidden"
      onMouseMove={wakeOsd}
      onClick={togglePlay}
    >
      <div
        ref={mountRef}
        className="w-full h-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0 pointer-events-none"
      />

      {/* Authentic YouTube TV buffering arc */}
      {buffering && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <svg className="ytp-spinner-svg w-20 h-20" viewBox="0 0 50 50" aria-label="Загрузка">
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

      {/* Brief centered TV remote action flash */}
      {flashText && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 px-7 py-3.5 rounded-2xl bg-black/75 text-white text-[24px] font-bold tracking-tight backdrop-blur-md">
          {flashText}
        </div>
      )}

      {/* 10-foot readable Russian subtitles */}
      {(showRu || showOrig || (translating && (subtitleMode === 'ru' || subtitleMode === 'dual'))) && (
        <div
          className={`pointer-events-none absolute inset-x-12 z-20 flex flex-col items-center gap-2 transition-[bottom] duration-200 ${
            osdVisible ? 'bottom-44' : 'bottom-12'
          }`}
        >
          {showRu ? (
            <div className="max-w-[82%] px-5 py-2 rounded-lg bg-black/82 text-white text-[28px] xl:text-[32px] font-semibold text-center leading-[1.3]">
              {ruText || (translating ? 'Перевод…' : activeCue.text)}
            </div>
          ) : (
            translating &&
            (subtitleMode === 'ru' || subtitleMode === 'dual') && (
              <div className="px-5 py-2 rounded-lg bg-black/80 text-white/90 text-[22px] font-medium">
                Перевод фрагмента…
              </div>
            )
          )}
          {showOrig && (
            <div className="max-w-[78%] px-4 py-1 rounded-lg bg-black/70 text-[#e0e0e0] text-[20px] text-center leading-[1.3]">
              {activeCue.text}
            </div>
          )}
        </div>
      )}

      {/* Top gradient info bar */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-30 pt-8 pb-16 px-12 bg-gradient-to-b from-black/85 via-black/40 to-transparent transition-opacity duration-250 ${
          osdVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <h1 className="text-[28px] xl:text-[34px] font-bold leading-tight line-clamp-1 max-w-[82%]">
          {video.title}
        </h1>
        <p className="mt-1.5 text-[18px] text-white/80 font-medium">
          {[video.channelTitle, video.categoryName, formatRelativeDate(video.publishedAt)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {translateError && (
          <p className="mt-2 text-[16px] text-[#ff8a9e] font-medium">{translateError}</p>
        )}
      </div>

      {/* Bottom TV transport bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-30 pt-14 pb-9 px-12 bg-gradient-to-t from-black/92 via-black/55 to-transparent transition-opacity duration-250 ${
          osdVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Red timeline scrubber */}
        <div
          className="flex items-center gap-5 mb-6"
          onClick={(e) => {
            const bar = e.currentTarget.querySelector('[data-tv-bar]') as HTMLDivElement | null;
            if (!bar || duration <= 0) return;
            const rect = bar.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const target = ratio * duration;
            playerRef.current?.seekTo(target, true);
            setCurrentTime(target);
            wakeOsd();
          }}
        >
          <span className="text-[17px] font-mono-tabular text-white/95 w-20 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <div
            data-tv-bar
            className={`relative flex-1 bg-white/25 rounded-full transition-all duration-150 ${
              focusRow === 0 ? 'h-3 ring-2 ring-white/85' : 'h-1.5'
            }`}
          >
            <div
              style={{ width: `${buffered * 100}%` }}
              className="absolute inset-y-0 left-0 rounded-full bg-white/40"
            />
            <div
              style={{ width: `${progressPct}%` }}
              className="absolute inset-y-0 left-0 rounded-full bg-[#FF0033]"
            />
            <div
              style={{ left: `${progressPct}%` }}
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition-transform ${
                focusRow === 0
                  ? 'w-6 h-6 bg-white ring-4 ring-[#FF0033] scale-100'
                  : 'w-4 h-4 bg-[#FF0033] scale-100'
              }`}
            />
          </div>
          <span className="text-[17px] font-mono-tabular text-white/75 w-20 shrink-0">
            {formatTime(duration)}
          </span>
        </div>

        {/* Remote-focusable transport buttons */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            {buttons.map((id, idx) => renderControl(id, idx))}
          </div>
          <div className="hidden xl:flex items-center gap-3 text-[14px] text-white/60 whitespace-nowrap">
            <span>↑↓←→ Пульт</span>
            <span>·</span>
            <span>OK Выбор</span>
            <span>·</span>
            <span>Назад — Выход</span>
          </div>
        </div>
      </div>
    </div>
  );
}
