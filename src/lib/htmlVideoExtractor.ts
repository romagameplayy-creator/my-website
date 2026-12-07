export interface ExtractedMediaCandidate {
  url: string;
  mimeType?: string;
  qualityLabel: string;
  kind: 'video' | 'audio' | 'hls';
  extension: string;
}

export interface HtmlVideoMetadata {
  title: string;
  thumbnailUrl?: string;
  author?: string;
  durationSeconds?: number;
  candidates: ExtractedMediaCandidate[];
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function resolveHttpUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const decoded = decodeHtmlEntities(raw).replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
  if (!decoded || decoded.startsWith('blob:') || decoded.startsWith('data:') || decoded.startsWith('javascript:')) {
    return null;
  }
  try {
    const resolved = new URL(decoded, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function inferExtensionAndKind(mediaUrl: string, mimeType?: string): { extension: string; kind: 'video' | 'audio' | 'hls' } {
  const lowerUrl = mediaUrl.toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  if (lowerUrl.includes('.m3u8') || lowerMime.includes('mpegurl')) {
    return { extension: 'm3u8', kind: 'hls' };
  }
  if (lowerUrl.includes('.mp3') || lowerMime.includes('audio/mpeg')) {
    return { extension: 'mp3', kind: 'audio' };
  }
  if (lowerUrl.includes('.m4a') || lowerMime.includes('audio/mp4')) {
    return { extension: 'm4a', kind: 'audio' };
  }
  if (lowerUrl.includes('.webm') || lowerMime.includes('webm')) {
    return { extension: 'webm', kind: 'video' };
  }
  if (lowerUrl.includes('.mov') || lowerMime.includes('quicktime')) {
    return { extension: 'mov', kind: 'video' };
  }
  return { extension: 'mp4', kind: 'video' };
}

function parseIsoDuration(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (typeof raw !== 'string') return undefined;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(raw.trim());
  if (!match) return undefined;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const total = hours * 3600 + mins * 60 + secs;
  return total > 0 ? total : undefined;
}

function extractMetaMap(html: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const metaTagRegex = /<meta\b([^>]*?)>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaTagRegex.exec(html)) !== null) {
    const attrs = match[1];
    const keyMatch = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const contentMatch = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(attrs);
    if (keyMatch && contentMatch) {
      const key = keyMatch[1].toLowerCase();
      const val = decodeHtmlEntities(contentMatch[1]);
      if (!val) continue;
      const existing = map.get(key) || [];
      existing.push(val);
      map.set(key, existing);
    }
  }
  return map;
}

export function extractVideoMetadataFromHtml(html: string, pageUrl: string): HtmlVideoMetadata {
  const metaMap = extractMetaMap(html);

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle =
    metaMap.get('og:title')?.[0] ||
    metaMap.get('twitter:title')?.[0] ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '') ||
    'فيديو من الويب';

  let thumbnailUrl = resolveHttpUrl(
    metaMap.get('og:image:secure_url')?.[0] ||
      metaMap.get('og:image')?.[0] ||
      metaMap.get('twitter:image')?.[0],
    pageUrl
  ) ?? undefined;

  let author = metaMap.get('author')?.[0] || metaMap.get('og:site_name')?.[0];
  let durationSeconds: number | undefined;

  const seenUrls = new Set<string>();
  const candidates: ExtractedMediaCandidate[] = [];

  const pushCandidate = (rawUrl: string | undefined, qualityLabel: string, mimeType?: string) => {
    const resolved = resolveHttpUrl(rawUrl, pageUrl);
    if (!resolved || seenUrls.has(resolved)) return;
    // Ignore obvious embed iframe pages unless they end with media extensions
    const lower = resolved.toLowerCase();
    const isMediaLike =
      /\.(mp4|webm|mov|m4v|m3u8|mp3|m4a)(\?|$)/i.test(lower) ||
      Boolean(mimeType && (mimeType.startsWith('video/') || mimeType.startsWith('audio/'))) ||
      qualityLabel === 'OpenGraph' ||
      qualityLabel === 'JSON-LD';
    if (!isMediaLike) return;
    // Skip .html / player embed links when og:video points to an HTML player
    if (/\.html(\?|$)/i.test(lower)) return;

    seenUrls.add(resolved);
    const { extension, kind } = inferExtensionAndKind(resolved, mimeType);
    candidates.push({
      url: resolved,
      mimeType,
      qualityLabel: kind === 'hls' ? 'بث HLS (M3U8)' : qualityLabel,
      kind,
      extension,
    });
  };

