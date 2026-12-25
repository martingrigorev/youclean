import type { ChannelSearchResult, ChannelUpdateSummary, FeedResponse, VideoItem } from '../src/types.ts';
import { db } from './db.ts';

const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{20,24}$/;
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const HANDLE_RE = /^@?[a-zA-Z0-9._\-\u0400-\u04FF]{1,64}$/;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const FEED_TTL_MS = 10 * 60 * 1000;
const RESOLVE_TTL_MS = 60 * 60 * 1000;
const SHORTS_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_RSS_CHANNELS = 60;

interface RawRssVideo {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string;
  _rssShort?: boolean;
}

const feedCache = new Map<string, { expiresAt: number; videos: RawRssVideo[]; channelTitle: string }>();
const resolveCache = new Map<string, { expiresAt: number; data: { channelId: string; title: string; handle: string; avatarUrl: string } }>();
const searchCache = new Map<string, { expiresAt: number; data: ChannelSearchResult[] }>();

export function isValidChannelId(id: unknown): id is string {
  return typeof id === 'string' && CHANNEL_ID_RE.test(id);
}

export function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && VIDEO_ID_RE.test(id);
}

export function sanitizeHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    return sanitizeHttpsUrl(`https:${trimmed}`);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? decodeXmlEntities(match[1].trim()) : '';
}

function extractLinkHref(block: string): string {
  const match =
    block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i) ||
    block.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']alternate["']/i);
  return match ? decodeXmlEntities(match[1]) : '';
}

