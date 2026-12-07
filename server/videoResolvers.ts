import { extractVideoMetadataFromHtml } from '../src/lib/htmlVideoExtractor.ts';
import type {
  ExtractedCollectionResult,
  ExtractedVideoResult,
  ExtractResponse,
  ProfileVideoItem,
  VideoFormatOption,
} from '../src/lib/formatters.ts';
import { parseTikTokEmbedHtml, parseTikTokTotalVideoCount } from '../src/lib/tiktokProfileParser.ts';
import { detectPlatform, extractTikTokProfileHandle, parseAndValidateUrl } from '../src/lib/urlSafety.ts';
import { assertPublicTargetUrl, readLimitedText, safeFetch, UnsafeUrlError } from './networkGuard.ts';

interface TikWmResponse {
  code?: number;
  msg?: string;
  data?: {
    id?: string;
    title?: string;
    cover?: string;
    origin_cover?: string;
    duration?: number;
    play?: string;
    size?: number;
    hdplay?: string;
    hd_size?: number;
    wmplay?: string;
    wm_size?: number;
    play_count?: number;
    music?: string;
    music_info?: {
      title?: string;
      author?: string;
    };
    author?: {
      unique_id?: string;
      nickname?: string;
    };
  };
}

function isSafeExternalMediaUrl(candidate: string | undefined): candidate is string {
  if (!candidate) return false;
  const parsed = parseAndValidateUrl(candidate);
  return parsed.ok;
}

async function probeMediaSize(url: string): Promise<number | undefined> {
  try {
    const { response } = await safeFetch(url, { method: 'HEAD', timeoutMs: 3500 });
    await response.body?.cancel().catch(() => {});
    if (!response.ok) return undefined;
    const len = response.headers.get('content-length');
    if (!len) return undefined;
    const num = Number(len);
    return Number.isFinite(num) && num > 0 ? num : undefined;
  } catch {
    return undefined;
  }
}

