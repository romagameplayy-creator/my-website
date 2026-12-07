import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTikTokEmbedHtml, parseTikTokTotalVideoCount } from './tiktokProfileParser';
import { extractTikTokProfileHandle, parseAndValidateUrl } from './urlSafety';

test('extractTikTokProfileHandle detects profile URLs and ignores video URLs', () => {
  const profile = parseAndValidateUrl('https://www.tiktok.com/@m.security2');
  assert.equal(profile.ok, true);
  if (profile.ok) {
    assert.equal(extractTikTokProfileHandle(profile.url), 'm.security2');
  }

  const shorthand = parseAndValidateUrl('@m.security2');
  assert.equal(shorthand.ok, true);
  if (shorthand.ok) {
    assert.equal(shorthand.url.toString(), 'https://www.tiktok.com/@m.security2');
    assert.equal(extractTikTokProfileHandle(shorthand.url), 'm.security2');
  }

  const singleVideo = parseAndValidateUrl('https://www.tiktok.com/@m.security2/video/7252740484853009666');
  assert.equal(singleVideo.ok, true);
  if (singleVideo.ok) {
    assert.equal(extractTikTokProfileHandle(singleVideo.url), null);
  }
});

test('parseTikTokEmbedHtml parses profile userInfo and valid public videoList items', () => {
  const state = {
    source: {
      data: {
        '/embed/@m.security2': {
          userInfo: {
            uniqueId: 'm.security2',
            nickname: 'm.security22',
            avatarThumbUrl: 'https://p16.tiktokcdn-eu.com/avatar.jpg',
            followerCount: 59800,
            heartCount: 1600000,
            signature: 'Bio text',
            privateAccount: false,
          },
          videoList: [
            {
              id: '7252740484853009666',
              desc: 'فيديو أول',
              ratio: '540p',
              width: 576,
              height: 1024,
              coverUrl: 'https://p16.tiktokcdn-eu.com/cover1.jpg',
              playAddr: 'https://v45.tiktokcdn-eu.com/video1.mp4',
              playCount: 12000,
              privateItem: false,
              authorUniqueId: 'm.security2',
            },
            {
              id: '999',
              desc: 'Private item should be skipped',
              playAddr: 'https://v45.tiktokcdn-eu.com/private.mp4',
              privateItem: true,
            },
          ],
        },
      },
    },
  };

  const html = `<html><body><script id="__FRONTITY_CONNECT_STATE__">${JSON.stringify(state)}</script></body></html>`;
  const parsed = parseTikTokEmbedHtml(html, 'm.security2', 'https://www.tiktok.com/@m.security2');

  assert.ok(parsed);
  assert.equal(parsed.profile.handle, 'm.security2');
  assert.equal(parsed.profile.nickname, 'm.security22');
  assert.equal(parsed.videos.length, 1);
  assert.equal(parsed.videos[0].id, '7252740484853009666');
  assert.equal(parsed.videos[0].directUrl, 'https://v45.tiktokcdn-eu.com/video1.mp4');
});

test('parseTikTokTotalVideoCount extracts total count from universal rehydration script', () => {
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{"__DEFAULT_SCOPE__":{"webapp.user-detail":{"userInfo":{"stats":{"videoCount":318}}}}}</script>`;
  assert.equal(parseTikTokTotalVideoCount(html), 318);
});