async function fetchYoutubeText(pathAndQuery: string, timeoutMs = 6500): Promise<string> {
  const target = new URL(pathAndQuery, 'https://www.youtube.com');
  if (target.origin !== 'https://www.youtube.com' || target.protocol !== 'https:') {
    throw new Error('Запрещённый адрес');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
        Accept: 'text/html,application/xml,application/atom+xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    const finalUrl = new URL(res.url);
    if (finalUrl.hostname !== 'www.youtube.com' && finalUrl.hostname !== 'youtube.com') {
      throw new Error('Неожиданное перенаправление');
    }
    if (!res.ok) {
      throw new Error(`YouTube HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeShortByText(title: string, description: string, linkHref: string): boolean {
  if (/\/shorts\//i.test(linkHref)) return true;
  const hashtagRe = /(^|\s)#(shorts?|шортс|шорт)\b/i;
  if (hashtagRe.test(title)) return true;
  if (hashtagRe.test(description.slice(0, 400))) return true;
  return false;
}

function looksLikeLiveOrPremiere(title: string): boolean {
  return /(^|\s)(прямой эфир|стрим|live stream|livestream|трансляция)\b/i.test(title);
}

function looksLikeAdOrPromo(title: string): boolean {
  return /(^|\s)(#ad|#реклама|#sponsored|трейлер канала)\b/i.test(title);
}

async function isShortVideoCached(videoId: string): Promise<boolean> {
  if (!isValidVideoId(videoId)) return false;
  const now = Date.now();
  const cached = db
    .prepare('SELECT is_short, checked_at FROM shorts_cache WHERE video_id = ?')
    .get(videoId) as { is_short: number; checked_at: number } | undefined;

  if (cached && now - cached.checked_at < SHORTS_CACHE_TTL_MS) {
    return cached.is_short === 1;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${videoId}`, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    const isShort = res.status === 200;
    db.prepare(
      'INSERT OR REPLACE INTO shorts_cache (video_id, is_short, checked_at) VALUES (?, ?, ?)'
    ).run(videoId, isShort ? 1 : 0, now);
    return isShort;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchChannelRss(channelId: string): Promise<{ videos: RawRssVideo[]; channelTitle: string }> {
  const cached = feedCache.get(channelId);
  if (cached && cached.expiresAt > Date.now()) {
    return { videos: cached.videos, channelTitle: cached.channelTitle };
  }

  const xml = await fetchYoutubeText(`/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`);
  const feedTitleMatch = xml.match(/<title>([\s\S]*?)<\/title>/i);
  const channelTitle = feedTitleMatch ? decodeXmlEntities(feedTitleMatch[1].trim()) : channelId;

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  const videos: RawRssVideo[] = [];

  for (const entry of entries) {
    const videoId = extractTag(entry, 'yt:videoId');
    if (!isValidVideoId(videoId)) continue;

    const title = extractTag(entry, 'title');
    const publishedAt = extractTag(entry, 'published') || extractTag(entry, 'updated');
    const description = extractTag(entry, 'media:description').slice(0, 4000);
    const authorName = extractTag(entry, 'name') || channelTitle;
    const linkHref = extractLinkHref(entry);

    videos.push({
      videoId,
      channelId,
      channelTitle: authorName,
      title: title || 'Без названия',
      description,
      publishedAt: publishedAt || new Date().toISOString(),
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      _rssShort: Boolean(linkHref && /\/shorts\//i.test(linkHref)),
    });
  }

  feedCache.set(channelId, {
    expiresAt: Date.now() + FEED_TTL_MS,
    videos,
    channelTitle,
  });

  return { videos, channelTitle };
}

export interface LibraryChannelMeta {
  channelId: string;
  title: string;
  avatarUrl: string;
  categoryId: number | null;
  categoryName: string;
}

export async function getFilteredLibraryFeed(options: {
  channels: LibraryChannelMeta[];
  filterShorts: boolean;
  hideLive: boolean;
  blockedKeywords: string;
  lastAckAt: number;
  seenVideoIds: Set<string>;
  forceRefresh?: boolean;
}): Promise<FeedResponse> {
  const validChannels = options.channels
    .filter((c) => isValidChannelId(c.channelId))
    .slice(0, MAX_RSS_CHANNELS);

  if (validChannels.length === 0) {
    return {
      videos: [],
      channelUpdates: [],
      newTotal: 0,
      filteredShortsCount: 0,
      filteredNoiseCount: 0,
      failedChannels: [],
      updatedAt: Date.now(),
      cached: true,
    };
  }

  if (options.forceRefresh) {
    for (const ch of validChannels) {
      feedCache.delete(ch.channelId);
    }
  }

  const allCached = validChannels.every((ch) => {
    const item = feedCache.get(ch.channelId);
    return item && item.expiresAt > Date.now();
  });

  const metaMap = new Map<string, LibraryChannelMeta>();
  for (const ch of validChannels) metaMap.set(ch.channelId, ch);

  const failedChannels: string[] = [];
  const rawVideos: RawRssVideo[] = [];

  const BATCH_SIZE = 6;
  for (let i = 0; i < validChannels.length; i += BATCH_SIZE) {
    const batch = validChannels.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(batch.map((ch) => fetchChannelRss(ch.channelId)));
    settled.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        rawVideos.push(...result.value.videos);
      } else {
        failedChannels.push(batch[idx].channelId);
      }
    });
  }

  rawVideos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const keywords = options.blockedKeywords
    .split(/[,;\n]+/)
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2 && k.length <= 40);

  let filteredShortsCount = 0;
  let filteredNoiseCount = 0;
  const afterTextFilters: RawRssVideo[] = [];

  for (const video of rawVideos) {
    const lowerTitle = video.title.toLowerCase();

    if (options.filterShorts && (video._rssShort || looksLikeShortByText(video.title, video.description, ''))) {
      filteredShortsCount += 1;
      continue;
    }
    if (options.hideLive && looksLikeLiveOrPremiere(video.title)) {
      filteredNoiseCount += 1;
      continue;
    }
    if (looksLikeAdOrPromo(video.title)) {
      filteredNoiseCount += 1;
      continue;
    }
    if (keywords.length > 0 && keywords.some((kw) => lowerTitle.includes(kw))) {
      filteredNoiseCount += 1;
      continue;
    }

    afterTextFilters.push(video);
  }

  const keptRaw: RawRssVideo[] = [];
  if (options.filterShorts) {
    const candidatesToProbe = afterTextFilters.slice(0, 60);
    const remaining = afterTextFilters.slice(60);
    const SHORT_BATCH = 8;
    for (let i = 0; i < candidatesToProbe.length; i += SHORT_BATCH) {
      const batch = candidatesToProbe.slice(i, i + SHORT_BATCH);
      const flags = await Promise.all(batch.map((v) => isShortVideoCached(v.videoId)));
      batch.forEach((v, idx) => {
        if (flags[idx]) {
          filteredShortsCount += 1;
        } else {
          keptRaw.push(v);
        }
      });
    }
    keptRaw.push(...remaining);
  } else {
    keptRaw.push(...afterTextFilters);
  }

  // On very first visit (lastAckAt === 0), treat uploads from the last 72h as "new updates"
  const newThresholdTs =
    options.lastAckAt > 0 ? options.lastAckAt : Date.now() - 72 * 60 * 60 * 1000;

  let newTotal = 0;
  const videos: VideoItem[] = keptRaw.slice(0, 150).map((v) => {
    const meta = metaMap.get(v.channelId);
    const pubTs = Date.parse(v.publishedAt) || 0;
    const isSeen = options.seenVideoIds.has(v.videoId);
    const isNew = !isSeen && pubTs > newThresholdTs;
    if (isNew) newTotal += 1;

    return {
      videoId: v.videoId,
      channelId: v.channelId,
      channelTitle: meta?.title || v.channelTitle,
      channelAvatarUrl: meta?.avatarUrl || '',
      categoryId: meta?.categoryId ?? null,
      categoryName: meta?.categoryName || '',
      title: v.title,
      description: v.description,
      publishedAt: v.publishedAt,
      thumbnailUrl: v.thumbnailUrl,
      isNew,
      isSeen,
    };
  });

  // Sort strictly newest updates first
  videos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  // Build per-channel update summary sorted by freshest upload first
  const summaryMap = new Map<string, ChannelUpdateSummary>();
  for (const v of videos) {
    const existing = summaryMap.get(v.channelId);
    if (!existing) {
      summaryMap.set(v.channelId, {
        channelId: v.channelId,
        title: v.channelTitle,
        avatarUrl: v.channelAvatarUrl || '',
        categoryId: v.categoryId,
        categoryName: v.categoryName,
        latestPublishedAt: v.publishedAt,
        newCount: v.isNew ? 1 : 0,
        latestTitle: v.title,
      });
    } else if (v.isNew) {
      existing.newCount += 1;
    }
  }

  const channelUpdates = [...summaryMap.values()].sort(
    (a, b) => Date.parse(b.latestPublishedAt) - Date.parse(a.latestPublishedAt)
  );

  return {
    videos,
    channelUpdates,
    newTotal,
    filteredShortsCount,
    filteredNoiseCount,
    failedChannels,
    updatedAt: Date.now(),
    cached: allCached,
  };
}

function parseChannelInput(input: string): { type: 'id' | 'handle' | 'path'; value: string } | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 240) return null;

  if (CHANNEL_ID_RE.test(trimmed)) {
    return { type: 'id', value: trimmed };
  }

  if (trimmed.startsWith('@') && HANDLE_RE.test(trimmed)) {
    return { type: 'handle', value: trimmed };
  }

  if (/^https?:\/\//i.test(trimmed) || /^(www\.)?youtube\.com\//i.test(trimmed)) {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withProto);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'www.youtube.com' && host !== 'youtube.com' && host !== 'm.youtube.com') {
        return null;
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length === 0) return null;
      if (segments[0] === 'channel' && isValidChannelId(segments[1])) {
        return { type: 'id', value: segments[1] };
      }
      if (segments[0].startsWith('@')) {
        return { type: 'handle', value: decodeURIComponent(segments[0]) };
      }
      if ((segments[0] === 'c' || segments[0] === 'user') && segments[1]) {
        return { type: 'path', value: `/${segments[0]}/${encodeURIComponent(decodeURIComponent(segments[1]))}` };
      }
    } catch {
      return null;
    }
    return null;
  }

  if (HANDLE_RE.test(trimmed)) {
    return { type: 'handle', value: `@${trimmed}` };
  }

  return null;
}