async function resolveTikTok(sourceUrl: string): Promise<ExtractedVideoResult> {
  try {
    const form = new URLSearchParams({
      url: sourceUrl,
      hd: '1',
    });

    const { response } = await safeFetch('https://www.tikwm.com/api/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json',
      },
      body: form.toString(),
      timeoutMs: 12000,
    });

    if (response.ok) {
      const payload = (await response.json()) as TikWmResponse;
      if (payload.code === 0 && payload.data) {
        const d = payload.data;
        const formats: VideoFormatOption[] = [];

        if (isSafeExternalMediaUrl(d.play)) {
          formats.push({
            id: 'tiktok-sd',
            label: 'فيديو MP4 بدون علامة مائية (توافق فوري)',
            quality: 'MP4 · H.264',
            extension: 'mp4',
            kind: 'video',
            hasWatermark: false,
            sizeBytes: typeof d.size === 'number' && d.size > 0 ? d.size : undefined,
            directUrl: d.play,
            canProxyDownload: true,
            codecLabel: 'H.264',
            requiresTranscode: false,
          });
        }

        if (isSafeExternalMediaUrl(d.hdplay) && d.hdplay !== d.play) {
          formats.push({
            id: 'tiktok-hd',
            label: 'فيديو HD بدون علامة مائية (توافق شامل)',
            quality: '1080p / HD',
            extension: 'mp4',
            kind: 'video',
            hasWatermark: false,
            sizeBytes: typeof d.hd_size === 'number' && d.hd_size > 0 ? d.hd_size : undefined,
            directUrl: d.hdplay,
            canProxyDownload: true,
            codecLabel: 'H.264 HD',
            requiresTranscode: true,
          });
        }

        if (isSafeExternalMediaUrl(d.wmplay) && d.wmplay !== d.play && d.wmplay !== d.hdplay) {
          formats.push({
            id: 'tiktok-wm',
            label: 'فيديو MP4 بالعلامة المائية',
            quality: 'الأصلي',
            extension: 'mp4',
            kind: 'video',
            hasWatermark: true,
            sizeBytes: typeof d.wm_size === 'number' && d.wm_size > 0 ? d.wm_size : undefined,
            directUrl: d.wmplay,
            canProxyDownload: true,
          });
        }

        if (isSafeExternalMediaUrl(d.music)) {
          formats.push({
            id: 'tiktok-mp3',
            label: d.music_info?.title ? `صوت: ${d.music_info.title}` : 'ملف صوتي فقط',
            quality: 'MP3 صوت',
            extension: 'mp3',
            kind: 'audio',
            directUrl: d.music,
            canProxyDownload: true,
          });
        }

        if (formats.length > 0) {
          const thumb = isSafeExternalMediaUrl(d.origin_cover)
            ? d.origin_cover
            : isSafeExternalMediaUrl(d.cover)
              ? d.cover
              : undefined;
          const authorName = d.author?.nickname || (d.author?.unique_id ? `@${d.author.unique_id}` : undefined);

          return {
            sourceUrl,
            platform: 'tiktok',
            title: d.title?.trim() || 'فيديو تيك توك',
            author: authorName,
            durationSeconds: typeof d.duration === 'number' ? d.duration : undefined,
            thumbnailUrl: thumb,
            formats,
          };
        }
      }
    }
  } catch {
    // Fall through to HTML/oEmbed fallback
  }

  // Fallback: TikTok oEmbed + page HTML extraction
  try {
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(sourceUrl)}`;
    const { response } = await safeFetch(oembedUrl, { timeoutMs: 8000 });
    if (response.ok) {
      const data = (await response.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (data.title || data.thumbnail_url) {
        return {
          sourceUrl,
          platform: 'tiktok',
          title: data.title?.trim() || 'فيديو تيك توك',
          author: data.author_name,
          thumbnailUrl: isSafeExternalMediaUrl(data.thumbnail_url) ? data.thumbnail_url : undefined,
          formats: [],
          note: 'تم جلب بيانات الفيديو ولكن الخادم المصدر قيّد رابط التحميل المباشر مؤقتاً. تأكد من أن الفيديو عام وحاول مجدداً.',
        };
      }
    }
  } catch {
    // Ignore fallback error
  }

  throw new Error('تعذر استخراج فيديو تيك توك. تأكد من أن الرابط صحيح والفيديو متاح للعامة.');
}

async function resolveVimeo(parsedUrl: URL): Promise<ExtractedVideoResult | null> {
  const idMatch = /\/(\d+)/.exec(parsedUrl.pathname);
  if (!idMatch) return null;

  const videoId = idMatch[1];
  try {
    const { response } = await safeFetch(`https://player.vimeo.com/video/${videoId}/config`, { timeoutMs: 10000 });
    if (!response.ok) return null;

    const cfg = (await response.json()) as {
      video?: {
        title?: string;
        duration?: number;
        owner?: { name?: string };
        thumbs?: Record<string, string>;
      };
      request?: {
        files?: {
          progressive?: Array<{
            url?: string;
            quality?: string;
            mime?: string;
            width?: number;
            height?: number;
          }>;
        };
      };
    };

    const progressive = cfg.request?.files?.progressive || [];
    const formats: VideoFormatOption[] = progressive
      .filter((item) => isSafeExternalMediaUrl(item.url))
      .sort((a, b) => (b.height || 0) - (a.height || 0))
      .map((item, idx) => ({
        id: `vimeo-${idx}`,
        label: `فيديو MP4 (${item.quality || `${item.height}p`})`,
        quality: item.quality || (item.height ? `${item.height}p` : 'HD'),
        extension: 'mp4',
        kind: 'video',
        directUrl: item.url!,
        canProxyDownload: true,
      }));

    if (formats.length === 0) return null;

    const sizes = await Promise.all(formats.slice(0, 4).map((f) => probeMediaSize(f.directUrl)));
    formats.slice(0, 4).forEach((f, idx) => {
      if (sizes[idx]) f.sizeBytes = sizes[idx];
    });

    const thumbs = cfg.video?.thumbs || {};
    const thumb = thumbs['1280'] || thumbs['960'] || thumbs['640'] || thumbs.base;

    return {
      sourceUrl: parsedUrl.toString(),
      platform: 'vimeo',
      title: cfg.video?.title || 'فيديو فيميو',
      author: cfg.video?.owner?.name,
      durationSeconds: cfg.video?.duration,
      thumbnailUrl: isSafeExternalMediaUrl(thumb) ? thumb : undefined,
      formats,
    };
  } catch {
    return null;
  }
}

