import type { ExtractedCollectionResult, ProfileVideoItem } from './formatters.ts';
import { parseAndValidateUrl } from './urlSafety.ts';

interface EmbedVideoRaw {
  id?: string;
  desc?: string;
  height?: number;
  width?: number;
  ratio?: string;
  coverUrl?: string;
  originCoverUrl?: string;
  playAddr?: string;
  playCount?: number;
  privateItem?: boolean;
  authorUniqueId?: string;
}

interface EmbedDataNode {
  userInfo?: {
    uniqueId?: string;
    nickname?: string;
    avatarThumbUrl?: string;
    signature?: string;
    followerCount?: number;
    heartCount?: number;
    privateAccount?: boolean;
  };
  videoList?: EmbedVideoRaw[];
}

export function parseTikTokEmbedHtml(html: string, handle: string, sourceUrl: string): ExtractedCollectionResult | null {
  const match = /<script[^>]*id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match) return null;

  let parsed: { source?: { data?: Record<string, EmbedDataNode> } };
  try {
    parsed = JSON.parse(match[1]) as { source?: { data?: Record<string, EmbedDataNode> } };
  } catch {
    return null;
  }

  const dataMap = parsed.source?.data;
  if (!dataMap) return null;

  const node =
    dataMap[`/embed/@${handle}`] ??
    Object.values(dataMap).find((val) => Boolean(val && typeof val === 'object' && ('userInfo' in val || 'videoList' in val)));

  if (!node) return null;

  const userInfo = node.userInfo || {};
  const uniqueId = userInfo.uniqueId || handle;

  if (userInfo.privateAccount) {
    return {
      kind: 'collection',
      sourceUrl,
      platform: 'tiktok',
      profile: {
        handle: uniqueId,
        nickname: userInfo.nickname || `@${uniqueId}`,
        avatarUrl: isSafeUrl(userInfo.avatarThumbUrl) ? userInfo.avatarThumbUrl : undefined,
        bio: userInfo.signature,
        followerCount: userInfo.followerCount,
        heartCount: userInfo.heartCount,
      },
      videos: [],
      note: 'هذا الحساب خاص ولا يمكن سحب الفيديوهات منه.',
    };
  }

  const rawList = Array.isArray(node.videoList) ? node.videoList : [];
  const videos: ProfileVideoItem[] = [];

  for (const item of rawList) {
    if (!item || item.privateItem || !item.id || !isSafeUrl(item.playAddr)) continue;
    const thumb = isSafeUrl(item.coverUrl)
      ? item.coverUrl
      : isSafeUrl(item.originCoverUrl)
        ? item.originCoverUrl
        : undefined;

    videos.push({
      id: String(item.id),
      title: item.desc?.trim() || `فيديو @${uniqueId} #${item.id}`,
      postUrl: `https://www.tiktok.com/@${item.authorUniqueId || uniqueId}/video/${item.id}`,
      directUrl: item.playAddr,
      thumbnailUrl: thumb,
      ratio: item.ratio,
      width: item.width,
      height: item.height,
      playCount: item.playCount,
      extension: 'mp4',
    });
  }

  return {
    kind: 'collection',
    sourceUrl,
    platform: 'tiktok',
    profile: {
      handle: uniqueId,
      nickname: userInfo.nickname || `@${uniqueId}`,
      avatarUrl: isSafeUrl(userInfo.avatarThumbUrl) ? userInfo.avatarThumbUrl : undefined,
      bio: userInfo.signature,
      followerCount: userInfo.followerCount,
      heartCount: userInfo.heartCount,
    },
    videos,
  };
}

export function parseTikTokTotalVideoCount(html: string): number | undefined {
  const match = /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match) return undefined;
  try {
    const json = JSON.parse(match[1]) as {
      __DEFAULT_SCOPE__?: {
        'webapp.user-detail'?: {
          userInfo?: {
            stats?: {
              videoCount?: number;
            };
          };
        };
      };
    };
    const count = json.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo?.stats?.videoCount;
    return typeof count === 'number' && Number.isFinite(count) ? count : undefined;
  } catch {
    return undefined;
  }
}

function isSafeUrl(value: string | undefined): value is string {
  if (!value) return false;
  return parseAndValidateUrl(value).ok;
}