function extractMeta(html: string, attr: 'property' | 'name', key: string): string {
  const re1 = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${key}["']`, 'i');
  const match = html.match(re1) || html.match(re2);
  return match ? decodeXmlEntities(match[1].trim()) : '';
}

export async function resolveChannel(input: string): Promise<{
  channelId: string;
  title: string;
  handle: string;
  avatarUrl: string;
}> {
  const parsed = parseChannelInput(input);
  if (!parsed) {
    throw new Error('Укажите ссылку на канал YouTube, @handle или ID формата UC...');
  }

  const cacheKey = `${parsed.type}:${parsed.value.toLowerCase()}`;
  const cached = resolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const path =
    parsed.type === 'id'
      ? `/channel/${encodeURIComponent(parsed.value)}`
      : parsed.type === 'handle'
        ? `/${encodeURIComponent(parsed.value)}`
        : parsed.value;

  const html = await fetchYoutubeText(path, 7000);

  let channelId = parsed.type === 'id' ? parsed.value : '';
  if (!channelId) {
    const idMatch =
      html.match(/<meta\s+itemprop=["']channelId["']\s+content=["'](UC[a-zA-Z0-9_-]{20,24})["']/i) ||
      html.match(/<link\s+rel=["']canonical["']\s+href=["']https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{20,24})["']/i) ||
      html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,24})"/);
    if (idMatch) channelId = idMatch[1];
  }

  if (!isValidChannelId(channelId)) {
    throw new Error('Канал не найден на YouTube');
  }

  const rawTitle = extractMeta(html, 'property', 'og:title') || extractMeta(html, 'name', 'title') || channelId;
  const title = rawTitle.replace(/\s*-\s*YouTube$/i, '').trim() || channelId;
  const avatarUrl = sanitizeHttpsUrl(extractMeta(html, 'property', 'og:image'));
  const handleMatch = html.match(/"canonicalBaseUrl":"\/(@[^"]+)"/);
  const handle = handleMatch ? handleMatch[1] : parsed.type === 'handle' ? parsed.value : '';

  const data = { channelId, title, handle, avatarUrl };
  resolveCache.set(cacheKey, { expiresAt: Date.now() + RESOLVE_TTL_MS, data });
  resolveCache.set(`id:${channelId.toLowerCase()}`, { expiresAt: Date.now() + RESOLVE_TTL_MS, data });
  return data;
}

function collectChannelRenderers(node: unknown, out: ChannelSearchResult[], depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 14 || out.length >= 16) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectChannelRenderers(item, out, depth + 1);
      if (out.length >= 16) break;
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  if (obj.channelRenderer && typeof obj.channelRenderer === 'object') {
    const cr = obj.channelRenderer as Record<string, unknown>;
    const channelId = typeof cr.channelId === 'string' ? cr.channelId : '';
    if (isValidChannelId(channelId) && !out.some((c) => c.channelId === channelId)) {
      const titleObj = cr.title as { simpleText?: string; runs?: Array<{ text?: string }> } | undefined;
      const title = titleObj?.simpleText || titleObj?.runs?.map((r) => r.text || '').join('') || channelId;

      const subObj = cr.videoCountText as { simpleText?: string } | undefined;
      const handleObj = cr.subscriberCountText as { simpleText?: string } | undefined;
      const subscriberText =
        (handleObj?.simpleText && handleObj.simpleText.startsWith('@') ? '' : handleObj?.simpleText) ||
        subObj?.simpleText ||
        '';
      const handle =
        handleObj?.simpleText && handleObj.simpleText.startsWith('@')
          ? handleObj.simpleText
          : (cr.navigationEndpoint as { browseEndpoint?: { canonicalBaseUrl?: string } } | undefined)
              ?.browseEndpoint?.canonicalBaseUrl?.replace(/^\//, '') || '';

      const thumbs = (cr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails || [];
      const bestThumb = thumbs.length > 0 ? sanitizeHttpsUrl(thumbs[thumbs.length - 1].url) : '';

      const descRuns = (cr.descriptionSnippet as { runs?: Array<{ text?: string }> } | undefined)?.runs || [];
      const description = descRuns.map((r) => r.text || '').join('').trim();

      out.push({
        channelId,
        title,
        handle: handle.startsWith('@') ? handle : '',
        avatarUrl: bestThumb,
        description,
        subscriberText,
      });
    }
    return;
  }

  for (const val of Object.values(obj)) {
    collectChannelRenderers(val, out, depth + 1);
    if (out.length >= 16) break;
  }
}

export async function searchChannels(query: string): Promise<ChannelSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2 || trimmed.length > 80) return [];

  const key = trimmed.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const html = await fetchYoutubeText(
    `/results?search_query=${encodeURIComponent(trimmed)}&sp=EgIQAg%3D%3D`,
    7000
  );

  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) return [];
  const jsonStart = start + marker.length;
  const end = html.indexOf(';</script>', jsonStart);
  if (end === -1) return [];

  try {
    const parsed = JSON.parse(html.slice(jsonStart, end));
    const results: ChannelSearchResult[] = [];
    collectChannelRenderers(parsed, results);
    searchCache.set(key, { expiresAt: Date.now() + 20 * 60 * 1000, data: results });
    return results;
  } catch {
    return [];
  }
}