async function resolveReddit(parsedUrl: URL): Promise<ExtractedVideoResult | null> {
  try {
    const cleanPath = parsedUrl.pathname.replace(/\/$/, '');
    const jsonUrl = `${parsedUrl.origin}${cleanPath}.json`;
    const { response } = await safeFetch(jsonUrl, {
      headers: { Accept: 'application/json' },
      timeoutMs: 10000,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Array<{
      data?: {
        children?: Array<{
          data?: {
            title?: string;
            author?: string;
            thumbnail?: string;
            secure_media?: {
              reddit_video?: {
                fallback_url?: string;
                duration?: number;
                height?: number;
              };
            };
          };
        }>;
      };
    }>;

    const post = data?.[0]?.data?.children?.[0]?.data;
    const redditVideo = post?.secure_media?.reddit_video;
    if (!redditVideo?.fallback_url || !isSafeExternalMediaUrl(redditVideo.fallback_url)) {
      return null;
    }

    const sizeBytes = await probeMediaSize(redditVideo.fallback_url);
    return {
      sourceUrl: parsedUrl.toString(),
      platform: 'reddit',
      title: post?.title || 'فيديو ريديت',
      author: post?.author ? `u/${post.author}` : undefined,
      durationSeconds: redditVideo.duration,
      thumbnailUrl: isSafeExternalMediaUrl(post?.thumbnail) ? post?.thumbnail : undefined,
      formats: [
        {
          id: 'reddit-mp4',
          label: `فيديو MP4 (${redditVideo.height ? `${redditVideo.height}p` : 'HD'})`,
          quality: redditVideo.height ? `${redditVideo.height}p` : 'MP4',
          extension: 'mp4',
          kind: 'video',
          sizeBytes,
          directUrl: redditVideo.fallback_url,
          canProxyDownload: true,
        },
      ],
    };
  } catch {
    return null;
  }
}

function inferExtensionFromContentType(contentType: string, fallbackUrl: string): { ext: string; kind: 'video' | 'audio' | 'hls' } {
  const ct = contentType.toLowerCase();
  if (ct.includes('mpegurl') || fallbackUrl.toLowerCase().includes('.m3u8')) {
    return { ext: 'm3u8', kind: 'hls' };
  }
  if (ct.includes('audio/mpeg') || fallbackUrl.toLowerCase().includes('.mp3')) {
    return { ext: 'mp3', kind: 'audio' };
  }
  if (ct.includes('audio/mp4') || fallbackUrl.toLowerCase().includes('.m4a')) {
    return { ext: 'm4a', kind: 'audio' };
  }
  if (ct.includes('webm')) return { ext: 'webm', kind: 'video' };
  if (ct.includes('quicktime')) return { ext: 'mov', kind: 'video' };
  return { ext: 'mp4', kind: 'video' };
}

function filenameFromUrl(urlStr: string): string {
  try {
    const pathname = new URL(urlStr).pathname;
    const base = pathname.split('/').filter(Boolean).pop() || '';
    const cleaned = decodeURIComponent(base).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim();
    return cleaned || 'فيديو مباشر';
  } catch {
    return 'فيديو مباشر';
  }
}

async function resolveTikTokProfile(handle: string, sourceUrl: string): Promise<ExtractedCollectionResult> {
  const embedUrl = `https://www.tiktok.com/embed/@${encodeURIComponent(handle)}`;
  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(handle)}`;

  const [embedOutcome, profileOutcome] = await Promise.allSettled([
    safeFetch(embedUrl, { method: 'GET', timeoutMs: 12000 }),
    safeFetch(profileUrl, { method: 'GET', timeoutMs: 7000 }),
  ]);

  if (embedOutcome.status !== 'fulfilled' || !embedOutcome.value.response.ok) {
    if (embedOutcome.status === 'fulfilled') {
      await embedOutcome.value.response.body?.cancel().catch(() => {});
    }
    if (profileOutcome.status === 'fulfilled') {
      await profileOutcome.value.response.body?.cancel().catch(() => {});
    }
    throw new Error('تعذر جلب فيديوهات هذه الصفحة من تيك توك. تأكد من صحة اسم الحساب وأنه متاح للعامة.');
  }

  const embedHtml = await readLimitedText(embedOutcome.value.response, 2_000_000);
  let totalVideoCount: number | undefined;
  if (profileOutcome.status === 'fulfilled') {
    if (profileOutcome.value.response.ok) {
      const profileHtml = await readLimitedText(profileOutcome.value.response, 1_500_000);
      totalVideoCount = parseTikTokTotalVideoCount(profileHtml);
    } else {
      await profileOutcome.value.response.body?.cancel().catch(() => {});
    }
  }

  const parsed = parseTikTokEmbedHtml(embedHtml, handle, sourceUrl);
  if (!parsed) {
    throw new Error('لم يتم العثور على بيانات لهذه الصفحة. تأكد من كتابة اسم الحساب بشكل صحيح.');
  }

  if (totalVideoCount) {
    parsed.profile.totalVideoCount = totalVideoCount;
  }

  if (parsed.videos.length === 0 && !parsed.note) {
    parsed.note = 'لا توجد فيديوهات عامة متاحة حالياً في هذا الحساب.';
  } else if (totalVideoCount && totalVideoCount > parsed.videos.length) {
    parsed.note = `يعرض تيك توك أحدث ${parsed.videos.length} فيديو تلقائياً دون تسجيل دخول (من إجمالي ${totalVideoCount} فيديو على الحساب). يمكنك جلب باقي الفيديوهات من الصفحة باستخدام أداة «استيراد باقي الفيديوهات» بالأسفل.`;
  }

  return parsed;
}

export async function resolveVideoFromUrl(rawUrl: string): Promise<ExtractResponse> {
  const safeUrl = await assertPublicTargetUrl(rawUrl);
  const platform = detectPlatform(safeUrl);

  if (platform === 'tiktok') {
    const profileHandle = extractTikTokProfileHandle(safeUrl);
    if (profileHandle) {
      return resolveTikTokProfile(profileHandle, safeUrl.toString());
    }
    return resolveTikTok(safeUrl.toString());
  }

  if (platform === 'vimeo') {
    const vimeoResult = await resolveVimeo(safeUrl);
    if (vimeoResult) return vimeoResult;
  }

  if (platform === 'reddit') {
    const redditResult = await resolveReddit(safeUrl);
    if (redditResult) return redditResult;
  }

  // Direct fetch (handles both direct video/audio streams AND general webpages with embedded video)
  let response: Response;
  let finalUrl: string;
  try {
    const fetched = await safeFetch(safeUrl.toString(), { method: 'GET', timeoutMs: 12000 });
    response = fetched.response;
    finalUrl = fetched.finalUrl;
  } catch (err) {
    if (err instanceof UnsafeUrlError) throw err;
    throw new Error('تعذر الاتصال بالرابط المطلوب. تأكد من أن الرابط يعمل ومتاح.');
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`الخادم المصدر أعاد رمز حالة غير متوقع (${response.status}).`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const contentLengthRaw = response.headers.get('content-length');
  const contentLength = contentLengthRaw && Number.isFinite(Number(contentLengthRaw)) ? Number(contentLengthRaw) : undefined;

  // Case A: Direct video or audio stream
  if (
    contentType.startsWith('video/') ||
    contentType.startsWith('audio/') ||
    contentType.includes('mpegurl') ||
    (platform === 'direct' && !contentType.includes('text/html'))
  ) {
    await response.body?.cancel().catch(() => {});
    const { ext, kind } = inferExtensionFromContentType(contentType, finalUrl);
    return {
      sourceUrl: finalUrl,
      platform: 'direct',
      title: filenameFromUrl(finalUrl),
      formats: [
        {
          id: 'direct-source',
          label: kind === 'audio' ? `ملف صوتي (${ext.toUpperCase()})` : `ملف فيديو مباشر (${ext.toUpperCase()})`,
          quality: ext.toUpperCase(),
          extension: ext,
          kind,
          sizeBytes: contentLength,
          directUrl: finalUrl,
          canProxyDownload: kind !== 'hls',
        },
      ],
    };
  }

  // Case B: HTML page parsing
  const html = await readLimitedText(response, 2_000_000);
  const extracted = extractVideoMetadataFromHtml(html, finalUrl);

  // Filter extracted candidates via URL safety rules
  const safeCandidates = extracted.candidates.filter((c) => isSafeExternalMediaUrl(c.url));

  const formats: VideoFormatOption[] = safeCandidates.slice(0, 8).map((c, idx) => ({
    id: `web-${idx}`,
    label: c.kind === 'hls' ? 'بث فيديو متدفق (HLS)' : `فيديو ${c.extension.toUpperCase()} — ${c.qualityLabel}`,
    quality: c.extension.toUpperCase(),
    extension: c.extension,
    kind: c.kind,
    directUrl: c.url,
    canProxyDownload: c.kind !== 'hls',
  }));

  // Probe sizes for top 3 direct video candidates
  await Promise.all(
    formats.slice(0, 3).map(async (fmt) => {
      if (fmt.canProxyDownload) {
        fmt.sizeBytes = await probeMediaSize(fmt.directUrl);
      }
    })
  );

  // Special helpful metadata check for YouTube if no direct streams found
  if (formats.length === 0 && platform === 'youtube') {
    try {
      const ytOembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(finalUrl)}&format=json`;
      const ytRes = await safeFetch(ytOembed, { timeoutMs: 7000 });
      if (ytRes.response.ok) {
        const ytJson = (await ytRes.response.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        return {
          sourceUrl: finalUrl,
          platform: 'youtube',
          title: ytJson.title || extracted.title,
          author: ytJson.author_name || extracted.author,
          thumbnailUrl: isSafeExternalMediaUrl(ytJson.thumbnail_url) ? ytJson.thumbnail_url : extracted.thumbnailUrl,
          formats: [],
          note: 'روابط يوتيوب تستخدم بثاً مشفراً وموقعاً لكل جلسة؛ جرب روابط تيك توك، فيميو، ريديت، أو روابط الفيديو المباشرة وصفحات الويب.',
        };
      }
    } catch {
      // Ignore oEmbed failure
    }
  }

  if (formats.length === 0) {
    return {
      sourceUrl: finalUrl,
      platform,
      title: extracted.title,
      author: extracted.author,
      durationSeconds: extracted.durationSeconds,
      thumbnailUrl: extracted.thumbnailUrl,
      formats: [],
      note:
        platform === 'instagram' || platform === 'facebook' || platform === 'twitter'
          ? 'هذه المنصة تتطلب تسجيل دخول أو تحمي بث الفيديو من السحب المباشر. جرب رابطاً عاماً، أو رابط تيك توك، أو رابط فيديو مباشر (.mp4).'
          : 'لم يتم العثور على ملف فيديو قابل للتنزيل المباشر داخل هذه الصفحة. تأكد من أن الصفحة تحتوي على فيديو عام غير محمي.',
    };
  }

  return {
    sourceUrl: finalUrl,
    platform,
    title: extracted.title,
    author: extracted.author,
    durationSeconds: extracted.durationSeconds,
    thumbnailUrl: extracted.thumbnailUrl,
    formats,
  };
}

