import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPlatform,
  isBlockedHostnameOrIp,
  isBlockedIpAddress,
  parseAndValidateUrl,
  sanitizeFilename,
} from './urlSafety';

test('parseAndValidateUrl rejects empty, whitespace, and non-http protocols', () => {
  assert.equal(parseAndValidateUrl('').ok, false);
  assert.equal(parseAndValidateUrl('   ').ok, false);
  assert.equal(parseAndValidateUrl('ftp://example.com/video.mp4').ok, false);
  assert.equal(parseAndValidateUrl('javascript:alert(1)').ok, false);
  assert.equal(parseAndValidateUrl('https://user:pass@example.com/v.mp4').ok, false);
});

test('parseAndValidateUrl blocks SSRF hostnames and private IP ranges', () => {
  assert.equal(parseAndValidateUrl('http://localhost:3000/api').ok, false);
  assert.equal(parseAndValidateUrl('http://127.0.0.1/test.mp4').ok, false);
  assert.equal(parseAndValidateUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(parseAndValidateUrl('http://10.0.0.5/video.mp4').ok, false);
  assert.equal(parseAndValidateUrl('http://192.168.1.10/video.mp4').ok, false);
  assert.equal(parseAndValidateUrl('http://172.16.5.4/video.mp4').ok, false);
  assert.equal(parseAndValidateUrl('http://[::1]/video.mp4').ok, false);
  assert.equal(parseAndValidateUrl('http://2130706433/').ok, false);
  assert.equal(isBlockedIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedHostnameOrIp('internal.local'), true);
});

test('parseAndValidateUrl normalizes valid URLs and detects platforms', () => {
  const tiktok = parseAndValidateUrl('tiktok.com/@scout2015/video/6718335390845095173');
  assert.equal(tiktok.ok, true);
  if (tiktok.ok) {
    assert.equal(tiktok.url.protocol, 'https:');
    assert.equal(detectPlatform(tiktok.url), 'tiktok');
  }

  const direct = parseAndValidateUrl('https://cdn.example.com/clips/sample.mp4?hd=1');
  assert.equal(direct.ok, true);
  if (direct.ok) {
    assert.equal(detectPlatform(direct.url), 'direct');
  }

  const vimeo = parseAndValidateUrl('https://vimeo.com/76979871');
  assert.equal(vimeo.ok, true);
  if (vimeo.ok) {
    assert.equal(detectPlatform(vimeo.url), 'vimeo');
  }
});

test('sanitizeFilename strips dangerous characters and preserves safe fallback', () => {
  const res = sanitizeFilename('فيديو تجريبي / اختبار: 2026', 'MP4');
  assert.equal(res.asciiFallback.endsWith('.mp4'), true);
  assert.equal(res.asciiFallback.includes('/'), false);
  assert.equal(decodeURIComponent(res.utf8Encoded).endsWith('.mp4'), true);
});