export function buildCategorySearchQuery(categoryName: string, lang: 'ru' | 'en' | 'es' = 'ru'): string {
  const normalized = categoryName.trim().toLowerCase();
  const queryMapRu: Record<string, string> = {
    'технологии': 'технологии обзоры разборы',
    'наука': 'наука научпоп лекции',
    'техника': 'техника инженерия механизмы',
    'diy': 'diy самоделки мастерская своими руками',
    'история': 'история документальный канал',
    'философия': 'философия лекции мыслители',
    'книги': 'книги обзоры литература',
  };
  const queryMapEn: Record<string, string> = {
    'технологии': 'technology engineering explained',
    'наука': 'science educational documentary',
    'техника': 'mechanical engineering machines',
    'diy': 'diy workshop making projects',
    'история': 'history documentary channel',
    'философия': 'philosophy video essay lectures',
    'книги': 'book reviews literature analysis',
  };
  const queryMapEs: Record<string, string> = {
    'технологии': 'tecnologia ciencia divulgacion canal',
    'наука': 'ciencia divulgacion documental espanol',
    'техника': 'ingenieria mecanica maquinas explicado',
    'diy': 'bricolaje diy taller proyectos caseros',
    'история': 'historia documental canal espanol',
    'философия': 'filosofia ensayo conferencias espanol',
    'книги': 'libros resenas literatura analisis',
  };
  if (lang === 'en') {
    return queryMapEn[normalized] || `${categoryName.trim()} channel`;
  }
  if (lang === 'es') {
    return queryMapEs[normalized] || `${categoryName.trim()} canal`;
  }
  return queryMapRu[normalized] || `${categoryName.trim()} канал`;
}
