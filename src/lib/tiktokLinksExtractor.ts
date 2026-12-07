import { parseAndValidateUrl } from './urlSafety.ts';

export interface ExtractedTikTokLink {
  id: string;
  url: string;
}

const TIKTOK_VIDEO_REGEX =
  /(?:https?:(?:\\\/\\\/|\/\/)(?:(?:www|m|vm|vt)\.)?tiktok\.com(?:\\\/|\/))?@([a-zA-Z0-9._]+)(?:\\\/|\/)video(?:\\\/|\/)(\d{15,25})/gi;

const SHORT_TIKTOK_URL_REGEX =
  /https?:\/\/(?:vm|vt)\.tiktok\.com\/[a-zA-Z0-9_-]+\/?|https?:\/\/(?:www\.)?tiktok\.com\/t\/[a-zA-Z0-9_-]+\/?/gi;

export function extractTikTokVideoUrlsFromText(
  rawText: string,
  options?: { handleHint?: string; excludeIds?: ReadonlySet<string> }
): ExtractedTikTokLink[] {
  if (!rawText || !rawText.trim()) return [];

  const handleHint = options?.handleHint?.replace(/^@/, '').trim().toLowerCase();
  const excludeIds = options?.excludeIds ?? new Set<string>();

  const matchedForHint: ExtractedTikTokLink[] = [];
  const allMatched: ExtractedTikTokLink[] = [];
  const seenKeys = new Set<string>();

  const addCandidate = (id: string, canonicalUrl: string, authorHandle?: string) => {
    if (excludeIds.has(id) || seenKeys.has(id)) return;
    const validation = parseAndValidateUrl(canonicalUrl);
    if (!validation.ok) return;

    seenKeys.add(id);
    const entry = { id, url: validation.url.toString() };
    allMatched.push(entry);

    if (handleHint && authorHandle && authorHandle.toLowerCase() === handleHint) {
      matchedForHint.push(entry);
    }
  };

  for (const match of rawText.matchAll(TIKTOK_VIDEO_REGEX)) {
    const author = match[1];
    const videoId = match[2];
    addCandidate(videoId, `https://www.tiktok.com/@${author}/video/${videoId}`, author);
  }

  for (const match of rawText.matchAll(SHORT_TIKTOK_URL_REGEX)) {
    const rawShort = match[0].trim();
    const validation = parseAndValidateUrl(rawShort);
    if (!validation.ok) continue;
    const cleanUrl = validation.url.toString();
    if (!seenKeys.has(cleanUrl) && !excludeIds.has(cleanUrl)) {
      seenKeys.add(cleanUrl);
      allMatched.push({ id: cleanUrl, url: cleanUrl });
    }
  }

  if (handleHint && matchedForHint.length > 0) {
    return matchedForHint;
  }

  return allMatched;
}

export function extractMultipleUrlsFromInput(rawInput: string): string[] {
  const tokens = rawInput
    .split(/[\s\r\n,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length < 2) return [];

  const seen = new Set<string>();
  const validUrls: string[] = [];

  for (const token of tokens) {
    const check = parseAndValidateUrl(token);
    if (check.ok) {
      const normalized = check.url.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        validUrls.push(normalized);
      }
    }
  }

  return validUrls.length >= 2 ? validUrls : [];
}
