import 'dotenv/config';
import { ZipArchive } from 'archiver';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { sanitizeFilename } from './src/lib/urlSafety.ts';
import { getPreparedDownload, prepareCompatibleMp4 } from './server/mediaTranscoder.ts';
import { safeFetch, UnsafeUrlError } from './server/networkGuard.ts';
import { resolveBatchVideoItems, resolveVideoFromUrl } from './server/videoResolvers.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/extract', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'الرجاء إدخال رابط الفيديو أولاً.' });
      return;
    }

    try {
      const result = await resolveVideoFromUrl(rawUrl);
      res.json(result);
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        res.status(400).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'حدث خطأ أثناء تحليل الرابط.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/extract-batch', async (req, res) => {
    const rawUrls = Array.isArray(req.body?.urls) ? req.body.urls : [];
    const urls = rawUrls
      .filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
      .slice(0, 15);

    if (urls.length === 0) {
      res.status(400).json({ error: 'أرسل رابطاً واحداً على الأقل للاستخراج.' });
      return;
    }

    try {
      const result = await resolveBatchVideoItems(urls);
      res.json(result);
    } catch {
      res.status(500).json({ error: 'تعذر استخراج دفعة الروابط.' });
    }
  });

  app.post('/api/prepare-download', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const rawTitle = typeof req.body?.filename === 'string' ? req.body.filename : 'nazzil-video';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'رابط التنزيل مفقود.' });
      return;
    }

    try {
      const entry = await prepareCompatibleMp4(rawUrl, rawTitle);
      res.json({
        downloadUrl: `/api/prepared/${entry.token}`,
        sizeBytes: entry.sizeBytes,
      });
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        res.status(400).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'تعذر تجهيز الفيديو للتشغيل المتوافق.';
      res.status(422).json({ error: message });
    }
  });

  app.get('/api/prepared/:token', (req, res) => {
    const token = typeof req.params.token === 'string' ? req.params.token : '';
    if (!/^[0-9a-f-]{36}$/i.test(token)) {
      res.status(400).json({ error: 'معرّف التنزيل غير صالح.' });
      return;
    }

    const entry = getPreparedDownload(token);
    if (!entry || !fs.existsSync(entry.filePath)) {
      res.status(404).json({ error: 'انتهت صلاحية رابط التنزيل المؤقت. اضغط تنزيل مجدداً.' });
      return;
    }

    const { asciiFallback, utf8Encoded } = sanitizeFilename(entry.title, entry.extension);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`
    );
    res.setHeader('Content-Length', String(entry.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const stream = fs.createReadStream(entry.filePath);
    req.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    stream.pipe(res);
  });

  app.get('/api/download', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const rawTitle = typeof req.query.filename === 'string' ? req.query.filename : 'nazzil-video';
    const rawExt = typeof req.query.ext === 'string' ? req.query.ext : 'mp4';

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'رابط التنزيل مفقود.' });
      return;
    }

    try {
      const { response } = await safeFetch(rawUrl, { method: 'GET', timeoutMs: 25000 });
      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {});
        res.status(502).json({ error: 'تعذر تحميل الملف من الخادم المصدر.' });
        return;
      }

      const contentType = (response.headers.get('content-type') || 'application/octet-stream').toLowerCase();
      if (
        contentType.includes('text/') ||
        contentType.includes('application/json') ||
        contentType.includes('xml')
      ) {
        await response.body.cancel().catch(() => {});
        res.status(422).json({ error: 'الرابط لا يشير إلى ملف وسائط مباشر.' });
        return;
      }

      const { asciiFallback, utf8Encoded } = sanitizeFilename(rawTitle, rawExt);
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const contentEncoding = response.headers.get('content-encoding');
      const contentLength = response.headers.get('content-length');
      if (!contentEncoding && contentLength && /^\d+$/.test(contentLength)) {
        res.setHeader('Content-Length', contentLength);
      }

      const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'فشل تنزيل الملف من المصدر.' });
    }
  });

  app.post('/api/download-batch', async (req, res) => {
    const rawArchiveName = typeof req.body?.archiveName === 'string' ? req.body.archiveName : 'nazzil-videos';
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    const validItems = rawItems
      .filter(
        (item: unknown): item is { url: string; title?: string; id?: string } =>
          Boolean(item) && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string'
      )
      .slice(0, 50);

    if (validItems.length === 0) {
      res.status(400).json({ error: 'اختر فيديو واحداً على الأقل لتنزيله.' });
      return;
    }

    const { asciiFallback, utf8Encoded } = sanitizeFilename(rawArchiveName, 'zip');
    const archive = new ZipArchive({ store: true });
    let headersSent = false;
    let appendedCount = 0;

    res.on('close', () => {
      if (!res.writableEnded) {
        archive.abort();
      }
    });

    archive.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'تعذر إنشاء ملف الأرشيف.' });
      } else {
        res.end();
      }
    });

    try {
      for (let i = 0; i < validItems.length; i++) {
        const item = validItems[i];
        try {
          const { response } = await safeFetch(item.url, {
            method: 'GET',
            headers: { Referer: 'https://www.tiktok.com/' },
            timeoutMs: 20000,
          });

          if (!response.ok || !response.body) {
            await response.body?.cancel().catch(() => {});
            continue;
          }

          const ct = (response.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('text/') || ct.includes('application/json') || ct.includes('xml')) {
            await response.body.cancel().catch(() => {});
            continue;
          }

          if (!headersSent) {
            headersSent = true;
            res.setHeader('Content-Type', 'application/zip');
            res.setHeader(
              'Content-Disposition',
              `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`
            );
            res.setHeader('X-Content-Type-Options', 'nosniff');
            archive.pipe(res);
          }

          const indexPrefix = String(i + 1).padStart(2, '0');
          const cleanName = sanitizeFilename(item.title || `video-${i + 1}`, 'mp4').asciiFallback;
          const entryName = `${indexPrefix}-${cleanName}`;

          const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
          await new Promise<void>((resolveEntry) => {
            nodeStream.once('end', resolveEntry);
            nodeStream.once('error', resolveEntry);
            nodeStream.once('close', resolveEntry);
            archive.append(nodeStream, { name: entryName });
          });
          appendedCount++;
        } catch {
          // Skip unavailable or invalid item and continue packing the rest
        }
      }

      if (!headersSent || appendedCount === 0) {
        res.status(422).json({ error: 'تعذر تنزيل الفيديوهات المحددة من المصدر.' });
        return;
      }

      await archive.finalize();
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: 'حدث خطأ أثناء تجهيز التنزيل الجماعي.' });
      } else {
        res.end();
      }
    }
  });

  app.get('/api/media-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl.trim()) {
      res.status(400).end();
      return;
    }

    try {
      const forwardHeaders: Record<string, string> = {};
      if (typeof req.headers.range === 'string') {
        forwardHeaders.Range = req.headers.range;
      }

      const { response } = await safeFetch(rawUrl, {
        method: 'GET',
        headers: forwardHeaders,
        timeoutMs: 15000,
      });

      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {});
        res.status(response.status >= 400 ? response.status : 502).end();
        return;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (
        !contentType.startsWith('image/') &&
        !contentType.startsWith('video/') &&
        !contentType.startsWith('audio/') &&
        !contentType.includes('octet-stream')
      ) {
        await response.body.cancel().catch(() => {});
        res.status(415).end();
        return;
      }

      res.status(response.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');

      const acceptRanges = response.headers.get('accept-ranges');
      const contentRange = response.headers.get('content-range');
      const contentLength = response.headers.get('content-length');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength && /^\d+$/.test(contentLength)) res.setHeader('Content-Length', contentLength);

      const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        res.end();
      });
      nodeStream.pipe(res);
    } catch {
      res.status(400).end();
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
