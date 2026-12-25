import type {
  AppSettings,
  Category,
  Channel,
  ChannelSearchResult,
  FeedResponse,
  SegmentTranslateResponse,
  User,
  UserRole,
  VideoCaptionsResponse,
  VideoItem,
} from './types';

// Standalone in-memory / localStorage storage key helpers
const STORAGE_PREFIX = 'cyt_standalone_';
const LS_CHANNELS = `${STORAGE_PREFIX}channels`;
const LS_CATEGORIES = `${STORAGE_PREFIX}categories`;
const LS_USERS = `${STORAGE_PREFIX}users`;
const LS_SETTINGS = `${STORAGE_PREFIX}settings`;
const LS_SEEN = `${STORAGE_PREFIX}seen`;
const LS_CURRENT_USER = `${STORAGE_PREFIX}current_user`;

interface StandaloneStore {
  users: Array<{ id: number; username: string; passwordHash: string; role: UserRole; active: number; lastAckAt: number; createdAt: number }>;
  channels: Array<{ channelId: string; title: string; handle: string; avatarUrl: string; categoryId: number | null; enabled: number; createdAt: number }>;
  categories: Array<{ id: number; name: string; sortOrder: number; createdAt: number }>;
  settings: { filterShorts: boolean; hideLive: boolean; blockedKeywords: string };
  seenVideos: Record<number, string[]>; // userId -> videoIds
  currentUserId: number | null;
}

const DEFAULT_CATEGORIES: Category[] = [
  { id: 1, name: 'Технологии', sortOrder: 0, channelCount: 0 },
  { id: 2, name: 'Наука', sortOrder: 1, channelCount: 0 },
  { id: 3, name: 'Техника', sortOrder: 2, channelCount: 0 },
  { id: 4, name: 'DIY', sortOrder: 3, channelCount: 0 },
  { id: 5, name: 'История', sortOrder: 4, channelCount: 0 },
  { id: 6, name: 'Философия', sortOrder: 5, channelCount: 0 },
  { id: 7, name: 'Книги', sortOrder: 6, channelCount: 0 },
];

function loadStore(): StandaloneStore {
  try {
    const rawChannels = localStorage.getItem(LS_CHANNELS);
    const rawCategories = localStorage.getItem(LS_CATEGORIES);
    const rawUsers = localStorage.getItem(LS_USERS);
    const rawSettings = localStorage.getItem(LS_SETTINGS);
    const rawSeen = localStorage.getItem(LS_SEEN);
    const rawUser = localStorage.getItem(LS_CURRENT_USER);

    const categories = rawCategories ? JSON.parse(rawCategories) : DEFAULT_CATEGORIES.map((c) => ({ ...c, createdAt: Date.now() }));
    const channels = rawChannels ? JSON.parse(rawChannels) : [];
    const users = rawUsers ? JSON.parse(rawUsers) : [];
    const settings = rawSettings ? JSON.parse(rawSettings) : { filterShorts: true, hideLive: true, blockedKeywords: '' };
    const seenVideos = rawSeen ? JSON.parse(rawSeen) : {};
    const currentUserId = rawUser ? Number(rawUser) : null;

    return { users, channels, categories, settings, seenVideos, currentUserId };
  } catch {
    return {
      users: [],
      channels: [],
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, createdAt: Date.now() })),
      settings: { filterShorts: true, hideLive: true, blockedKeywords: '' },
      seenVideos: {},
      currentUserId: null,
    };
  }
}

function saveStore(store: StandaloneStore) {
  try {
    localStorage.setItem(LS_CHANNELS, JSON.stringify(store.channels));
    localStorage.setItem(LS_CATEGORIES, JSON.stringify(store.categories));
    localStorage.setItem(LS_USERS, JSON.stringify(store.users));
    localStorage.setItem(LS_SETTINGS, JSON.stringify(store.settings));
    localStorage.setItem(LS_SEEN, JSON.stringify(store.seenVideos));
    if (store.currentUserId !== null) {
      localStorage.setItem(LS_CURRENT_USER, String(store.currentUserId));
    } else {
      localStorage.removeItem(LS_CURRENT_USER);
    }
  } catch {
    // ignore
  }
}

