import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { safeFetch } from './networkGuard.ts';

const WORK_DIR = path.join(os.tmpdir(), 'nazzil-transcode');
const MAX_TRANSCODE_BYTES = 120 * 1024 * 1024;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ITEMS = 10;

export interface PreparedDownloadEntry {
  token: string;
  filePath: string;
  title: string;
  extension: string;
  sizeBytes: number;
  createdAt: number;
}

const preparedCache = new Map<string, PreparedDownloadEntry>();

function runBinary(command: 'ffmpeg' | 'ffprobe', args: string[], timeoutMs = 90000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${command} timed out`));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} exited with code ${code}`));
      }
    });
  });
}

async function detectVideoCodec(filePath: string): Promise<string> {
  try {
    const { stdout } = await runBinary(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      10000
    );
    return stdout.trim().toLowerCase();
  } catch {
    return '';
  }
}

async function evictIfNeeded(): Promise<void> {
  const now = Date.now();
  for (const [token, entry] of preparedCache.entries()) {
    if (now - entry.createdAt > CACHE_TTL_MS) {
      preparedCache.delete(token);
      await fsp.unlink(entry.filePath).catch(() => {});
    }
  }
  while (preparedCache.size >= MAX_CACHE_ITEMS) {
    const oldestKey = preparedCache.keys().next().value;
    if (!oldestKey) break;
    const entry = preparedCache.get(oldestKey);
    preparedCache.delete(oldestKey);
    if (entry) {
      await fsp.unlink(entry.filePath).catch(() => {});
    }
  }
}

export function getPreparedDownload(token: string): PreparedDownloadEntry | undefined {
  const entry = preparedCache.get(token);
  if (!entry) return undefined;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
    preparedCache.delete(token);
    void fsp.unlink(entry.filePath).catch(() => {});
    return undefined;
  }
  return entry;
}

export async function prepareCompatibleMp4(rawUrl: string, title: string): Promise<PreparedDownloadEntry> {
  await fsp.mkdir(WORK_DIR, { recursive: true });
  await evictIfNeeded();

  const id = crypto.randomUUID();
  const inputPath = path.join(WORK_DIR, `${id}-in.mp4`);
  const outputPath = path.join(WORK_DIR, `${id}-h264.mp4`);

  const { response } = await safeFetch(rawUrl, { method: 'GET', timeoutMs: 20000 });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error('تعذر جلب ملف الفيديو من المصدر.');
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/') || contentType.includes('application/json') || contentType.includes('xml')) {
    await response.body.cancel().catch(() => {});
    throw new Error('الرابط لا يشير إلى ملف فيديو صالح.');
  }

  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_TRANSCODE_BYTES) {
    await response.body.cancel().catch(() => {});
    throw new Error('حجم الفيديو يتجاوز الحد المسموح للتحويل الفوري.');
  }

  let downloadedBytes = 0;
  try {
    const sourceStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
    sourceStream.on('data', (chunk: Buffer) => {
      downloadedBytes += chunk.byteLength;
      if (downloadedBytes > MAX_TRANSCODE_BYTES) {
        sourceStream.destroy(new Error('حجم الفيديو يتجاوز الحد المسموح للتحويل الفوري.'));
      }
    });
    await pipeline(sourceStream, fs.createWriteStream(inputPath));

    const codec = await detectVideoCodec(inputPath);
    let finalPath = inputPath;

    if (codec && codec !== 'h264') {
      try {
        await runBinary(
          'ffmpeg',
          [
            '-y',
            '-v',
            'error',
            '-i',
            inputPath,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            outputPath,
          ],
          90000
        );
        finalPath = outputPath;
        await fsp.unlink(inputPath).catch(() => {});
      } catch {
        finalPath = inputPath;
      }
    }

    const stat = await fsp.stat(finalPath);
    const entry: PreparedDownloadEntry = {
      token: id,
      filePath: finalPath,
      title,
      extension: 'mp4',
      sizeBytes: stat.size,
      createdAt: Date.now(),
    };
    preparedCache.set(id, entry);
    return entry;
  } catch (err) {
    await fsp.unlink(inputPath).catch(() => {});
    await fsp.unlink(outputPath).catch(() => {});
    throw err;
  }
}
