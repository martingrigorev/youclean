import { GoogleGenAI } from '@google/genai';
import type { CaptionCue, SegmentTranslateResponse, VideoCaptionsResponse } from '../src/types.ts';
import { db } from './db.ts';
import { isValidVideoId } from './youtube.ts';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const CAPTION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SEGMENT_SECONDS = 60;

// Free-tier models ordered by speed for on-the-fly translation with fallback on 503 spikes
const TRANSLATION_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Переводчик временно недоступен: не задан ключ Gemini в Settings → Secrets');
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b(503|429|500|502|504)\b|service_unavailable|high demand|overloaded|timeout/i.test(msg);
}

function formatFriendlyGeminiError(err: unknown, fallback: string): Error {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b|\b401\b/i.test(msg)) {
    return new Error('Проверьте ключ Gemini в Settings → Secrets');
  }
  if (/\b429\b|RESOURCE_EXHAUSTED/i.test(msg)) {
    return new Error('Превышен лимит запросов к переводчику. Попробуйте через минуту.');
  }
  if (/\b503\b|service_unavailable|high demand|overloaded/i.test(msg)) {
    return new Error('Сервис перевода временно перегружен. Повторите попытку через пару секунд.');
  }
  return new Error(msg && msg.length < 180 ? msg : fallback);
}

async function runGeminiJsonInteraction(params: {
  system_instruction: string;
  input:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'video'; uri: string }
      >;
  schema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGeminiClient();
  let lastError: unknown = null;

  for (let i = 0; i < TRANSLATION_MODELS.length; i += 1) {
    const model = TRANSLATION_MODELS[i];
    try {
      const interaction = await ai.interactions.create({
        model,
        system_instruction: params.system_instruction,
        input: params.input as never,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (text) return text;
    } catch (err) {
      lastError = err;
      console.warn(`[translator] ${model} failed:`, err instanceof Error ? err.message : err);
      if (!isRetryableGeminiError(err) && i < TRANSLATION_MODELS.length - 1) {
        // Still try backup model once just in case of model-specific error
        continue;
      }
    }
  }

  throw formatFriendlyGeminiError(lastError, 'Не удалось выполнить перевод');
}

interface YtCaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  name?: { simpleText?: string; runs?: Array<{ text?: string }> };
}

function decodeHtmlText(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPlayerResponse(html: string): Record<string, unknown> | null {
  const markers = ['var ytInitialPlayerResponse = ', 'ytInitialPlayerResponse = '];
  for (const marker of markers) {
    const start = html.indexOf(marker);
    if (start === -1) continue;
    const jsonStart = start + marker.length;
    const end = html.indexOf(';</script>', jsonStart);
    if (end === -1) continue;
    let raw = html.slice(jsonStart, end).trim();
    if (raw.endsWith(';')) raw = raw.slice(0, -1);
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      let depth = 0;
      let inStr = false;
      let escaped = false;
      for (let i = 0; i < raw.length; i += 1) {
        const ch = raw[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inStr = !inStr;
          continue;
        }
        if (inStr) continue;
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            try {
              return JSON.parse(raw.slice(0, i + 1)) as Record<string, unknown>;
            } catch {
              break;
            }
          }
        }
      }
    }
  }
  return null;
}

