import dns from 'node:dns/promises';
import net from 'node:net';
import { isBlockedIpAddress, parseAndValidateUrl } from '../src/lib/urlSafety.ts';

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

export async function assertPublicTargetUrl(rawUrl: string): Promise<URL> {
  const parsedResult = parseAndValidateUrl(rawUrl);
  if (!parsedResult.ok) {
    throw new UnsafeUrlError(parsedResult.error);
  }

  const parsed = parsedResult.url;
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new UnsafeUrlError('هذا العنوان غير مسموح به لأسباب أمنية.');
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UnsafeUrlError('تعذر الوصول إلى هذا النطاق. تأكد من صحة الرابط أو اتصالك.');
  }

  if (!records || records.length === 0) {
    throw new UnsafeUrlError('تعذر العثور على عنوان خادم لهذا الرابط.');
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new UnsafeUrlError('هذا النطاق يشير إلى عنوان داخلي غير مسموح به.');
    }
  }

  return parsed;
}

export interface SafeFetchOptions {
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRedirects?: number;
}

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
};

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 12000;

  let currentUrl = (await assertPublicTargetUrl(rawUrl)).toString();
  let method = options.method ?? 'GET';
  let body = options.body;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Request timeout')), timeoutMs);

    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method,
        headers: {
          ...DEFAULT_HEADERS,
          ...options.headers,
        },
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) {
        return { response, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertPublicTargetUrl(nextUrl)).toString();
      if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new UnsafeUrlError('تجاوز الرابط الحد الأقصى لإعادة التوجيه.');
}

export async function readLimitedText(response: Response, maxBytes = 2_000_000): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let result = '';
  for (const chunk of chunks) {
    result += decoder.decode(chunk, { stream: true });
  }
  result += decoder.decode();
  return result;
}