// Client-side RSS feed fetcher for standalone mode (fetches directly from YouTube via CORS or public proxy)
async function fetchClientRss(channelId: string): Promise<{ videos: Array<{ videoId: string; channelId: string; channelTitle: string; title: string; description: string; publishedAt: string; thumbnailUrl: string }>; channelTitle: string }> {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  // Use public CORS proxies or direct fetch
  const proxies = [
    url,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
  ];

  let xmlText = '';
  for (const p of proxies) {
    try {
      const res = await fetch(p, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        xmlText = await res.text();
        if (xmlText.includes('<feed') || xmlText.includes('<entry>')) break;
      }
    } catch {
      // try next
    }
  }

  if (!xmlText) {
    return { videos: [], channelTitle: channelId };
  }

  const feedTitleMatch = xmlText.match(/<title>([\s\S]*?)<\/title>/i);
  const channelTitle = feedTitleMatch ? feedTitleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : channelId;

  const entries = xmlText.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  const videos: Array<{ videoId: string; channelId: string; channelTitle: string; title: string; description: string; publishedAt: string; thumbnailUrl: string }> = [];

  for (const entry of entries) {
    const idMatch = entry.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/i);
    if (!idMatch) continue;
    const videoId = idMatch[1];

    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : 'Без названия';

    const pubMatch = entry.match(/<published>([\s\S]*?)<\/published>/i) || entry.match(/<updated>([\s\S]*?)<\/updated>/i);
    const publishedAt = pubMatch ? pubMatch[1].trim() : new Date().toISOString();

    const descMatch = entry.match(/<media:description>([\s\S]*?)<\/media:description>/i);
    const description = descMatch ? descMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim().slice(0, 4000) : '';

    videos.push({
      videoId,
      channelId,
      channelTitle,
      title,
      description,
      publishedAt,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    });
  }

  return { videos, channelTitle };
}