function parseJson3Events(payload: unknown): CaptionCue[] {
  const events = (
    payload as {
      events?: Array<{ tStartMs?: number; dDurationMs?: number; segs?: Array<{ utf8?: string }> }>;
    }
  )?.events;
  if (!Array.isArray(events)) return [];

  const rawFragments: Array<{ start: number; end: number; text: string }> = [];
  for (const ev of events) {
    if (!Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number') continue;
    const text = decodeHtmlText(ev.segs.map((s) => s.utf8 || '').join(''));
    if (!text) continue;
    const start = ev.tStartMs / 1000;
    const dur = Math.max(0.8, (ev.dDurationMs || 2500) / 1000);
    rawFragments.push({ start, end: start + dur, text });
  }

  if (rawFragments.length === 0) return [];

  const merged: CaptionCue[] = [];
  let buf = { start: rawFragments[0].start, end: rawFragments[0].end, text: rawFragments[0].text };

  for (let i = 1; i < rawFragments.length; i += 1) {
    const f = rawFragments[i];
    const gap = f.start - buf.end;
    const combinedLen = buf.text.length + 1 + f.text.length;
    const endsSentence = /[.!?…]["')\]]*$/.test(buf.text);

    if (!endsSentence && gap < 1.2 && combinedLen <= 92 && f.end - buf.start <= 5.8) {
      buf.text = `${buf.text} ${f.text}`;
      buf.end = Math.max(buf.end, f.end);
    } else {
      merged.push({
        index: merged.length,
        start: Number(buf.start.toFixed(2)),
        end: Number(Math.max(buf.end, Math.min(f.start, buf.start + 6)).toFixed(2)),
        text: buf.text,
      });
      buf = { start: f.start, end: f.end, text: f.text };
    }
  }

  merged.push({
    index: merged.length,
    start: Number(buf.start.toFixed(2)),
    end: Number(buf.end.toFixed(2)),
    text: buf.text,
  });

  for (let i = 0; i < merged.length - 1; i += 1) {
    if (merged[i].end > merged[i + 1].start) {
      merged[i].end = merged[i + 1].start;
    }
  }

  return merged;
}

function parseXmlCaptions(xml: string): CaptionCue[] {
  const regex = /<text\s+start=["']([^"']+)["'](?:\s+dur=["']([^"']+)["'])?[^>]*>([\s\S]*?)<\/text>/gi;
  const cues: CaptionCue[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const start = Number.parseFloat(match[1]);
    const dur = Number.parseFloat(match[2] || '2.5');
    const text = decodeHtmlText(match[3]);
    if (!Number.isFinite(start) || !text) continue;
    cues.push({
      index: cues.length,
      start: Number(start.toFixed(2)),
      end: Number((start + (Number.isFinite(dur) ? dur : 2.5)).toFixed(2)),
      text,
    });
  }
  return cues;
}

async function fetchTrackCues(baseUrl: string): Promise<CaptionCue[]> {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error('Недопустимый источник субтитров');
  }
  // Strict SSRF check: timedtext MUST come from YouTube
  if (
    parsed.protocol !== 'https:' ||
    (parsed.hostname !== 'www.youtube.com' && parsed.hostname !== 'youtube.com') ||
    !parsed.pathname.startsWith('/api/timedtext')
  ) {
    throw new Error('Недопустимый источник субтитров');
  }

  parsed.searchParams.set('fmt', 'json3');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(parsed.toString(), {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (!text.trim()) return [];
    if (text.trim().startsWith('{')) {
      return parseJson3Events(JSON.parse(text));
    }
    return parseXmlCaptions(text);
  } finally {
    clearTimeout(timer);
  }
}

function loadCachedTranslations(videoId: string): Record<number, string> {
  const transRows = db
    .prepare('SELECT cue_index, text FROM translated_cues WHERE video_id = ? AND target_lang = ?')
    .all(videoId, 'ru') as Array<{ cue_index: number; text: string }>;

  const translations: Record<number, string> = {};
  for (const r of transRows) {
    translations[r.cue_index] = r.text;
  }
  return translations;
}

function loadTranslatedSegments(videoId: string): number[] {
  const rows = db
    .prepare(
      'SELECT segment_start FROM translated_segments WHERE video_id = ? AND target_lang = ? ORDER BY segment_start ASC'
    )
    .all(videoId, 'ru') as Array<{ segment_start: number }>;
  return rows.map((r) => r.segment_start);
}

async function tryFetchDirectTimedText(videoId: string): Promise<{
  sourceLang: string;
  trackKind: string;
  cues: CaptionCue[];
  hasNativeRu: boolean;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9,ru;q=0.7',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const playerResp = extractPlayerResponse(html);
    const status = (playerResp?.playabilityStatus as { status?: string } | undefined)?.status;
    if (status === 'LOGIN_REQUIRED') {
      // YouTube bot-gate on datacenter IP; immediately use Gemini native video mode instead
      return null;
    }

    const captionsRoot = playerResp?.captions as
      | { playerCaptionsTracklistRenderer?: { captionTracks?: YtCaptionTrack[] } }
      | undefined;
    const tracks = captionsRoot?.playerCaptionsTracklistRenderer?.captionTracks || [];
    if (tracks.length === 0) return null;

    const manualEn = tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr');
    const autoEn = tracks.find((t) => t.languageCode?.startsWith('en'));
    const nativeRu = tracks.find((t) => t.languageCode?.startsWith('ru') && t.kind !== 'asr');
    const autoRu = tracks.find((t) => t.languageCode?.startsWith('ru'));
    const chosen = manualEn || autoEn || nativeRu || autoRu || tracks[0];
    if (!chosen?.baseUrl) return null;

    const cues = await fetchTrackCues(chosen.baseUrl);
    if (cues.length === 0) return null;

    return {
      sourceLang: chosen.languageCode || 'en',
      trackKind: chosen.kind || 'manual',
      cues,
      hasNativeRu: Boolean(nativeRu || autoRu),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getVideoCaptions(videoId: string): Promise<VideoCaptionsResponse> {
  if (!isValidVideoId(videoId)) {
    throw new Error('Некорректный ID видео');
  }

  const now = Date.now();
  const cached = db
    .prepare('SELECT source_lang, track_kind, cues_json, updated_at FROM caption_cache WHERE video_id = ? AND lang = ?')
    .get(videoId, 'primary') as
    | { source_lang: string; track_kind: string; cues_json: string; updated_at: number }
    | undefined;

  if (cached && now - cached.updated_at < CAPTION_TTL_MS) {
    let cues: CaptionCue[] = [];
    try {
      cues = JSON.parse(cached.cues_json) as CaptionCue[];
    } catch {
      cues = [];
    }
    const isGemini = cached.track_kind === 'gemini-video';
    return {
      sourceLang: cached.source_lang,
      cues,
      translations: loadCachedTranslations(videoId),
      hasNativeRu: cached.source_lang.startsWith('ru'),
      mode: isGemini ? 'gemini-video' : 'timedtext',
      translatedSegments: loadTranslatedSegments(videoId),
    };
  }

  // Try direct YouTube timedtext first (fast if available), otherwise switch cleanly to Gemini video mode
  const direct = await tryFetchDirectTimedText(videoId);
  if (direct && direct.cues.length > 0) {
    db.prepare(
      `INSERT OR REPLACE INTO caption_cache (video_id, lang, source_lang, track_kind, cues_json, updated_at)
       VALUES (?, 'primary', ?, ?, ?, ?)`
    ).run(videoId, direct.sourceLang, direct.trackKind, JSON.stringify(direct.cues), now);

    return {
      sourceLang: direct.sourceLang,
      cues: direct.cues,
      translations: loadCachedTranslations(videoId),
      hasNativeRu: direct.hasNativeRu,
      mode: 'timedtext',
      translatedSegments: [],
    };
  }

  // Gemini native video mode — always available even when YouTube bot-gates datacenter HTML fetches
  return {
    sourceLang: 'en',
    cues: [],
    translations: loadCachedTranslations(videoId),
    hasNativeRu: false,
    mode: 'gemini-video',
    translatedSegments: loadTranslatedSegments(videoId),
  };
}

export async function translateCueBatch(
  videoId: string,
  startIndex: number,
  count: number
): Promise<{ translated: Record<number, string> }> {
  if (!isValidVideoId(videoId)) {
    throw new Error('Некорректный ID видео');
  }

  const clampedStart = Math.max(0, Math.floor(startIndex));
  const clampedCount = Math.min(30, Math.max(1, Math.floor(count)));

  const cachedRow = db
    .prepare('SELECT source_lang, cues_json FROM caption_cache WHERE video_id = ? AND lang = ?')
    .get(videoId, 'primary') as { source_lang: string; cues_json: string } | undefined;

  if (!cachedRow) {
    throw new Error('Субтитры для этого видео ещё не загружены');
  }

  const allCues = JSON.parse(cachedRow.cues_json) as CaptionCue[];
  const slice = allCues.slice(clampedStart, clampedStart + clampedCount);
  if (slice.length === 0) {
    return { translated: {} };
  }

  const existingRows = db
    .prepare(
      `SELECT cue_index, text FROM translated_cues
       WHERE video_id = ? AND target_lang = 'ru' AND cue_index >= ? AND cue_index < ?`
    )
    .all(videoId, clampedStart, clampedStart + clampedCount) as Array<{ cue_index: number; text: string }>;

  const translated: Record<number, string> = {};
  for (const r of existingRows) {
    translated[r.cue_index] = r.text;
  }

  const missing = slice.filter((c) => !(c.index in translated));
  if (missing.length === 0) {
    return { translated };
  }

  const payload = missing.map((c) => ({ index: c.index, text: c.text }));
  const rawJson = await runGeminiJsonInteraction({
    system_instruction:
      'Ты синхронный переводчик субтитров YouTube с английского на естественный, живой и лаконичный русский язык. Сохраняй точные термины, смысл и ритм речи. Верни строго JSON-массив объектов { "index": number, "text": string } для каждого входного элемента.',
    input: `Переведи следующие строки субтитров на русский язык:\n${JSON.stringify(payload)}`,
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          text: { type: 'string' },
        },
        required: ['index', 'text'],
      },
    },
  });

  let parsed: Array<{ index: number; text: string }> = [];
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Не удалось разобрать перевод субтитров');
  }

  const now = Date.now();
  const upsert = db.prepare(
    `INSERT OR REPLACE INTO translated_cues (video_id, target_lang, cue_index, text, updated_at)
     VALUES (?, 'ru', ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    for (const item of parsed) {
      if (typeof item?.index === 'number' && typeof item?.text === 'string' && item.text.trim()) {
        const clean = item.text.trim();
        translated[item.index] = clean;
        upsert.run(videoId, item.index, clean, now);
      }
    }
  });
  tx();

  return { translated };
}

function formatSecLabel(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

// On-the-fly Gemini native YouTube URL transcription + Russian translation per 60s segment
export async function translateVideoSegment(
  videoId: string,
  requestedStartSec: number
): Promise<SegmentTranslateResponse> {
  if (!isValidVideoId(videoId)) {
    throw new Error('Некорректный ID видео');
  }

  const safeStart = Math.max(0, Math.floor(requestedStartSec / SEGMENT_SECONDS) * SEGMENT_SECONDS);
  const safeEnd = safeStart + SEGMENT_SECONDS;

  const existingSeg = db
    .prepare(
      'SELECT segment_start FROM translated_segments WHERE video_id = ? AND target_lang = ? AND segment_start = ?'
    )
    .get(videoId, 'ru', safeStart) as { segment_start: number } | undefined;

  const cachedRow = db
    .prepare('SELECT cues_json FROM caption_cache WHERE video_id = ? AND lang = ?')
    .get(videoId, 'primary') as { cues_json: string } | undefined;

  const currentCues: CaptionCue[] = cachedRow ? (JSON.parse(cachedRow.cues_json) as CaptionCue[]) : [];
  const currentTranslations = loadCachedTranslations(videoId);

  if (existingSeg) {
    return {
      cues: currentCues,
      translations: currentTranslations,
      translatedSegments: loadTranslatedSegments(videoId),
      segmentStart: safeStart,
      segmentEnd: safeEnd,
      addedCount: 0,
    };
  }

  const youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const rawJson = await runGeminiJsonInteraction({
    system_instruction:
      'Ты точный транскрибатор и синхронный переводчик видео YouTube на естественный русский язык. Разбивай звучащую речь на короткие субтитры по 3–6 секунд (до 90 символов). Все таймкоды start и end указывай в абсолютных секундах от НАЧАЛА всего видео (не обнуляй отсчёт!). Если речи на отрезке нет или видео уже закончилось, верни пустой массив []. Ничего не выдумывай.',
    input: [
      { type: 'video', uri: youtubeUrl },
      {
        type: 'text',
        text: `Расшифруй и переведи на русский язык речь ТОЛЬКО в интервале с ${formatSecLabel(safeStart)} (${safeStart} сек) до ${formatSecLabel(safeEnd)} (${safeEnd} сек). Верни строго JSON-массив объектов { "start": number, "end": number, "en": string, "ru": string }. Значения start и end должны лежать в диапазоне от ${safeStart} до ${safeEnd}.`,
      },
    ],
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          start: { type: 'number' },
          end: { type: 'number' },
          en: { type: 'string' },
          ru: { type: 'string' },
        },
        required: ['start', 'end', 'en', 'ru'],
      },
    },
  });

  let parsed: Array<{ start?: number; end?: number; en?: string; ru?: string }> = [];
  try {
    const val = JSON.parse(rawJson);
    if (Array.isArray(val)) parsed = val;
  } catch {
    throw new Error('Не удалось разобрать перевод фрагмента видео');
  }

  // Build normalized items within the requested segment window (with 2s tolerance on edges)
  const freshItems = parsed
    .map((item) => ({
      start: Number(item.start),
      end: Number(item.end),
      en: typeof item.en === 'string' ? item.en.trim() : '',
      ru: typeof item.ru === 'string' ? item.ru.trim() : '',
    }))
    .filter(
      (item) =>
        Number.isFinite(item.start) &&
        Number.isFinite(item.end) &&
        item.end > item.start &&
        item.start >= safeStart - 2 &&
        item.start <= safeEnd + 2 &&
        (item.ru.length > 0 || item.en.length > 0)
    )
    .sort((a, b) => a.start - b.start);

  // Merge fresh items with existing cached cues across all segments
  const combined: Array<{ start: number; end: number; en: string; ru: string }> = [];
  for (const cue of currentCues) {
    // Replace any old cues strictly inside this segment range to avoid duplicates
    if (cue.start >= safeStart && cue.start < safeEnd && freshItems.length > 0) continue;
    combined.push({
      start: cue.start,
      end: cue.end,
      en: cue.text,
      ru: currentTranslations[cue.index] || '',
    });
  }
  for (const item of freshItems) {
    combined.push({
      start: Number(Math.max(0, item.start).toFixed(2)),
      end: Number(Math.max(item.start + 0.5, item.end).toFixed(2)),
      en: item.en || item.ru,
      ru: item.ru || item.en,
    });
  }
  combined.sort((a, b) => a.start - b.start);

  // Prevent visual overlap between adjacent cues
  for (let i = 0; i < combined.length - 1; i += 1) {
    if (combined[i].end > combined[i + 1].start) {
      combined[i].end = Number(Math.max(combined[i].start + 0.3, combined[i + 1].start).toFixed(2));
    }
  }

  const nextCues: CaptionCue[] = combined.map((c, idx) => ({
    index: idx,
    start: c.start,
    end: c.end,
    text: c.en,
  }));
  const nextTranslations: Record<number, string> = {};
  combined.forEach((c, idx) => {
    if (c.ru) nextTranslations[idx] = c.ru;
  });

  const now = Date.now();
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR REPLACE INTO caption_cache (video_id, lang, source_lang, track_kind, cues_json, updated_at)
       VALUES (?, 'primary', 'en', 'gemini-video', ?, ?)`
    ).run(videoId, JSON.stringify(nextCues), now);

    db.prepare('DELETE FROM translated_cues WHERE video_id = ? AND target_lang = ?').run(
      videoId,
      'ru'
    );
    const insertTrans = db.prepare(
      `INSERT INTO translated_cues (video_id, target_lang, cue_index, text, updated_at)
       VALUES (?, 'ru', ?, ?, ?)`
    );
    for (const [idxStr, text] of Object.entries(nextTranslations)) {
      insertTrans.run(videoId, Number(idxStr), text, now);
    }

    db.prepare(
      `INSERT OR REPLACE INTO translated_segments (video_id, target_lang, segment_start, segment_end, cue_count, updated_at)
       VALUES (?, 'ru', ?, ?, ?, ?)`
    ).run(videoId, safeStart, safeEnd, freshItems.length, now);
  });
  tx();

  return {
    cues: nextCues,
    translations: nextTranslations,
    translatedSegments: loadTranslatedSegments(videoId),
    segmentStart: safeStart,
    segmentEnd: safeEnd,
    addedCount: freshItems.length,
  };
}

