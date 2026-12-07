import { AlertCircle, ClipboardPaste, Link2, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Header } from './components/Header';
import { HistorySection } from './components/HistorySection';
import { InfoSections } from './components/InfoSections';
import { ProfileCollectionView } from './components/ProfileCollectionView';
import { VideoResultCard } from './components/VideoResultCard';
import {
  addHistoryEntry,
  HISTORY_STORAGE_KEY,
  parseStoredHistory,
  type DownloadHistoryItem,
  type ExtractResponse,
  type ProfileVideoItem,
  type VideoFormatOption,
} from './lib/formatters';
import { extractMultipleUrlsFromInput } from './lib/tiktokLinksExtractor';
import { parseAndValidateUrl } from './lib/urlSafety';

const QUICK_SAMPLES = [
  {
    label: 'فيديو تيك توك',
    url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
  },
  {
    label: 'صفحة حساب تيك توك',
    url: 'https://www.tiktok.com/@m.security2',
  },
  {
    label: 'رابط MP4 مباشر',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  },
  {
    label: 'فيديو فيميو',
    url: 'https://vimeo.com/76979871',
  },
];

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ExtractResponse | null>(null);
  const [history, setHistory] = useState<DownloadHistoryItem[]>(() => {
    if (typeof window === 'undefined') return [];
    return parseStoredHistory(window.localStorage.getItem(HISTORY_STORAGE_KEY));
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const extractUrl = async (targetUrl: string) => {
    const multiUrls = extractMultipleUrlsFromInput(targetUrl);
    if (multiUrls.length >= 2) {
      setErrorMsg(null);
      setIsLoading(true);
      setResult(null);

      try {
        const allItems: ProfileVideoItem[] = [];
        for (let i = 0; i < multiUrls.length; i += 5) {
          const chunk = multiUrls.slice(i, i + 5);
          const response = await fetch('/api/extract-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ urls: chunk }),
          });
          if (response.ok) {
            const payload = (await response.json()) as { items?: ProfileVideoItem[] };
            if (Array.isArray(payload.items)) {
              allItems.push(...payload.items);
            }
          }
        }

        if (allItems.length === 0) {
          setErrorMsg('تعذر استخراج أي فيديو من الروابط المحددة.');
          return;
        }

        setResult({
          kind: 'collection',
          sourceUrl: multiUrls[0],
          platform: 'tiktok',
          profile: {
            handle: 'batch-links',
            nickname: 'قائمة روابط متعددة',
            totalVideoCount: multiUrls.length,
          },
          videos: allItems,
        });
      } catch {
        setErrorMsg('تعذر الاتصال بالخادم. تحقق من الاتصال وحاول مجدداً.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const check = parseAndValidateUrl(targetUrl);
    if (!check.ok) {
      setErrorMsg(check.error);
      setResult(null);
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);
    setResult(null);

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: check.url.toString() }),
      });

      const payload = (await response.json()) as ExtractResponse & { error?: string };
      if (!response.ok) {
        setErrorMsg(payload.error || 'تعذر تحليل الرابط. تأكد من صحته وحاول مرة أخرى.');
        return;
      }

      setResult(payload);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم. تحقق من الاتصال وحاول مجدداً.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void extractUrl(urlInput);
  };

  const handlePasteClick = async () => {
    inputRef.current?.focus();
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText && clipText.trim()) {
        setUrlInput(clipText.trim());
        setErrorMsg(null);
      }
    } catch {
      // Clipboard permission may not be granted; focusing input is the clean fallback
    }
  };

  const handleSampleClick = (sampleUrl: string) => {
    setUrlInput(sampleUrl);
    void extractUrl(sampleUrl);
  };

  const handleDownloadTriggered = (format: VideoFormatOption) => {
    if (!result || result.kind === 'collection') return;
    setHistory((prev) =>
      addHistoryEntry(prev, {
        sourceUrl: result.sourceUrl,
        platform: result.platform,
        title: result.title,
        quality: format.quality,
        extension: format.extension,
        thumbnailUrl: result.thumbnailUrl,
      })
    );
  };

  const handleCollectionItemDownloaded = (item: ProfileVideoItem) => {
    setHistory((prev) =>
      addHistoryEntry(prev, {
        sourceUrl: item.postUrl,
        platform: 'tiktok',
        title: item.title,
        quality: item.ratio || 'MP4',
        extension: 'mp4',
        thumbnailUrl: item.thumbnailUrl,
      })
    );
  };

  const handleCollectionBatchDownloaded = (count: number) => {
    if (!result || result.kind !== 'collection') return;
    setHistory((prev) =>
      addHistoryEntry(prev, {
        sourceUrl: result.sourceUrl,
        platform: result.platform,
        title: `حساب @${result.profile.handle} (${count} فيديو)`,
        quality: 'ZIP جماعي',
        extension: 'zip',
        thumbnailUrl: result.profile.avatarUrl,
      })
    );
  };

  const handleAppendCollectionVideos = (newItems: ProfileVideoItem[]) => {
    setResult((prev) => {
      if (!prev || prev.kind !== 'collection') return prev;
      const existingIds = new Set(prev.videos.map((v) => v.id));
      const uniqueNew = newItems.filter((item) => !existingIds.has(item.id));
      if (uniqueNew.length === 0) return prev;
      return {
        ...prev,
        videos: [...prev.videos, ...uniqueNew],
      };
    });
  };

  const handleReExtract = (sourceUrl: string) => {
    setUrlInput(sourceUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void extractUrl(sourceUrl);
  };

  const handleFocusExtractor = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    inputRef.current?.focus();
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header onQuickPasteClick={() => void handlePasteClick()} />

      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
          <div className="mx-auto max-w-3xl text-center">
            <h1
              className="font-display font-bold leading-tight tracking-tight text-slate-900 [text-wrap:balance]"
              style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3rem)' }}
            >
              نزّل فيديوهات تيك توك والويب بجودة عالية وبدون علامة مائية
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
              الصق رابط فيديو تيك توك أو أي رابط فيديو مباشر أو صفحة ويب لاستخراج الجودات المتاحة ومعاينتها وتنزيلها على جهازك فوراً.
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
            <form onSubmit={handleSubmit} noValidate>
              <label htmlFor="video-url-input" className="sr-only">
                رابط الفيديو
              </label>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                <div className="flex min-h-[52px] flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-slate-50/50 px-3 focus-within:border-blue-700 focus-within:bg-white transition-colors">
                  <Link2 className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                  <input
                    ref={inputRef}
                    id="video-url-input"
                    name="videoUrl"
                    type="text"
                    inputMode="url"
                    dir={urlInput.trim() ? 'ltr' : 'rtl'}
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="الصق رابط فيديو أو رابط صفحة حساب تيك توك (@username)..."
                    className={`min-w-0 flex-1 bg-transparent py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                      urlInput.trim() ? 'text-left font-mono' : 'text-right font-sans'
                    }`}
                  />

                  <div className="flex items-center gap-1 shrink-0">
                    {urlInput ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUrlInput('');
                          setErrorMsg(null);
                          setResult(null);
                          inputRef.current?.focus();
                        }}
                        aria-label="مسح الرابط"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => void handlePasteClick()}
                      aria-label="لصق الرابط من الحافظة"
                      className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>لصق</span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>جاري التحليل...</span>
                    </>
                  ) : (
                    <span>استخراج الفيديو</span>
                  )}
                </button>
              </div>
            </form>

            {errorMsg ? (
              <div
                role="alert"
                data-testid="extractor-error"
                className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
              <span className="shrink-0">جرّب رابطاً جاهزاً:</span>
              {QUICK_SAMPLES.map((sample) => (
                <button
                  key={sample.url}
                  type="button"
                  onClick={() => handleSampleClick(sample.url)}
                  className="font-medium text-blue-700 hover:text-blue-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div
              aria-live="polite"
              data-testid="extractor-loading"
              className="mt-8 rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5 h-56 animate-pulse rounded-xl bg-slate-200" />
                <div className="lg:col-span-7 space-y-4 py-2">
                  <div className="h-4 w-32 animate-pulse rounded bg-slate-200" />
                  <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />
                  <div className="space-y-3 pt-4">
                    <div className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {!isLoading && result ? (
            result.kind === 'collection' ? (
              <ProfileCollectionView
                collection={result}
                onItemDownloaded={handleCollectionItemDownloaded}
                onBatchDownloaded={handleCollectionBatchDownloaded}
                onAppendVideos={handleAppendCollectionVideos}
              />
            ) : (
              <VideoResultCard result={result} onDownloadTriggered={handleDownloadTriggered} />
            )
          ) : null}
        </section>

        <InfoSections />

        <HistorySection
          items={history}
          onReExtract={handleReExtract}
          onRemoveItem={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
          onClearAll={() => setHistory([])}
          onFocusExtractor={handleFocusExtractor}
        />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>نَزِّل — أداة سريعة لاستخراج وتنزيل الفيديوهات العامة من الإنترنت.</p>
          <div className="flex items-center gap-5">
            <a href="#platforms" className="hover:text-slate-900 transition-colors">
              المنصات
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors">
              طريقة الاستخدام
            </a>
            <a href="#faq" className="hover:text-slate-900 transition-colors">
              الأسئلة الشائعة
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
