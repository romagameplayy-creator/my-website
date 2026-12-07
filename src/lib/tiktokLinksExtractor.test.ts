import assert from 'node:assert/strict';
import test from 'node:test';
import { extractMultipleUrlsFromInput, extractTikTokVideoUrlsFromText } from './tiktokLinksExtractor.ts';

test('extractTikTokVideoUrlsFromText extracts full, relative, and JSON-escaped links from HTML', () => {
  const html = `
    <a href="https://www.tiktok.com/@m.security2/video/7252740484853009666">v1</a>
    <a href="/@m.security2/video/7237466146276936961">v2</a>
    <script>var u="https:\\/\\/www.tiktok.com\\/@m.security2\\/video\\/7103230198971190530";</script>
    <a href="https://www.tiktok.com/@othercreator/video/7999999999999999999">other</a>
  `;

  const filtered = extractTikTokVideoUrlsFromText(html, {
    handleHint: 'm.security2',
    excludeIds: new Set(['7252740484853009666']),
  });

  assert.equal(filtered.length, 2);
  assert.deepEqual(
    filtered.map((item) => item.id),
    ['7237466146276936961', '7103230198971190530']
  );
});

test('extractTikTokVideoUrlsFromText supports short vm/vt tiktok links', () => {
  const input = `
    https://vm.tiktok.com/ZM6abc123/
    https://vt.tiktok.com/ZS9xyz789/
    https://vm.tiktok.com/ZM6abc123/
  `;

  const result = extractTikTokVideoUrlsFromText(input);
  assert.equal(result.length, 2);
  assert.equal(result[0].url, 'https://vm.tiktok.com/ZM6abc123/');
  assert.equal(result[1].url, 'https://vt.tiktok.com/ZS9xyz789/');
});

test('extractMultipleUrlsFromInput detects multi-URL paste and ignores single URL', () => {
  assert.deepEqual(extractMultipleUrlsFromInput('https://www.tiktok.com/@m.security2'), []);

  const multi = extractMultipleUrlsFromInput(`
    https://www.tiktok.com/@m.security2/video/7252740484853009666
    https://www.tiktok.com/@m.security2/video/7237466146276936961
    https://www.tiktok.com/@m.security2/video/7252740484853009666
  `);
  assert.equal(multi.length, 2);
});