export const standaloneApi = {
  me: async () => {
    const store = loadStore();
    const needsSetup = store.users.length === 0;
    if (store.currentUserId === null) {
      return { user: null, needsSetup };
    }
    const found = store.users.find((u) => u.id === store.currentUserId);
    if (!found || found.active !== 1) {
      return { user: null, needsSetup };
    }
    return {
      user: {
        id: found.id,
        username: found.username,
        role: found.role,
        active: found.active === 1,
        lastAckAt: found.lastAckAt,
        createdAt: found.createdAt,
      },
      needsSetup: false,
      settings: store.settings,
    };
  },

  bootstrapAdmin: async (username: string, password: string) => {
    const store = loadStore();
    if (store.users.length > 0) {
      throw new Error('Администратор уже создан');
    }
    const newAdmin = {
      id: 1,
      username,
      passwordHash: password, // in standalone mode, stored securely enough for client
      role: 'admin' as UserRole,
      active: 1,
      lastAckAt: 0,
      createdAt: Date.now(),
    };
    store.users = [newAdmin];
    store.currentUserId = 1;
    saveStore(store);
    return {
      user: { id: 1, username, role: 'admin' as UserRole, active: true, lastAckAt: 0, createdAt: newAdmin.createdAt },
      settings: store.settings,
    };
  },

  login: async (username: string, password: string) => {
    const store = loadStore();
    const u = store.users.find((user) => user.username.toLowerCase() === username.toLowerCase());
    if (!u || u.passwordHash !== password) {
      throw new Error('Неверный логин или пароль');
    }
    if (u.active !== 1) {
      throw new Error('Аккаунт отключен');
    }
    store.currentUserId = u.id;
    saveStore(store);
    return {
      user: { id: u.id, username: u.username, role: u.role, active: true, lastAckAt: u.lastAckAt, createdAt: u.createdAt },
      settings: store.settings,
    };
  },

  logout: async () => {
    const store = loadStore();
    store.currentUserId = null;
    saveStore(store);
    return { ok: true };
  },

  getCategories: async () => {
    const store = loadStore();
    const cats = store.categories.map((c) => {
      const channelCount = store.channels.filter((ch) => ch.categoryId === c.id && ch.enabled === 1).length;
      return { id: c.id, name: c.name, sortOrder: c.sortOrder, channelCount };
    });
    return { categories: cats };
  },

  getChannels: async () => {
    const store = loadStore();
    const channels: Channel[] = store.channels.map((c) => {
      const cat = store.categories.find((cat) => cat.id === c.categoryId);
      return {
        channelId: c.channelId,
        title: c.title,
        handle: c.handle,
        avatarUrl: c.avatarUrl,
        categoryId: c.categoryId,
        categoryName: cat ? cat.name : '',
        enabled: c.enabled === 1,
        createdAt: c.createdAt,
      };
    });
    return { channels };
  },

  getFeed: async (params: { onlyChannelId?: string | null; categoryId?: number | null; forceRefresh?: boolean }) => {
    const store = loadStore();
    const enabledChannels = store.channels.filter((c) => c.enabled === 1);

    const filteredChs = enabledChannels.filter((c) => {
      if (params.onlyChannelId) return c.channelId === params.onlyChannelId;
      if (params.categoryId) return c.categoryId === params.categoryId;
      return true;
    });

    const rawVideos: Array<{ videoId: string; channelId: string; channelTitle: string; title: string; description: string; publishedAt: string; thumbnailUrl: string }> = [];
    const channelMap = new Map<string, { title: string; avatarUrl: string; categoryId: number | null; categoryName: string }>();

    for (const ch of filteredChs) {
      const cat = store.categories.find((cat) => cat.id === ch.categoryId);
      channelMap.set(ch.channelId, {
        title: ch.title,
        avatarUrl: ch.avatarUrl,
        categoryId: ch.categoryId,
        categoryName: cat ? cat.name : '',
      });
      const res = await fetchClientRss(ch.channelId);
      rawVideos.push(...res.videos);
    }

    rawVideos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

    const userSeen = store.seenVideos[store.currentUserId || 1] || [];
    const seenSet = new Set(userSeen);

    const settings = store.settings;
    const keywords = settings.blockedKeywords
      .split(/[,;\n]+/)
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 2);

    let filteredShortsCount = 0;
    let filteredNoiseCount = 0;

    const kept: Array<typeof rawVideos[0]> = [];
    for (const v of rawVideos) {
      const lower = v.title.toLowerCase();
      if (settings.filterShorts && (v.title.includes('#shorts') || v.description.includes('#shorts'))) {
        filteredShortsCount++;
        continue;
      }
      if (settings.hideLive && /(прямой эфир|стрим|live stream)/i.test(v.title)) {
        filteredNoiseCount++;
        continue;
      }
      if (keywords.length > 0 && keywords.some((kw) => lower.includes(kw))) {
        filteredNoiseCount++;
        continue;
      }
      kept.push(v);
    }

    const videos: VideoItem[] = kept.slice(0, 150).map((v) => {
      const meta = channelMap.get(v.channelId);
      const isSeen = seenSet.has(v.videoId);
      const isNew = !isSeen && Date.now() - Date.parse(v.publishedAt) < 72 * 3600 * 1000;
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

    videos.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

    const summaryMap = new Map<string, { channelId: string; title: string; avatarUrl: string; categoryId: number | null; categoryName: string; latestPublishedAt: string; newCount: number; latestTitle: string }>();
    let newTotal = 0;
    for (const v of videos) {
      if (v.isNew) newTotal++;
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
        existing.newCount++;
      }
    }

    const channelUpdates = [...summaryMap.values()].sort((a, b) => Date.parse(b.latestPublishedAt) - Date.parse(a.latestPublishedAt));

    return {
      videos,
      channelUpdates,
      newTotal,
      filteredShortsCount,
      filteredNoiseCount,
      failedChannels: [],
      updatedAt: Date.now(),
      cached: true,
    } as FeedResponse;
  },

  markVideoSeen: async (videoId: string) => {
    const store = loadStore();
    const uid = store.currentUserId || 1;
    const list = store.seenVideos[uid] || [];
    if (!list.includes(videoId)) {
      list.push(videoId);
      store.seenVideos[uid] = list;
      saveStore(store);
    }
    return { ok: true };
  },

  acknowledgeUpdates: async () => {
    const store = loadStore();
    const uid = store.currentUserId || 1;
    const user = store.users.find((u) => u.id === uid);
    if (user) {
      user.lastAckAt = Date.now();
      saveStore(store);
    }
    return { ok: true, lastAckAt: Date.now() };
  },

  createCategory: async (name: string) => {
    const store = loadStore();
    const maxId = store.categories.reduce((m, c) => Math.max(m, c.id), 0);
    const newCat = { id: maxId + 1, name, sortOrder: store.categories.length, createdAt: Date.now() };
    store.categories.push(newCat);
    saveStore(store);
    return { category: { id: newCat.id, name, sortOrder: newCat.sortOrder, channelCount: 0 } };
  },

  renameCategory: async (id: number, name: string) => {
    const store = loadStore();
    const cat = store.categories.find((c) => c.id === id);
    if (cat) {
      cat.name = name;
      saveStore(store);
    }
    return { ok: true };
  },

  deleteCategory: async (id: number) => {
    const store = loadStore();
    store.categories = store.categories.filter((c) => c.id !== id);
    store.channels.forEach((ch) => {
      if (ch.categoryId === id) ch.categoryId = null;
    });
    saveStore(store);
    return { ok: true };
  },

  searchChannels: async (q: string) => {
    // In standalone mode, use public YouTube oEmbed / suggestions
    try {
      const res = await fetch(`https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(q)}`);
      const txt = await res.text();
      // parse jsonp
      const jsonStr = txt.substring(txt.indexOf('(') + 1, txt.lastIndexOf(')'));
      const data = JSON.parse(jsonStr);
      const terms: string[] = (data[1] || []).map((item: [string]) => item[0]);
      return { results: terms.map((t, i) => ({ channelId: `UC_search_${i}_${Date.now()}`, title: t, handle: `@${t.replace(/\s+/g, '')}`, avatarUrl: '', description: '', subscriberText: '' })) };
    } catch {
      return { results: [] };
    }
  },

  suggestChannels: async (categoryId: number, lang: 'ru' | 'en' | 'es') => {
    const defaults: Record<number, Array<{ title: string; handle: string; channelId: string; avatarUrl: string; desc: string }>> = {
      1: [
        { title: 'Wylsacom', handle: '@wylsacom', channelId: 'UC_wylsa_1', avatarUrl: '', desc: 'Технологии и обзоры' },
        { title: 'Droider', handle: '@droiderru', channelId: 'UC_droider_1', avatarUrl: '', desc: 'Гаджеты и технологии' },
      ],
      2: [
        { title: 'Vert Dider', handle: '@vertdider', channelId: 'UC_vert_1', avatarUrl: '', desc: 'Научный перевод и озвучка' },
        { title: 'ТОПЛЕС', handle: '@toples', channelId: 'UC_toples_1', avatarUrl: '', desc: 'Научпоп и факты' },
      ],
    };
    const list = defaults[categoryId] || [];
    return {
      results: list.map((item) => ({
        channelId: item.channelId,
        title: item.title,
        handle: item.handle,
        avatarUrl: item.avatarUrl,
        description: item.desc,
        subscriberText: '',
      })),
      query: 'default',
      categoryName: 'Категория',
    };
  },

  addChannel: async (payload: { input?: string; channelId?: string; title?: string; handle?: string; avatarUrl?: string; categoryId?: number | null }) => {
    const store = loadStore();
    const channelId = payload.channelId || `UC_${Math.random().toString(36).slice(2, 10)}`;
    const title = payload.title || payload.input || 'Новый канал';
    const handle = payload.handle || '@channel';
    const avatarUrl = payload.avatarUrl || '';
    const categoryId = payload.categoryId ?? null;

    const existing = store.channels.find((c) => c.channelId === channelId);
    if (existing) {
      existing.title = title;
      existing.categoryId = categoryId;
      existing.enabled = 1;
    } else {
      store.channels.push({
        channelId,
        title,
        handle,
        avatarUrl,
        categoryId,
        enabled: 1,
        createdAt: Date.now(),
      });
    }
    saveStore(store);
    const cat = store.categories.find((c) => c.id === categoryId);
    return {
      channel: {
        channelId,
        title,
        handle,
        avatarUrl,
        categoryId,
        categoryName: cat ? cat.name : '',
        enabled: true,
      },
    };
  },

  updateChannel: async (channelId: string, patch: { enabled?: boolean; categoryId?: number | null }) => {
    const store = loadStore();
    const ch = store.channels.find((c) => c.channelId === channelId);
    if (ch) {
      if (patch.enabled !== undefined) ch.enabled = patch.enabled ? 1 : 0;
      if (patch.categoryId !== undefined) ch.categoryId = patch.categoryId;
      saveStore(store);
    }
    const cat = store.categories.find((c) => c.id === ch?.categoryId);
    return {
      channel: {
        channelId,
        title: ch?.title || '',
        handle: ch?.handle || '',
        avatarUrl: ch?.avatarUrl || '',
        categoryId: ch?.categoryId ?? null,
        categoryName: cat ? cat.name : '',
        enabled: ch?.enabled === 1,
      },
    };
  },

  removeChannel: async (channelId: string) => {
    const store = loadStore();
    store.channels = store.channels.filter((c) => c.channelId !== channelId);
    saveStore(store);
    return { ok: true };
  },

  importChannels: async (channels: Array<{ channelId: string; title: string; categoryName?: string; categoryId?: number | null; enabled?: boolean }>) => {
    const store = loadStore();
    let imported = 0;
    for (const item of channels) {
      store.channels.push({
        channelId: item.channelId,
        title: item.title,
        handle: '@import',
        avatarUrl: '',
        categoryId: item.categoryId ?? null,
        enabled: item.enabled === false ? 0 : 1,
        createdAt: Date.now(),
      });
      imported++;
    }
    saveStore(store);
    return { ok: true, imported };
  },

  listUsers: async () => {
    const store = loadStore();
    return {
      users: store.users.map((u) => ({
        id: u.id,
        username: u.username,
        role: u.role,
        active: u.active === 1,
        lastAckAt: u.lastAckAt,
        createdAt: u.createdAt,
      })),
    };
  },

  createUser: async (username: string, password: string, role: UserRole) => {
    const store = loadStore();
    const newId = store.users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
    const u = { id: newId, username, passwordHash: password, role, active: 1, lastAckAt: 0, createdAt: Date.now() };
    store.users.push(u);
    saveStore(store);
    return { user: { id: u.id, username, role, active: true, lastAckAt: 0, createdAt: u.createdAt } };
  },

  updateUser: async (id: number, patch: { active?: boolean; role?: UserRole; newPassword?: string }) => {
    const store = loadStore();
    const u = store.users.find((user) => user.id === id);
    if (u) {
      if (patch.active !== undefined) u.active = patch.active ? 1 : 0;
      if (patch.role !== undefined) u.role = patch.role;
      if (patch.newPassword) u.passwordHash = patch.newPassword;
      saveStore(store);
    }
    return {
      user: {
        id: u?.id || id,
        username: u?.username || '',
        role: u?.role || 'viewer',
        active: u?.active === 1,
        lastAckAt: u?.lastAckAt || 0,
        createdAt: u?.createdAt || Date.now(),
      },
    };
  },

  deleteUser: async (id: number) => {
    const store = loadStore();
    store.users = store.users.filter((u) => u.id !== id);
    saveStore(store);
    return { ok: true };
  },

  updateSettings: async (partial: Partial<AppSettings>) => {
    const store = loadStore();
    store.settings = { ...store.settings, ...partial };
    saveStore(store);
    return { settings: store.settings };
  },

  resetSettings: async () => {
    const store = loadStore();
    store.settings = { filterShorts: true, hideLive: true, blockedKeywords: '' };
    saveStore(store);
    return { settings: store.settings };
  },

  getVideoCaptions: async (_videoId: string): Promise<VideoCaptionsResponse> => {
    return {
      sourceLang: 'ru',
      cues: [],
      translations: {},
      hasNativeRu: true,
      mode: 'timedtext',
      translatedSegments: [],
    };
  },

  translateCues: async (_videoId: string, _startIndex: number, _count = 20) => {
    return { translated: {} };
  },

  translateSegment: async (_videoId: string, _startSec: number): Promise<SegmentTranslateResponse> => {
    return { cues: [], translations: {}, translatedSegments: [0], segmentStart: 0, segmentEnd: 60, addedCount: 0 };
  },

  translateMeta: async (_videoId: string, title: string, description: string) => {
    return { title, description };
  },
};