async function resolveSingleTikTokBatchItem(sourceUrl: string): Promise<ProfileVideoItem | null> {
  const attemptFetch = async (): Promise<TikWmResponse | null> => {
    const form = new URLSearchParams({ url: sourceUrl });
    const { response } = await safeFetch('https://www.tikwm.com/api/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json',
      },
      body: form.toString(),
      timeoutMs: 12000,
    });
    if (!response.ok) return null;
    return (await response.json()) as TikWmResponse;
  };

  let payload = await attemptFetch();
  if (payload && payload.code !== 0 && payload.msg?.toLowerCase().includes('limit')) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    payload = await attemptFetch();
  }

  if (!payload || payload.code !== 0 || !payload.data) return null;
  const d = payload.data;
  const directUrl = isSafeExternalMediaUrl(d.play)
    ? d.play
    : isSafeExternalMediaUrl(d.wmplay)
      ? d.wmplay
      : undefined;
  if (!directUrl) return null;

  const thumb = isSafeExternalMediaUrl(d.origin_cover)
    ? d.origin_cover
    : isSafeExternalMediaUrl(d.cover)
      ? d.cover
      : undefined;

  const idMatch = /\/video\/(\d+)/.exec(sourceUrl);
  const videoId = d.id || idMatch?.[1] || sourceUrl;
  const handlePrefix = d.author?.unique_id ? `@${d.author.unique_id}` : '';

  return {
    id: String(videoId),
    title: d.title?.trim() || (handlePrefix ? `فيديو ${handlePrefix} #${videoId}` : `فيديو #${videoId}`),
    postUrl: sourceUrl,
    directUrl,
    thumbnailUrl: thumb,
    ratio: 'MP4 · H.264',
    playCount: typeof d.play_count === 'number' ? d.play_count : undefined,
    extension: 'mp4',
  };
}

