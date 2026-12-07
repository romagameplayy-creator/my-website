import { AlertCircle, Check, Copy, Download, Film, Loader2, Music, Play } from 'lucide-react';
import { useState } from 'react';
import {
  formatBytes,
  formatDuration,
  getPlatformLabel,
  type ExtractedVideoResult,
  type VideoFormatOption,
} from '../lib/formatters';
import { sanitizeFilename } from '../lib/urlSafety';

interface VideoResultCardProps {
  result: ExtractedVideoResult;
  onDownloadTriggered: (format: VideoFormatOption) => void;
}

export function VideoResultCard({ result, onDownloadTriggered }: VideoResultCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [videoPreviewFailed, setVideoPreviewFailed] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const previewFormat =
    result.formats.find((f) => f.kind === 'video' && f.canProxyDownload && !f.requiresTranscode) ??
    result.formats.find((f) => f.kind === 'video' && f.canProxyDownload);

  const proxiedThumbnail = result.thumbnailUrl
    ? `/api/media-proxy?url=${encodeURIComponent(result.thumbnailUrl)}`
    : undefined;
  const proxiedPreviewVideo = previewFormat
    ? `/api/media-proxy?url=${encodeURIComponent(previewFormat.directUrl)}`
    : undefined;

  const handleCopy = async (format: VideoFormatOption) => {
    try {
      await navigator.clipboard.writeText(format.directUrl);
      setCopiedId(format.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === format.id ? null : prev)), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const buildDownloadHref = (format: VideoFormatOption) => {
    if (!format.canProxyDownload) return format.directUrl;
    const params = new URLSearchParams({
      url: format.directUrl,
      filename: result.title,
      ext: format.extension,
    });
    return `/api/download?${params.toString()}`;
  };

  const handleCompatibleDownload = async (format: VideoFormatOption) => {
    setDownloadError(null);
    setPreparingId(format.id);
    try {
      const response = await fetch('/api/prepare-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: format.directUrl,
          filename: result.title,
        }),
      });
      const payload = (await response.json()) as { downloadUrl?: string; error?: string };
      if (!response.ok || !payload.downloadUrl) {
        setDownloadError(payload.error || 'تعذر تجهيز ملف الفيديو للتنزيل.');
        return;
      }

      onDownloadTriggered(format);

      const safeName = sanitizeFilename(result.title, format.extension).asciiFallback;
      const anchor = document.createElement('a');
      anchor.href = payload.downloadUrl;
      anchor.download = safeName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      setDownloadError('تعذر الاتصال بالخادم لتجهيز الفيديو.');
    } finally {
      setPreparingId(null);
    }
  };

  let hostname = '';
  try {
    hostname = new URL(result.sourceUrl).hostname.replace(/^www\./, '');
  } catch {
    hostname = '';
  }

  return (
    <section
      aria-label="نتيجة تحليل الفيديو"
      data-testid="video-result-card"
      className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-between">
          <div className="relative aspect-video lg:aspect-auto lg:h-full min-h-[220px] max-h-[400px] overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
            {isPlayingPreview && proxiedPreviewVideo && !videoPreviewFailed ? (
              <video
                src={proxiedPreviewVideo}
                controls
                autoPlay
                playsInline
                onError={() => setVideoPreviewFailed(true)}
                className="h-full w-full bg-black object-contain"
              />
            ) : (
              <>
                {proxiedThumbnail && !imgFailed ? (
                  <img
                    src={proxiedThumbnail}
                    alt={`صورة مصغرة لفيديو: ${result.title}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 px-6 text-center text-slate-200">
                    <Film className="h-10 w-10 text-blue-400" aria-hidden="true" />
                    <p className="line-clamp-2 text-sm font-medium text-slate-300">{result.title}</p>
                  </div>
                )}

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4 text-white">
                  <div className="flex items-center gap-2 text-xs text-slate-200 tabular-nums">
                    <span>{getPlatformLabel(result.platform)}</span>
                    {result.durationSeconds ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">{formatDuration(result.durationSeconds)}</span>
                      </>
                    ) : null}
                  </div>

                  {proxiedPreviewVideo && !videoPreviewFailed ? (
                    <button
                      type="button"
                      onClick={() => setIsPlayingPreview(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>معاينة الفيديو</span>
                    </button>
                  ) : videoPreviewFailed ? (
                    <span className="text-xs text-amber-200">
                      المعاينة غير متاحة في المتصفح — يمكنك التنزيل مباشرة
                    </span>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{getPlatformLabel(result.platform)}</span>
              {result.author ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{result.author}</span>
                </>
              ) : null}
              {hostname ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="font-mono">
                    {hostname}
                  </span>
                </>
              ) : null}
            </div>

            <h2 className="mt-2 font-display text-xl font-bold leading-snug text-slate-900">
              {result.title}
            </h2>

            {result.note ? (
              <div
                role="status"
                className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <p className="leading-relaxed">{result.note}</p>
              </div>
            ) : null}

            {downloadError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <p>{downloadError}</p>
              </div>
            ) : null}

            {result.formats.length > 0 ? (
              <div className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
                {result.formats.map((format) => {
                  const isAudio = format.kind === 'audio';
                  const downloadHref = buildDownloadHref(format);
                  const isCopied = copiedId === format.id;
                  const isPreparing = preparingId === format.id;
                  const safeDownloadAttr = sanitizeFilename(result.title, format.extension).asciiFallback;

                  return (
                    <div
                      key={format.id}
                      data-testid="format-row"
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {isAudio ? (
                            <Music className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                          ) : (
                            <Film className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                          )}
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {format.label}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-mono uppercase">{format.extension}</span>
                          <span aria-hidden="true">·</span>
                          <span>{format.quality}</span>
                          {format.codecLabel ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{format.codecLabel}</span>
                            </>
                          ) : null}
                          {format.hasWatermark === false ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-medium">بدون علامة مائية</span>
                            </>
                          ) : null}
                          {format.sizeBytes ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatBytes(format.sizeBytes)}</span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(format)}
                          aria-label={`نسخ رابط ${format.label}`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>نسخ الرابط</span>
                            </>
                          )}
                        </button>

                        {format.requiresTranscode ? (
                          <button
                            type="button"
                            disabled={preparingId !== null}
                            onClick={() => void handleCompatibleDownload(format)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isPreparing ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                <span>جاري التحويل لـ H.264...</span>
                              </>
                            ) : (
                              <>
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>تنزيل الملف</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <a
                            href={downloadHref}
                            download={format.canProxyDownload ? safeDownloadAttr : undefined}
                            target={format.canProxyDownload ? undefined : '_blank'}
                            rel={format.canProxyDownload ? undefined : 'noopener noreferrer'}
                            onClick={() => onDownloadTriggered(format)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{format.canProxyDownload ? 'تنزيل الملف' : 'فتح الرابط'}</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
