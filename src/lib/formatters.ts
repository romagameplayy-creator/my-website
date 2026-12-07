import type { VideoPlatform } from './urlSafety';

export interface VideoFormatOption {
  id: string;
  label: string;
  quality: string;
  extension: string;
  kind: 'video' | 'audio' | 'hls';
  hasWatermark?: boolean;
  sizeBytes?: number;
  directUrl: string;
  canProxyDownload: boolean;
  codecLabel?: string;
  requiresTranscode?: boolean;
}

export interface ExtractedVideoResult {
  kind?: 'single';
  sourceUrl: string;
  platform: VideoPlatform;
  title: string;
  author?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
  formats: VideoFormatOption[];
  note?: string;
}

export interface ProfileVideoItem {
  id: string;
  title: string;
  postUrl: string;
  directUrl: string;
  thumbnailUrl?: string;
  ratio?: string;
  width?: number;
  height?: number;
  playCount?: number;
  extension: string;
}

export interface ExtractedCollectionResult {
  kind: 'collection';
  sourceUrl: string;
  platform: VideoPlatform;
  profile: {
    handle: string;
    nickname: string;
    avatarUrl?: string;
    bio?: string;
    followerCount?: number;
    heartCount?: number;
    totalVideoCount?: number;
  };
  videos: ProfileVideoItem[];
  note?: string;
}

export type ExtractResponse = ExtractedVideoResult | ExtractedCollectionResult;

export function formatCompactCount(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)} مليون`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1)} ألف`;
  }
  return String(Math.round(value));
}

export interface DownloadHistoryItem {
  id: string;
  sourceUrl: string;
  platform: VideoPlatform;
  title: string;
  quality: string;
  extension: string;
  thumbnailUrl?: string;
  savedAt: string;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'غير محدد';
  const units = ['بايت', 'ك.ب', 'م.ب', 'ج.ب'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const rounded = unitIndex === 0 ? Math.round(value).toString() : value.toFixed(1);
  return `${rounded} ${units[unitIndex]}`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '--:--';
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function getPlatformLabel(platform: VideoPlatform): string {
  switch (platform) {
    case 'tiktok':
      return 'تيك توك';
    case 'vimeo':
      return 'فيميو';
    case 'youtube':
      return 'يوتيوب';
    case 'instagram':
      return 'إنستغرام';
    case 'twitter':
      return 'إكس / تويتر';
    case 'facebook':
      return 'فيسبوك';
    case 'reddit':
      return 'ريديت';
    case 'direct':
      return 'رابط مباشر';
    case 'web':
      return 'صفحة ويب';
  }
}

export const HISTORY_STORAGE_KEY = 'nazzil_download_history_v1';

export function parseStoredHistory(raw: string | null): DownloadHistoryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is DownloadHistoryItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.sourceUrl === 'string' &&
        typeof item.title === 'string'
    );
  } catch {
    return [];
  }
}

export function addHistoryEntry(
  existing: DownloadHistoryItem[],
  entry: Omit<DownloadHistoryItem, 'id' | 'savedAt'>
): DownloadHistoryItem[] {
  const newItem: DownloadHistoryItem = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
  };
  const deduped = existing.filter(
    (item) => !(item.sourceUrl === entry.sourceUrl && item.quality === entry.quality)
  );
  return [newItem, ...deduped].slice(0, 20);
}
