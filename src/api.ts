import { standaloneApi } from './standaloneApi';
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
} from './types';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getApiBase(): string {
  const envBase = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envBase) return envBase.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const stored = window.localStorage.getItem('cyt_server_url')?.trim();
    if (stored && /^https?:\/\/.+/i.test(stored)) {
      return stored.replace(/\/+$/, '');
    }
  }
  return '';
}

export function setApiBase(url: string | null) {
  if (typeof window === 'undefined') return;
  const trimmed = (url || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    window.localStorage.removeItem('cyt_server_url');
  } else if (/^https?:\/\/.+/i.test(trimmed)) {
    window.localStorage.setItem('cyt_server_url', trimmed);
  }
}

const isStandalone = Boolean(import.meta.env?.VITE_STANDALONE);

export const api = {
  me: () => (isStandalone ? standaloneApi.me() : request<{ user: User | null; needsSetup: boolean; settings?: AppSettings }>('/api/auth/me')),

  bootstrapAdmin: async (username: string, password: string) => {
    if (isStandalone) return standaloneApi.bootstrapAdmin(username, password);
    const res = await request<{ user: User; token?: string; settings: AppSettings }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  login: async (username: string, password: string) => {
    if (isStandalone) return standaloneApi.login(username, password);
    const res = await request<{ user: User; token?: string; settings: AppSettings }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  logout: async () => {
    if (isStandalone) return standaloneApi.logout();
    try {
      return await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
    }
  },

  getCategories: () => (isStandalone ? standaloneApi.getCategories() : request<{ categories: Category[] }>('/api/categories')),
  getChannels: () => (isStandalone ? standaloneApi.getChannels() : request<{ channels: Channel[] }>('/api/channels')),

  getFeed: (params: { onlyChannelId?: string | null; categoryId?: number | null; forceRefresh?: boolean }) =>
    isStandalone ? standaloneApi.getFeed(params) : request<FeedResponse>('/api/feed', { method: 'POST', body: JSON.stringify(params) }),

  markVideoSeen: (videoId: string) =>
    isStandalone ? standaloneApi.markVideoSeen(videoId) : request<{ ok: boolean }>('/api/updates/seen', { method: 'POST', body: JSON.stringify({ videoId }) }),

  acknowledgeUpdates: () =>
    isStandalone ? standaloneApi.acknowledgeUpdates() : request<{ ok: boolean; lastAckAt: number }>('/api/updates/acknowledge', { method: 'POST' }),

  createCategory: (name: string) =>
    isStandalone ? standaloneApi.createCategory(name) : request<{ category: Category }>('/api/categories', { method: 'POST', body: JSON.stringify({ name }) }),

  renameCategory: (id: number, name: string) =>
    isStandalone ? standaloneApi.renameCategory(id, name) : request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),

  deleteCategory: (id: number) =>
    isStandalone ? standaloneApi.deleteCategory(id) : request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),

  searchChannels: (q: string) =>
    isStandalone ? standaloneApi.searchChannels(q) : request<{ results: ChannelSearchResult[] }>(`/api/channels/search?q=${encodeURIComponent(q)}`),

  suggestChannels: (categoryId: number, lang: 'ru' | 'en' | 'es') =>
    isStandalone
      ? standaloneApi.suggestChannels(categoryId, lang)
      : request<{ results: ChannelSearchResult[]; query: string; categoryName: string }>(`/api/channels/suggest?categoryId=${categoryId}&lang=${lang}`),

  addChannel: (payload: { input?: string; channelId?: string; title?: string; handle?: string; avatarUrl?: string; categoryId?: number | null }) =>
    isStandalone ? standaloneApi.addChannel(payload) : request<{ channel: Channel }>('/api/channels', { method: 'POST', body: JSON.stringify(payload) }),

  updateChannel: (channelId: string, patch: { enabled?: boolean; categoryId?: number | null }) =>
    isStandalone
      ? standaloneApi.updateChannel(channelId, patch)
      : request<{ channel: Channel }>(`/api/channels/${encodeURIComponent(channelId)}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  removeChannel: (channelId: string) =>
    isStandalone ? standaloneApi.removeChannel(channelId) : request<{ ok: boolean }>(`/api/channels/${encodeURIComponent(channelId)}`, { method: 'DELETE' }),

  importChannels: (
    channels: Array<{
      channelId: string;
      title: string;
      handle?: string;
      avatarUrl?: string;
      categoryName?: string;
      categoryId?: number | null;
      enabled?: boolean;
    }>
  ) => (isStandalone ? standaloneApi.importChannels(channels) : request<{ ok: boolean; imported: number }>('/api/channels/import', { method: 'POST', body: JSON.stringify({ channels }) })),

  listUsers: () => (isStandalone ? standaloneApi.listUsers() : request<{ users: User[] }>('/api/admin/users')),

  createUser: (username: string, password: string, role: UserRole) =>
    isStandalone ? standaloneApi.createUser(username, password, role) : request<{ user: User }>('/api/admin/users', { method: 'POST', body: JSON.stringify({ username, password, role }) }),

  updateUser: (id: number, patch: { active?: boolean; role?: UserRole; newPassword?: string }) =>
    isStandalone ? standaloneApi.updateUser(id, patch) : request<{ user: User }>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteUser: (id: number) => (isStandalone ? standaloneApi.deleteUser(id) : request<{ ok: boolean }>(`/api/admin/users/${id}`)),

  updateSettings: (partial: Partial<AppSettings>) =>
    isStandalone ? standaloneApi.updateSettings(partial) : request<{ settings: AppSettings }>('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(partial) }),

  resetSettings: () => (isStandalone ? standaloneApi.resetSettings() : request<{ settings: AppSettings }>('/api/admin/settings/reset', { method: 'POST' })),

  getVideoCaptions: (videoId: string) =>
    isStandalone ? standaloneApi.getVideoCaptions(videoId) : request<VideoCaptionsResponse>(`/api/video/${encodeURIComponent(videoId)}/captions`),

  translateCues: (videoId: string, startIndex: number, count = 20) =>
    isStandalone ? standaloneApi.translateCues(videoId, startIndex, count) : request<{ translated: Record<number, string> }>(`/api/video/${encodeURIComponent(videoId)}/translate`, { method: 'POST', body: JSON.stringify({ startIndex, count }) }),

  translateSegment: (videoId: string, startSec: number) =>
    isStandalone ? standaloneApi.translateSegment(videoId, startSec) : request<SegmentTranslateResponse>(`/api/video/${encodeURIComponent(videoId)}/translate-segment`, { method: 'POST', body: JSON.stringify({ startSec }) }),

  translateMeta: (videoId: string, title: string, description: string) =>
    isStandalone ? standaloneApi.translateMeta(videoId, title, description) : request<{ title: string; description: string }>(`/api/video/${encodeURIComponent(videoId)}/translate-meta`, { method: 'POST', body: JSON.stringify({ title, description }) }),
};

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CleanYT',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const base = getApiBase();
  const fullUrl = /^https?:\/\//i.test(url) ? url : `${base}${url}`;

  const res = await fetch(fullUrl, {
    ...options,
    headers,
    credentials: base ? 'include' : 'same-origin',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Ошибка ${res.status}`);
  }
  return data as T;
}
