import test from 'node:test';
import assert from 'node:assert/strict';
import { extractVideoMetadataFromHtml } from './htmlVideoExtractor';

test('extractVideoMetadataFromHtml extracts OpenGraph, video tags, and JSON-LD', () => {
  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="مقطع وثائقي عن الطبيعة" />
        <meta property="og:image" content="/thumbs/cover.jpg" />
        <meta property="og:video:secure_url" content="https://cdn.example.org/videos/nature-1080.mp4" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "VideoObject",
            "contentUrl": "/media/nature-720.mp4",
            "duration": "PT1M35S",
            "author": { "@type": "Person", "name": "Studio Alpha" }
          }
        </script>
      </head>
      <body>
        <video poster="/thumbs/alt.jpg">
          <source src="https://cdn.example.org/videos/nature-480.webm" type="video/webm" label="480p" />
        </video>
      </body>
    </html>
  `;

  const meta = extractVideoMetadataFromHtml(sampleHtml, 'https://example.org/watch/nature');
  assert.equal(meta.title, 'مقطع وثائقي عن الطبيعة');
  assert.equal(meta.thumbnailUrl, 'https://example.org/thumbs/cover.jpg');
  assert.equal(meta.durationSeconds, 95);
  assert.equal(meta.author, 'Studio Alpha');
  assert.equal(meta.candidates.length, 3);
  assert.equal(meta.candidates[0].url, 'https://cdn.example.org/videos/nature-1080.mp4');
  assert.equal(meta.candidates[1].url, 'https://example.org/media/nature-720.mp4');
  assert.equal(meta.candidates[2].extension, 'webm');
  assert.equal(meta.candidates[2].qualityLabel, 'جودة 480p');
});

test('extractVideoMetadataFromHtml ignores javascript: and blob: URLs', () => {
  const html = `
    <video src="blob:https://example.org/1234"></video>
    <video src="javascript:alert(1)"></video>
  `;
  const meta = extractVideoMetadataFromHtml(html, 'https://example.org/');
  assert.equal(meta.candidates.length, 0);
});