export async function translateVideoMeta(
  videoId: string,
  title: string,
  description: string
): Promise<{ title: string; description: string }> {
  if (!isValidVideoId(videoId)) {
    throw new Error('Некорректный ID видео');
  }

  const cached = db
    .prepare('SELECT title, description FROM translated_meta WHERE video_id = ? AND target_lang = ?')
    .get(videoId, 'ru') as { title: string; description: string } | undefined;

  if (cached) {
    return cached;
  }

  const rawJson = await runGeminiJsonInteraction({
    system_instruction:
      'Переведи заголовок и описание видео YouTube на естественный русский язык. Сохраняй ссылки, таймкоды и названия брендов без искажений. Верни JSON объект { "title": string, "description": string }.',
    input: JSON.stringify({
      title: title.slice(0, 260),
      description: description.slice(0, 2500),
    }),
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['title', 'description'],
    },
  });

  let parsed: { title?: string; description?: string } = {};
  try {
    parsed = JSON.parse(rawJson) as { title?: string; description?: string };
  } catch {
    throw new Error('Не удалось разобрать перевод описания');
  }

  const result = {
    title: parsed.title?.trim() || title,
    description: parsed.description?.trim() || description,
  };

  db.prepare(
    `INSERT OR REPLACE INTO translated_meta (video_id, target_lang, title, description, updated_at)
     VALUES (?, 'ru', ?, ?, ?)`
  ).run(videoId, result.title, result.description, Date.now());

  return result;
}
