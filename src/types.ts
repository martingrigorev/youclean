export type UserRole = 'admin' | 'viewer';

export interface User {
  id: number;
  username: string;
  role: UserRole;
  active: boolean;
  lastAckAt: number;
  createdAt: number;
}

export interface Category {
  id: number;
  name: string;
  sortOrder: number;
  channelCount?: number;
}

export interface Channel {
  channelId: string;
  title: string;
  handle: string;
  avatarUrl: string;
  categoryId: number | null;
  categoryName: string;
  enabled: boolean;
  createdAt?: number;
}

export interface ChannelSearchResult {
  channelId: string;
  title: string;
  handle: string;
  avatarUrl: string;
  description: string;
  subscriberText: string;
}

export interface VideoItem {
  videoId: string;
  channelId: string;
  channelTitle: string;
  channelAvatarUrl?: string;
  categoryId: number | null;
  categoryName: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl: string;
  isNew?: boolean;
  isSeen?: boolean;
}

export interface ChannelUpdateSummary {
  channelId: string;
  title: string;
  avatarUrl: string;
  categoryId: number | null;
  categoryName: string;
  latestPublishedAt: string;
  newCount: number;
  latestTitle: string;
}

export interface AppSettings {
  filterShorts: boolean;
  hideLive: boolean;
  blockedKeywords: string;
}

export interface FeedResponse {
  videos: VideoItem[];
  channelUpdates: ChannelUpdateSummary[];
  newTotal: number;
  filteredShortsCount: number;
  filteredNoiseCount: number;
  failedChannels: string[];
  updatedAt: number;
  cached: boolean;
}

export type ThemeMode = 'dark' | 'light';
export type ViewMode = 'home' | 'updates' | 'channels' | 'admin';
export type AdminTab = 'channels' | 'categories' | 'users' | 'filters' | 'about';

export interface CaptionCue {
  index: number;
  start: number;
  end: number;
  text: string;
}

export interface VideoCaptionsResponse {
  sourceLang: string;
  cues: CaptionCue[];
  translations: Record<number, string>;
  hasNativeRu: boolean;
  mode: 'timedtext' | 'gemini-video';
  translatedSegments: number[];
}

export interface SegmentTranslateResponse {
  cues: CaptionCue[];
  translations: Record<number, string>;
  translatedSegments: number[];
  segmentStart: number;
  segmentEnd: number;
  addedCount: number;
}

export type SubtitleMode = 'off' | 'ru' | 'orig' | 'dual';
export type SubtitleSize = 'sm' | 'md' | 'lg';

