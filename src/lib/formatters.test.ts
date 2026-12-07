import test from 'node:test';
import assert from 'node:assert/strict';
import { addHistoryEntry, formatBytes, formatDuration, parseStoredHistory } from './formatters';

test('formatBytes and formatDuration render clean values', () => {
  assert.equal(formatBytes(undefined), 'غير محدد');
  assert.equal(formatBytes(1024 * 1024 * 2.5), '2.5 م.ب');
  assert.equal(formatDuration(75), '01:15');
  assert.equal(formatDuration(3665), '1:01:05');
});

test('addHistoryEntry deduplicates same url and quality while preserving newest first', () => {
  const first = addHistoryEntry([], {
    sourceUrl: 'https://tiktok.com/@a/video/1',
    platform: 'tiktok',
    title: 'فيديو 1',
    quality: 'HD',
    extension: 'mp4',
  });
  assert.equal(first.length, 1);

  const second = addHistoryEntry(first, {
    sourceUrl: 'https://example.com/a.mp4',
    platform: 'direct',
    title: 'فيديو 2',
    quality: 'MP4',
    extension: 'mp4',
  });
  assert.equal(second.length, 2);
  assert.equal(second[0].title, 'فيديو 2');

  const third = addHistoryEntry(second, {
    sourceUrl: 'https://tiktok.com/@a/video/1',
    platform: 'tiktok',
    title: 'فيديو 1 محدث',
    quality: 'HD',
    extension: 'mp4',
  });
  assert.equal(third.length, 2);
  assert.equal(third[0].title, 'فيديو 1 محدث');

  assert.deepEqual(parseStoredHistory('invalid-json'), []);
});