export async function resolveBatchVideoItems(
  rawUrls: string[]
): Promise<{ items: ProfileVideoItem[]; failedCount: number }> {
  const items: ProfileVideoItem[] = [];
  let failedCount = 0;

  for (const rawUrl of rawUrls.slice(0, 15)) {
    try {
      const safeUrl = await assertPublicTargetUrl(rawUrl);
      const platform = detectPlatform(safeUrl);

      if (platform === 'tiktok') {
        if (extractTikTokProfileHandle(safeUrl)) {
          failedCount++;
          continue;
        }
        const item = await resolveSingleTikTokBatchItem(safeUrl.toString());
        if (item) {
          items.push(item);
        } else {
          failedCount++;
        }
        continue;
      }

      const resolved = await resolveVideoFromUrl(safeUrl.toString());
      if (resolved.kind === 'collection') {
        items.push(...resolved.videos);
        continue;
      }

      const bestFormat =
        resolved.formats.find((f) => f.kind === 'video' && f.canProxyDownload && !f.requiresTranscode) ||
        resolved.formats.find((f) => f.canProxyDownload && !f.requiresTranscode);

      if (bestFormat) {
        items.push({
          id: resolved.sourceUrl,
          title: resolved.title,
          postUrl: resolved.sourceUrl,
          directUrl: bestFormat.directUrl,
          thumbnailUrl: resolved.thumbnailUrl,
          ratio: bestFormat.quality,
          extension: bestFormat.extension || 'mp4',
        });
      } else {
        failedCount++;
      }
    } catch {
      failedCount++;
    }
  }

  return { items, failedCount };
}