  // 1. OpenGraph & Twitter video meta tags
  const ogVideos = [
    ...(metaMap.get('og:video:secure_url') || []),
    ...(metaMap.get('og:video:url') || []),
    ...(metaMap.get('og:video') || []),
  ];
  const ogMime = metaMap.get('og:video:type')?.[0];
  for (const v of ogVideos) {
    // Only treat og:video as direct download if it looks like media or not an obvious embed route
    if (!/\/embed\//i.test(v)) {
      pushCandidate(v, 'جودة الصفحة الرئيسية', ogMime);
    }
  }

  for (const v of metaMap.get('twitter:player:stream') || []) {
    pushCandidate(v, 'بث مباشر MP4', metaMap.get('twitter:player:stream:content_type')?.[0]);
  }

  // 2. JSON-LD VideoObject
  const ldRegex = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1]);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const nodes = Array.isArray(item['@graph']) ? item['@graph'] : [item];
        for (const node of nodes) {
          if (!node || typeof node !== 'object') continue;
          if (node['@type'] === 'VideoObject' || node.contentUrl) {
            if (typeof node.contentUrl === 'string') {
              pushCandidate(node.contentUrl, 'جودة أصلية', typeof node.encodingFormat === 'string' ? node.encodingFormat : 'video/mp4');
            }
            if (!thumbnailUrl && typeof node.thumbnailUrl === 'string') {
              thumbnailUrl = resolveHttpUrl(node.thumbnailUrl, pageUrl) ?? undefined;
            }
            if (!durationSeconds) {
              durationSeconds = parseIsoDuration(node.duration);
            }
            if (!author && node.author && typeof node.author === 'object' && typeof node.author.name === 'string') {
              author = node.author.name;
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 3. <video> and <source> tags
  const videoTagRegex = /<video\b([^>]*)>/gi;
  let videoMatch: RegExpExecArray | null;
  while ((videoMatch = videoTagRegex.exec(html)) !== null) {
    const attrs = videoMatch[1];
    const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const posterMatch = /\bposter\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (!thumbnailUrl && posterMatch) {
      thumbnailUrl = resolveHttpUrl(posterMatch[1], pageUrl) ?? undefined;
    }
    if (srcMatch) {
      pushCandidate(srcMatch[1], 'فيديو الصفحة');
    }
  }

  const sourceTagRegex = /<source\b([^>]*)>/gi;
  let sourceMatch: RegExpExecArray | null;
  while ((sourceMatch = sourceTagRegex.exec(html)) !== null) {
    const attrs = sourceMatch[1];
    const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const typeMatch = /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const labelMatch = /\b(?:label|res|size)\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (srcMatch) {
      pushCandidate(srcMatch[1], labelMatch ? `جودة ${labelMatch[1]}` : 'فيديو الصفحة', typeMatch?.[1]);
    }
  }

  // 4. Inline direct media URLs (.mp4 / .webm / .m3u8) inside HTML/scripts
  const directRegex = /https?:\/\/[^\s"'<>\\`]+?\.(?:mp4|webm|mov|m3u8)(?:\?[^\s"'<>\\`]*)?/gi;
  let directMatch: RegExpExecArray | null;
  let count = 0;
  while ((directMatch = directRegex.exec(html)) !== null && count < 12) {
    pushCandidate(directMatch[0], 'رابط فيديو مكتشف');
    count++;
  }

  return {
    title: rawTitle.slice(0, 140),
    thumbnailUrl,
    author,
    durationSeconds,
    candidates,
  };
}
