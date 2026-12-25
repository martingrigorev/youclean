import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../api';
import type { CaptionCue, SubtitleMode, SubtitleSize, VideoItem } from '../types';
import { formatRelativeDate, formatShortDate, isSafeHttpUrl } from '../utils';
import { ChannelAvatar } from './ChannelAvatar';
import {
  YtBackIcon,
  YtCaptionsIcon,
  YtExternalIcon,
  YtTranscriptIcon,
  YtTranslateIcon,
  YtVoiceIcon,
} from './Icons';
import { VideoCard } from './VideoCard';
import { YouTubePlayer } from './YouTubePlayer';

interface WatchViewProps {
  video: VideoItem;
  queue: VideoItem[];
  onBack: () => void;
  onWatch: (video: VideoItem) => void;
  onSelectChannel: (channelId: string) => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function SafeDescription({ text }: { text: string }) {
  const parts = useMemo(() => text.split(/(https?:\/\/[^\s<]+)/g), [text]);
  return (
    <p className="text-[14px] leading-[1.6] text-[#0f0f0f] dark:text-[#e5e5e5] whitespace-pre-wrap break-words">
      {parts.map((part, idx) => {
        if (/^https?:\/\//i.test(part) && isSafeHttpUrl(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#065fd4] dark:text-[#3ea6ff] hover:underline break-all"
            >
              {part}
            </a>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </p>
  );
}

export function WatchView({
  video,
  queue,
  onBack,
  onWatch,
  onSelectChannel,
}: WatchViewProps) {
  const [theater, setTheater] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  // Live captions & on-the-fly Gemini translation state
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [sourceLang, setSourceLang] = useState('');
  const [captionMode, setCaptionMode] = useState<'timedtext' | 'gemini-video'>('gemini-video');
  const [translatedSegments, setTranslatedSegments] = useState<number[]>([]);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [captionsLoading, setCaptionsLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');

  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('off');
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>('md');
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(false);

  const [translatedMeta, setTranslatedMeta] = useState<{ title: string; description: string } | null>(null);
  const [metaTranslating, setMetaTranslating] = useState(false);
  const [showTranslatedMeta, setShowTranslatedMeta] = useState(false);

  const [playbackTime, setPlaybackTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const inFlightBatchesRef = useRef<Set<number>>(new Set());
  const inFlightSegmentsRef = useRef<Set<number>>(new Set());
  const failedSegmentsRef = useRef<Map<number, number>>(new Map());
  const activeVideoIdRef = useRef<string>(video.videoId);
  activeVideoIdRef.current = video.videoId;

  const currentIdx = queue.findIndex((v) => v.videoId === video.videoId);
  const prevVideo = currentIdx > 0 ? queue[currentIdx - 1] : undefined;
  const nextVideo =
    currentIdx >= 0 && currentIdx < queue.length - 1
      ? queue[currentIdx + 1]
      : queue.find((v) => v.videoId !== video.videoId);

  const upNext = queue.filter((v) => v.videoId !== video.videoId).slice(0, 18);
  const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`;

  // Reset per-video state & fetch captions silently in background
  useEffect(() => {
    let cancelled = false;
    setCues([]);
    setTranslations({});
    setTranslatedSegments([]);
    setSourceLang('');
    setCaptionMode('gemini-video');
    setTranslateError('');
    setTranslatedMeta(null);
    setShowTranslatedMeta(false);
    setVoiceoverEnabled(false);
    setSubtitleMode('off');
    inFlightBatchesRef.current.clear();
    inFlightSegmentsRef.current.clear();
    failedSegmentsRef.current.clear();

    setCaptionsLoading(true);
    api
      .getVideoCaptions(video.videoId)
      .then((res) => {
        if (cancelled) return;
        setCues(res.cues);
        setSourceLang(res.sourceLang);
        setCaptionMode(res.mode || 'gemini-video');
        setTranslatedSegments(res.translatedSegments || []);
        setTranslations(res.translations || {});
      })
      .catch(() => {
        if (!cancelled) {
          // Always allow Gemini direct video mode fallback
          setCaptionMode('gemini-video');
        }
      })
      .finally(() => {
        if (!cancelled) setCaptionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [video.videoId]);

  const requestTranslationWindow = useCallback(
    async (startIndex: number) => {
      if (captionMode !== 'timedtext' || cues.length === 0) return;
      if (sourceLang.startsWith('ru')) return;

      const batchSize = 20;
      const bucket = Math.floor(Math.max(0, startIndex) / batchSize) * batchSize;
      if (inFlightBatchesRef.current.has(bucket)) return;

      const slice = cues.slice(bucket, bucket + batchSize);
      if (slice.length === 0) return;
      const hasMissing = slice.some((c) => !(c.index in translations));
      if (!hasMissing) return;

      const reqVid = video.videoId;
      inFlightBatchesRef.current.add(bucket);
      setTranslating(true);
      setTranslateError('');
      try {
        const res = await api.translateCues(reqVid, bucket, batchSize);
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
    [captionMode, cues, sourceLang, translations, video.videoId]
  );

  const requestSegmentTranslation = useCallback(
    async (timeSec: number, force = false) => {
      if (captionMode !== 'gemini-video') return;
      const segStart = Math.floor(Math.max(0, timeSec) / 60) * 60;
      if (translatedSegments.includes(segStart)) return;
      if (inFlightSegmentsRef.current.has(segStart)) return;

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
        failedSegmentsRef.current.delete(segStart);
      } catch (err) {
        if (activeVideoIdRef.current === reqVid) {
          failedSegmentsRef.current.set(segStart, Date.now());
          setTranslateError(err instanceof Error ? err.message : 'Ошибка перевода видео');
        }
      } finally {
        if (activeVideoIdRef.current === reqVid) {
          inFlightSegmentsRef.current.delete(segStart);
          setTranslating(inFlightSegmentsRef.current.size > 0);
        }
      }
    },
    [captionMode, translatedSegments, video.videoId]
  );

  // On-the-fly rolling translation ahead of current playback position
  useEffect(() => {
    const needsRu = subtitleMode === 'ru' || subtitleMode === 'dual' || voiceoverEnabled;
    if (!needsRu) return;

    if (captionMode === 'timedtext' && cues.length > 0) {
      const idx = cues.findIndex((c) => c.end >= playbackTime);
      const activeIndex = idx >= 0 ? idx : 0;
      requestTranslationWindow(activeIndex);
      const nextIdx = activeIndex + 15;
      if (nextIdx < cues.length) {
        const nextCue = cues[nextIdx];
        if (nextCue && !(nextCue.index in translations)) {
          requestTranslationWindow(nextIdx);
        }
      }
    } else if (captionMode === 'gemini-video') {
      const curSeg = Math.floor(Math.max(0, playbackTime) / 60) * 60;
      if (!translatedSegments.includes(curSeg)) {
        requestSegmentTranslation(curSeg);
      } else if (playbackTime - curSeg >= 35) {
        // Prefetch the upcoming 60s window seamlessly before the current one finishes
        const nextSeg = curSeg + 60;
        if (!translatedSegments.includes(nextSeg)) {
          requestSegmentTranslation(nextSeg);
        }
      }
    }
  }, [
    captionMode,
    playbackTime,
    subtitleMode,
    voiceoverEnabled,
    cues,
    translations,
    translatedSegments,
    requestTranslationWindow,
    requestSegmentTranslation,
  ]);

  const handleToggleTranslateSubtitles = () => {
    if (subtitleMode === 'ru' || subtitleMode === 'dual') {
      setSubtitleMode('off');
      setVoiceoverEnabled(false);
      return;
    }
    setSubtitleMode('ru');
    setTranslateError('');
    if (captionMode === 'timedtext' && cues.length > 0) {
      const idx = cues.findIndex((c) => c.end >= playbackTime);
      requestTranslationWindow(idx >= 0 ? idx : 0);
    } else {
      requestSegmentTranslation(playbackTime, true);
    }
  };

  const handleToggleVoiceover = () => {
    const next = !voiceoverEnabled;
    setVoiceoverEnabled(next);
    if (next && subtitleMode === 'off') {
      setSubtitleMode('ru');
      setTranslateError('');
      if (captionMode === 'timedtext' && cues.length > 0) {
        const idx = cues.findIndex((c) => c.end >= playbackTime);
        requestTranslationWindow(idx >= 0 ? idx : 0);
      } else {
        requestSegmentTranslation(playbackTime, true);
      }
    }
  };

  const handleTranslateMeta = async () => {
    if (showTranslatedMeta && translatedMeta) {
      setShowTranslatedMeta(false);
      return;
    }
    if (translatedMeta) {
      setShowTranslatedMeta(true);
      return;
    }
    setMetaTranslating(true);
    setTranslateError('');
    try {
      const res = await api.translateMeta(video.videoId, video.title, video.description);
      setTranslatedMeta(res);
      setShowTranslatedMeta(true);
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Не удалось перевести описание');
    } finally {
      setMetaTranslating(false);
    }
  };

  const displayTitle = showTranslatedMeta && translatedMeta ? translatedMeta.title : video.title;
  const displayDesc =
    showTranslatedMeta && translatedMeta ? translatedMeta.description : video.description;

  const activeCueIndex = useMemo(() => {
    const idx = cues.findIndex((c) => playbackTime >= c.start - 0.1 && playbackTime <= c.end + 0.15);
    return idx;
  }, [cues, playbackTime]);

  return (
    <div className="w-full max-w-[1640px] mx-auto px-0 sm:px-6 pt-0 sm:pt-3 pb-24 md:pb-12">
      <div className="px-3 sm:px-0 py-2 sm:py-0 sm:mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-3 rounded-full text-[13px] font-medium hover:bg-black/[0.06] dark:hover:bg-white/[0.1] flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <YtBackIcon className="w-5 h-5" />
          <span>Назад</span>
        </button>
      </div>

      <div
        className={`flex flex-col gap-5 sm:gap-6 ${
          theater ? 'max-w-[1320px] mx-auto' : 'lg:flex-row lg:items-start'
        }`}
      >
        <div className="flex-1 min-w-0">
          {/* Authentic Custom YouTube Player with live Russian subtitles + TTS voiceover */}
          <YouTubePlayer
            videoId={video.videoId}
            theater={theater}
            onToggleTheater={() => setTheater((t) => !t)}
            onPrev={prevVideo ? () => onWatch(prevVideo) : undefined}
            onNext={nextVideo ? () => onWatch(nextVideo) : undefined}
            cues={cues}
            translations={translations}
            subtitleMode={subtitleMode}
            onSubtitleModeChange={setSubtitleMode}
            subtitleSize={subtitleSize}
            onSubtitleSizeChange={setSubtitleSize}
            voiceoverEnabled={voiceoverEnabled}
            onToggleVoiceover={handleToggleVoiceover}
            translating={translating}
            onTimeUpdate={setPlaybackTime}
            seekRequest={seekRequest}
          />

          <div className="px-3 sm:px-0">
            <h1 className="mt-3 sm:mt-4 text-[18px] sm:text-[21px] leading-[1.3] font-bold">
              {displayTitle}
            </h1>

            {/* Clean channel bar + live translation actions (no likes, dislikes, comments, chat!) */}
            <div className="mt-3 pb-4 border-b border-black/[0.08] dark:border-white/[0.1] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectChannel(video.channelId)}
                className="flex items-center gap-3 cursor-pointer text-left min-w-0 group"
              >
                <ChannelAvatar
                  src={video.channelAvatarUrl}
                  name={video.channelTitle}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-[14px] sm:text-[15px] font-semibold truncate group-hover:underline">
                    {video.channelTitle}
                  </div>
                  <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa] font-mono-tabular truncate">
                    {[
                      video.categoryName,
                      formatShortDate(video.publishedAt),
                      formatRelativeDate(video.publishedAt),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleTranslateSubtitles}
                  disabled={captionsLoading}
                  className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    subtitleMode === 'ru' || subtitleMode === 'dual'
                      ? 'bg-[#ff0033] text-white'
                      : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                  }`}
                >
                  {translating || captionsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <YtCaptionsIcon className="w-5 h-5 shrink-0" filled={subtitleMode !== 'off'} />
                  )}
                  <span>
                    {subtitleMode === 'ru' || subtitleMode === 'dual'
                      ? 'Субтитры RU'
                      : 'Перевести (RU)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleVoiceover}
                  disabled={captionsLoading}
                  className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    voiceoverEnabled
                      ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                      : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                  }`}
                >
                  <YtVoiceIcon className="w-4 h-4 shrink-0" />
                  <span>Озвучка</span>
                </button>

                <button
                  type="button"
                  onClick={handleTranslateMeta}
                  disabled={metaTranslating}
                  className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    showTranslatedMeta
                      ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                      : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                  }`}
                >
                  {metaTranslating ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <YtTranslateIcon className="w-4 h-4 shrink-0" />
                  )}
                  <span>{showTranslatedMeta ? 'Оригинал' : 'Описание'}</span>
                </button>

                {cues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowTranscript((v) => !v)}
                    className={`h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      showTranscript
                        ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                        : 'bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16]'
                    }`}
                  >
                    <YtTranscriptIcon className="w-4 h-4 shrink-0" />
                    <span>Текст</span>
                  </button>
                )}

                <a
                  href={youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[13px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <YtExternalIcon className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">YouTube</span>
                </a>
              </div>
            </div>

            {translateError && (
              <p className="mt-2.5 text-[13px] text-red-600 dark:text-red-400">
                {translateError}
              </p>
            )}

            {/* Expandable description */}
            {displayDesc.trim() && (
              <div className="mt-4 rounded-xl bg-black/[0.04] dark:bg-[#212121] p-3.5 sm:p-4">
                <div className={descExpanded ? '' : 'line-clamp-3 sm:line-clamp-4 overflow-hidden'}>
                  <SafeDescription text={displayDesc} />
                </div>
                {displayDesc.length > 200 && (
                  <button
                    type="button"
                    onClick={() => setDescExpanded((v) => !v)}
                    className="mt-2 text-[13px] font-semibold hover:underline cursor-pointer"
                  >
                    {descExpanded ? 'Свернуть' : 'Ещё'}
                  </button>
                )}
              </div>
            )}

            {/* Synced interactive transcript */}
            {showTranscript && cues.length > 0 && (
              <div className="mt-4 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161616] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between">
                  <span className="text-[14px] font-semibold">
                    Субтитры {subtitleMode === 'ru' || subtitleMode === 'dual' ? '(перевод на русский)' : `(${sourceLang || 'EN'})`}
                  </span>
                  <span className="text-[12px] text-[#606060] dark:text-[#aaaaaa]">
                    Нажмите на строку, чтобы перейти
                  </span>
                </div>
                <div className="max-h-[340px] overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                  {cues.map((cue) => {
                    const isActive = cue.index === activeCueIndex;
                    const ru = translations[cue.index];
                    return (
                      <button
                        key={cue.index}
                        type="button"
                        onClick={() =>
                          setSeekRequest({ time: cue.start, seq: Date.now() })
                        }
                        className={`w-full px-4 py-2.5 text-left flex gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-black/[0.07] dark:bg-white/[0.1]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span className="text-[12px] font-mono-tabular text-[#065fd4] dark:text-[#3ea6ff] shrink-0 pt-0.5">
                          {formatSec(cue.start)}
                        </span>
                        <span className="text-[13.5px] leading-[1.45] min-w-0">
                          {ru ? (
                            <>
                              <span className="block text-[#0f0f0f] dark:text-[#f1f1f1]">{ru}</span>
                              {subtitleMode === 'dual' && (
                                <span className="block text-[12px] text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                                  {cue.text}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[#0f0f0f] dark:text-[#e0e0e0]">{cue.text}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <aside
          className={
            theater
              ? 'w-full px-3 sm:px-0 mt-2'
              : 'w-full lg:w-[360px] xl:w-[400px] shrink-0 px-3 sm:px-0'
          }
        >
          <h2 className="text-[15px] font-semibold mb-3">Далее из ленты</h2>
          {upNext.length === 0 ? (
            <p className="text-[13px] text-[#606060] dark:text-[#aaaaaa]">
              Других видео пока нет.
            </p>
          ) : (
            <div
              className={
                theater
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                  : 'flex flex-col gap-3'
              }
            >
              {upNext.map((item) => (
                <VideoCard
                  key={item.videoId}
                  video={item}
                  layout={theater ? 'grid' : 'compact'}
                  onWatch={onWatch}
                  onSelectChannel={onSelectChannel}
                />
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
