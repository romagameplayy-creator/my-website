export type VideoPlatform =
  | 'tiktok'
  | 'vimeo'
  | 'youtube'
  | 'instagram'
  | 'twitter'
  | 'facebook'
  | 'reddit'
  | 'direct'
  | 'web';

const DIRECT_VIDEO_EXTENSIONS = /\.(mp4|webm|mov|m4v|mkv|avi|m3u8|mp3|m4a|ogg)(\?.*)?$/i;

export function parseAndValidateUrl(rawInput: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'الرجاء إدخال رابط الفيديو أولاً.' };
  }

  if (/\s/.test(trimmed)) {
    return { ok: false, error: 'الرابط يحتوي على مسافات غير صالحة.' };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  let candidate = trimmed;

  if (!hasExplicitScheme) {
    if (/^@[a-zA-Z0-9._-]{2,40}$/.test(trimmed)) {
      candidate = `https://www.tiktok.com/${trimmed}`;
    } else if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
      candidate = `https://${trimmed}`;
    } else {
      return { ok: false, error: 'صيغة الرابط غير صحيحة. تأكد من إدخال رابط يبدأ بـ https://' };
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'تعذر قراءة الرابط. الرجاء التأكد من صحته.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'يُسمح فقط بروابط http أو https.' };
  }

  if (!parsed.hostname || isBlockedHostnameOrIp(parsed.hostname)) {
    return { ok: false, error: 'هذا النطاق أو العنوان غير مسموح به لأسباب أمنية.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'الروابط التي تحتوي على بيانات تسجيل دخول غير مسموح بها.' };
  }

  return { ok: true, url: parsed };
}

export function extractTikTokProfileHandle(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) {
    return null;
  }
  const match = /^\/(?:embed\/)?@([a-zA-Z0-9._-]+)\/?$/.exec(url.pathname);
  return match ? match[1] : null;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (cleaned.startsWith('::ffff:')) {
    const tail = cleaned.slice('::ffff:'.length);
    if (tail.includes('.')) {
      return isBlockedIpv4(tail);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      const low = parseInt(hexMatch[2], 16);
      const v4 = `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
      return isBlockedIpv4(v4);
    }
    return true;
  }

  if (cleaned.includes(':')) {
    // IPv6 checks: loopback ::1, unspecified ::, link-local fe80::/10, unique local fc00::/7
    const normalized = cleaned.split('%')[0];
    if (normalized === '::' || normalized === '::1') return true;
    if (/^0*:0*:0*:0*:0*:0*:0*:[01]$/.test(normalized)) return true;
    if (/^f[cd][0-9a-f]{2}:/i.test(normalized) || /^f[cd][0-9a-f]{0,2}$/i.test(normalized)) return true;
    if (/^fe[89ab][0-9a-f]:/i.test(normalized)) return true;
    return false;
  }

  return isBlockedIpv4(cleaned);
}

function isBlockedIpv4(host: string): boolean {
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4Match) return false;

  const octets = ipv4Match.slice(1).map((part) => Number(part));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;

  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isBlockedHostnameOrIp(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!lower) return true;

  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa')
  ) {
    return true;
  }

  // Block decimal / hex / octal single-number IPv4 tricks like http://2130706433 or http://0x7f000001
  if (/^\d+$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) {
    return true;
  }

  return isBlockedIpAddress(lower);
}

export function detectPlatform(url: URL): VideoPlatform {
  const host = url.hostname.toLowerCase();

  if (host === 'tiktok.com' || host.endsWith('.tiktok.com') || host === 'tiktokv.com' || host.endsWith('.tiktokv.com')) {
    return 'tiktok';
  }
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
    return 'vimeo';
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
    return 'youtube';
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return 'instagram';
  }
  if (host === 'twitter.com' || host.endsWith('.twitter.com') || host === 'x.com' || host.endsWith('.x.com')) {
    return 'twitter';
  }
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') {
    return 'facebook';
  }
  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'v.redd.it') {
    return 'reddit';
  }
  if (DIRECT_VIDEO_EXTENSIONS.test(url.pathname)) {
    return 'direct';
  }
  return 'web';
}

export function sanitizeFilename(rawTitle: string, extension: string): { asciiFallback: string; utf8Encoded: string } {
  const cleanExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
  const normalizedTitle = rawTitle
    .replace(/[\r\n\t/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

  const safeDisplay = normalizedTitle || 'nazzil-video';
  const asciiBase = safeDisplay
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'nazzil-video';

  return {
    asciiFallback: `${asciiBase}.${cleanExt}`,
    utf8Encoded: encodeURIComponent(`${safeDisplay}.${cleanExt}`),
  };
}
