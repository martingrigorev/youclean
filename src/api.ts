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

// Held strictly in JS memory (never stored in localStorage/sessionStorage)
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

export const api = {
  me: () =>
    request<{ user: User | null; needsSetup: boolean; settings?: AppSettings }>('/api/auth/me'),

  bootstrapAdmin: async (username: string, password: string) => {
    const res = await request<{ user: User; token?: string; settings: AppSettings }>(
      '/api/auth/bootstrap-admin',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }
    );
    if (res.token) setAuthToken(res.token);
    return res;
  },

  login: async (username: string, password: string) => {
    const res = await request<{ user: User; token?: string; settings: AppSettings }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }
    );
    if (res.token) setAuthToken(res.token);
    return res;
  },

  logout: async () => {
    try {
      return await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
    }
  },

  getCategories: () => request<{ categories: Category[] }>('/api/categories'),
  getChannels: () => request<{ channels: Channel[] }>('/api/channels'),

  getFeed: (params: {
    onlyChannelId?: string | null;
    categoryId?: number | null;
    forceRefresh?: boolean;
  }) =>
    request<FeedResponse>('/api/feed', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  markVideoSeen: (videoId: string) =>
    request<{ ok: boolean }>('/api/updates/seen', {
      method: 'POST',
      body: JSON.stringify({ videoId }),
    }),

  acknowledgeUpdates: () =>
    request<{ ok: boolean; lastAckAt: number }>('/api/updates/acknowledge', {
      method: 'POST',
    }),

  createCategory: (name: string) =>
    request<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  renameCategory: (id: number, name: string) =>
    request<{ ok: boolean }>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deleteCategory: (id: number) =>
    request<{ ok: boolean }>(`/api/categories/${id}`, {
      method: 'DELETE',
    }),

  searchChannels: (q: string) =>
    request<{ results: ChannelSearchResult[] }>(`/api/channels/search?q=${encodeURIComponent(q)}`),

  suggestChannels: (categoryId: number, lang: 'ru' | 'en' | 'es') =>
    request<{ results: ChannelSearchResult[]; query: string; categoryName: string }>(
      `/api/channels/suggest?categoryId=${categoryId}&lang=${lang}`
    ),

  addChannel: (payload: {
    input?: string;
    channelId?: string;
    title?: string;
    handle?: string;
    avatarUrl?: string;
    categoryId?: number | null;
  }) =>
    request<{ channel: Channel }>('/api/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChannel: (channelId: string, patch: { enabled?: boolean; categoryId?: number | null }) =>
    request<{ channel: Channel }>(`/api/channels/${encodeURIComponent(channelId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  removeChannel: (channelId: string) =>
    request<{ ok: boolean }>(`/api/channels/${encodeURIComponent(channelId)}`, {
      method: 'DELETE',
    }),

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
  ) =>
    request<{ ok: boolean; imported: number }>('/api/channels/import', {
      method: 'POST',
      body: JSON.stringify({ channels }),
    }),

  listUsers: () => request<{ users: User[] }>('/api/admin/users'),

  createUser: (username: string, password: string, role: UserRole) =>
    request<{ user: User }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, password, role }),
    }),

  updateUser: (id: number, patch: { active?: boolean; role?: UserRole; newPassword?: string }) =>
    request<{ user: User }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteUser: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/users/${id}`, {
      method: 'DELETE',
    }),

  updateSettings: (partial: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(partial),
    }),

  resetSettings: () =>
    request<{ settings: AppSettings }>('/api/admin/settings/reset', {
      method: 'POST',
    }),

  getVideoCaptions: (videoId: string) =>
    request<VideoCaptionsResponse>(`/api/video/${encodeURIComponent(videoId)}/captions`),

  translateCues: (videoId: string, startIndex: number, count = 20) =>
    request<{ translated: Record<number, string> }>(
      `/api/video/${encodeURIComponent(videoId)}/translate`,
      {
        method: 'POST',
        body: JSON.stringify({ startIndex, count }),
      }
    ),

  translateSegment: (videoId: string, startSec: number) =>
    request<SegmentTranslateResponse>(
      `/api/video/${encodeURIComponent(videoId)}/translate-segment`,
      {
        method: 'POST',
        body: JSON.stringify({ startSec }),
      }
    ),

  translateMeta: (videoId: string, title: string, description: string) =>
    request<{ title: string; description: string }>(
      `/api/video/${encodeURIComponent(videoId)}/translate-meta`,
      {
        method: 'POST',
        body: JSON.stringify({ title, description }),
      }
    ),
};
