import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileUp,
  Film,
  FolderDown,
  Loader2,
  Play,
  Plus,
  Square,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  formatCompactCount,
  type ExtractedCollectionResult,
  type ProfileVideoItem,
} from '../lib/formatters';
import { extractTikTokVideoUrlsFromText } from '../lib/tiktokLinksExtractor';
import { sanitizeFilename } from '../lib/urlSafety';

interface ProfileCollectionViewProps {
  collection: ExtractedCollectionResult;
  onItemDownloaded: (item: ProfileVideoItem) => void;
  onBatchDownloaded: (count: number) => void;
  onAppendVideos: (newItems: ProfileVideoItem[]) => void;
}

const MAX_ZIP_ITEMS = 50;
const IMPORT_CHUNK_SIZE = 5;

export function ProfileCollectionView({
  collection,
  onItemDownloaded,
  onBatchDownloaded,
  onAppendVideos,
}: ProfileCollectionViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => collection.videos.map((v) => v.id));
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [isSequentialDownloading, setIsSequentialDownloading] = useState(false);
  const [sequentialDoneCount, setSequentialDoneCount] = useState(0);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const [isImporterOpen, setIsImporterOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; added: number; failed: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const abortImportRef = useRef(false);
  const lastCollectionSourceRef = useRef(collection.sourceUrl);
  const prevIdsRef = useRef<Set<string>>(new Set(collection.videos.map((v) => v.id)));

  useEffect(() => {
    if (lastCollectionSourceRef.current !== collection.sourceUrl) {
      lastCollectionSourceRef.current = collection.sourceUrl;
      const initialIds = collection.videos.map((v) => v.id);
      prevIdsRef.current = new Set(initialIds);
      setSelectedIds(initialIds);
      setPreviewVideoId(null);
      setBatchError(null);
      setBatchNotice(null);
      setSequentialDoneCount(0);
      setIsImporterOpen(false);
      setImportText('');
      setImportProgress(null);
      setImportError(null);
      abortImportRef.current = true;
      return;
    }

    const newlyAddedIds = collection.videos
      .filter((v) => !prevIdsRef.current.has(v.id))
      .map((v) => v.id);
    if (newlyAddedIds.length > 0) {
      newlyAddedIds.forEach((id) => prevIdsRef.current.add(id));
      setSelectedIds((prev) => Array.from(new Set([...prev, ...newlyAddedIds])));
    }
  }, [collection]);

  const existingIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const v of collection.videos) {
      set.add(v.id);
      set.add(v.postUrl);
    }
    return set;
  }, [collection.videos]);

  const detectedLinks = useMemo(
    () =>
      extractTikTokVideoUrlsFromText(importText, {
        handleHint: collection.profile.handle === 'batch-links' ? undefined : collection.profile.handle,
        excludeIds: existingIdSet,
      }),
    [importText, collection.profile.handle, existingIdSet]
  );

  const allSelected = collection.videos.length > 0 && selectedIds.length === collection.videos.length;
  const selectedVideos = collection.videos.filter((v) => selectedIds.includes(v.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(collection.videos.map((v) => v.id));
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const buildSingleDownloadUrl = (item: ProfileVideoItem) => {
    const params = new URLSearchParams({
      url: item.directUrl,
      filename: item.title,
      ext: item.extension || 'mp4',
    });
    return `/api/download?${params.toString()}`;
  };

  const runBatchImport = async (linksToImport: Array<{ id: string; url: string }>) => {
    if (linksToImport.length === 0) {
      setImportError('لم يتم العثور على روابط فيديوهات جديدة غير موجودة بالفعل في القائمة.');
      return;
    }

    abortImportRef.current = false;
    setIsImporting(true);
    setImportError(null);
    setBatchNotice(null);
    setImportProgress({ done: 0, total: linksToImport.length, added: 0, failed: 0 });

    let totalAdded = 0;
    let totalFailed = 0;
    let totalDone = 0;

    try {
      for (let i = 0; i < linksToImport.length; i += IMPORT_CHUNK_SIZE) {
        if (abortImportRef.current) break;
        const chunk = linksToImport.slice(i, i + IMPORT_CHUNK_SIZE);

        const response = await fetch('/api/extract-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: chunk.map((c) => c.url) }),
        });

        if (response.ok) {
          const data = (await response.json()) as { items?: ProfileVideoItem[]; failedCount?: number };
          const items = Array.isArray(data.items) ? data.items : [];
          if (items.length > 0) {
            onAppendVideos(items);
            totalAdded += items.length;
          }
          totalFailed += typeof data.failedCount === 'number' ? data.failedCount : chunk.length - items.length;
        } else {
          totalFailed += chunk.length;
        }

        totalDone += chunk.length;
        setImportProgress({
          done: totalDone,
          total: linksToImport.length,
          added: totalAdded,
          failed: totalFailed,
        });
      }

      if (totalAdded > 0) {
        setBatchNotice(`تم استيراد وإضافة ${totalAdded} فيديو جديد إلى القائمة بنجاح.`);
        if (!abortImportRef.current) {
          setImportText('');
        }
      } else if (!abortImportRef.current) {
        setImportError('تعذر جلب الفيديوهات من الروابط المحددة. تأكد من أن الفيديوهات عامة ومتاحة.');
      }
    } catch {
      setImportError('حدث خطأ أثناء استيراد الروابط. تحقق من الاتصال وحاول مجدداً.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleHtmlFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const content = await file.text();
      const extracted = extractTikTokVideoUrlsFromText(content, {
        handleHint: collection.profile.handle === 'batch-links' ? undefined : collection.profile.handle,
        excludeIds: existingIdSet,
      });

      if (extracted.length === 0) {
        setImportError('لم يتم العثور على روابط فيديوهات جديدة داخل هذا الملف. تأكد من تمرير الصفحة لأسفل قبل حفظها.');
        return;
      }

      setImportText(extracted.map((item) => item.url).join('\n'));
      await runBatchImport(extracted);
    } catch {
      setImportError('تعذر قراءة الملف المختار.');
    }
  };

  const handleBatchZipDownload = async () => {
    if (selectedVideos.length === 0) return;
    if (selectedVideos.length > MAX_ZIP_ITEMS) {
      setBatchError(
        `الحد الأقصى لملف ZIP الواحد هو ${MAX_ZIP_ITEMS} فيديو (${selectedVideos.length} محدد حالياً). حدد 50 فيديو لكل دفعة أو استخدم «تنزيل منفرد بالتتابع».`
      );
      return;
    }

    setBatchError(null);
    setBatchNotice(null);
    setIsZipping(true);

    try {
      const response = await fetch('/api/download-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          archiveName: `${collection.profile.handle}-videos`,
          items: selectedVideos.map((v) => ({
            id: v.id,
            url: v.directUrl,
            title: v.title,
          })),
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        setBatchError(errData.error || 'تعذر تجهيز ملف التحميل الجماعي.');
        return;
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const safeZipName = sanitizeFilename(`${collection.profile.handle}-videos`, 'zip').asciiFallback;
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = safeZipName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);

      onBatchDownloaded(selectedVideos.length);
      setBatchNotice(`تم تجهيز وتنزيل ملف ZIP يحتوي على ${selectedVideos.length} فيديو بنجاح.`);
    } catch {
      setBatchError('حدث خطأ أثناء تنزيل الأرشيف. تأكد من الاتصال وحاول مجدداً.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleSequentialDownload = async () => {
    if (selectedVideos.length === 0) return;
    setBatchError(null);
    setBatchNotice(null);
    setIsSequentialDownloading(true);
    setSequentialDoneCount(0);

    try {
      for (let i = 0; i < selectedVideos.length; i++) {
        const video = selectedVideos[i];
        const safeName = sanitizeFilename(video.title, 'mp4').asciiFallback;
        const anchor = document.createElement('a');
        anchor.href = buildSingleDownloadUrl(video);
        anchor.download = safeName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        onItemDownloaded(video);
        setSequentialDoneCount(i + 1);
        if (i < selectedVideos.length - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
      }
      setBatchNotice(`تم بدء تنزيل ${selectedVideos.length} فيديو بشكل متتابع.`);
    } finally {
      setIsSequentialDownloading(false);
    }
  };

  const proxiedAvatar = collection.profile.avatarUrl
    ? `/api/media-proxy?url=${encodeURIComponent(collection.profile.avatarUrl)}`
    : undefined;

  const hasMoreOnProfile =
    collection.profile.totalVideoCount !== undefined &&
    collection.profile.totalVideoCount > collection.videos.length;

  return (
    <section
      aria-label="فيديوهات الحساب المستخرجة"
      data-testid="profile-collection-view"
      className="mt-8 space-y-5"
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100 flex items-center justify-center">
              {proxiedAvatar && !avatarFailed ? (
                <img
                  src={proxiedAvatar}
                  alt={collection.profile.nickname}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-6 w-6 text-slate-500" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  {collection.profile.nickname}
                </h2>
                {collection.profile.handle !== 'batch-links' ? (
                  <span dir="ltr" className="font-mono text-xs text-slate-500">
                    @{collection.profile.handle}
                  </span>
                ) : null}
              </div>

              {collection.profile.bio ? (
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{collection.profile.bio}</p>
              ) : null}

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                {collection.profile.followerCount !== undefined ? (
                  <>
                    <span>{formatCompactCount(collection.profile.followerCount)} متابع</span>
                    <span aria-hidden="true">·</span>
                  </>
                ) : null}
                {collection.profile.heartCount !== undefined ? (
                  <>
                    <span>{formatCompactCount(collection.profile.heartCount)} إعجاب</span>
                    <span aria-hidden="true">·</span>
                  </>
                ) : null}
                <span className="font-semibold text-slate-700" data-testid="loaded-videos-count">
                  {collection.videos.length} فيديو جاهز للتنزيل
                </span>
                {collection.profile.totalVideoCount ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>من إجمالي {collection.profile.totalVideoCount} فيديو</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsImporterOpen((prev) => !prev)}
            data-testid="toggle-importer-btn"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{hasMoreOnProfile ? 'استيراد باقي الفيديوهات' : 'إضافة روابط أخرى'}</span>
          </button>
        </div>

        {collection.note ? (
          <div
            role="status"
            className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span className="leading-relaxed">{collection.note}</span>
            </div>
            {!isImporterOpen ? (
              <button
                type="button"
                onClick={() => setIsImporterOpen(true)}
                className="inline-flex min-h-[34px] items-center gap-1 self-start rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:self-auto"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>جلب باقي الفيديوهات</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {isImporterOpen ? (
          <div
            data-testid="profile-importer-panel"
            className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  استيراد باقي فيديوهات الصفحة دفعة واحدة
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  لتنزيل كل الفيديوهات القديمة من الصفحة: افتح صفحة الحساب في متصفحك وانزل لأسفل حتى تظهر الفيديوهات، ثم احفظ الصفحة بضغط{' '}
                  <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]">Ctrl+S</kbd>{' '}
                  وارفع ملف الـ HTML هنا، أو الصق الروابط مباشرة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImporterOpen(false)}
                aria-label="إغلاق لوحة الاستيراد"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer">
                <FileUp className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>رفع ملف الصفحة المحفوظ (.html)</span>
                <input
                  type="file"
                  accept=".html,.htm,.txt"
                  disabled={isImporting}
                  onChange={(e) => void handleHtmlFileUpload(e)}
                  data-testid="html-file-input"
                  className="sr-only"
                />
              </label>

              <span className="text-xs text-slate-500">
                يتم استخراج الروابط محلياً في متصفحك ثم إضافتها مباشرةً إلى الشبكة بالأسفل.
              </span>
            </div>

            <div>
              <label htmlFor="batch-links-textarea" className="block text-xs font-semibold text-slate-700 mb-1.5">
                أو الصق روابط فيديوهات تيك توك (أو محتوى الصفحة):
              </label>
              <textarea
                id="batch-links-textarea"
                data-testid="batch-links-textarea"
                rows={4}
                dir="ltr"
                value={importText}
                disabled={isImporting}
                onChange={(e) => {
                  setImportText(e.target.value);
                  if (importError) setImportError(null);
                }}
                placeholder={'https://www.tiktok.com/@m.security2/video/7252740484853009666\nhttps://www.tiktok.com/@m.security2/video/7237466146276936961'}
                className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-600 tabular-nums" data-testid="detected-links-count">
                  تم رصد <strong className="text-slate-900">{detectedLinks.length}</strong> رابط فيديو جديد
                </span>

                <div className="flex items-center gap-2">
                  {isImporting ? (
                    <button
                      type="button"
                      onClick={() => {
                        abortImportRef.current = true;
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>إيقاف الاستيراد</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={isImporting || detectedLinks.length === 0}
                    onClick={() => void runBatchImport(detectedLinks)}
                    data-testid="start-import-btn"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isImporting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>جاري الاستيراد...</span>
                      </>
                    ) : (
                      <span>استخراج وإضافة ({detectedLinks.length})</span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {importProgress ? (
              <div className="space-y-1.5" data-testid="import-progress">
                <div className="flex items-center justify-between text-xs text-slate-700 tabular-nums">
                  <span>
                    تم فحص {importProgress.done} من {importProgress.total} رابط (أُضيف {importProgress.added} فيديو)
                  </span>
                  <span>
                    {Math.round((importProgress.done / Math.max(importProgress.total, 1)) * 100)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{
                      width: `${Math.round((importProgress.done / Math.max(importProgress.total, 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}

            {importError ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{importError}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {collection.videos.length > 0 ? (
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}</span>
              </button>

              <span className="text-xs text-slate-600 tabular-nums" data-testid="selected-count">
                المحدد: {selectedVideos.length} من {collection.videos.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedVideos.length === 0 || isZipping || isSequentialDownloading}
                onClick={() => void handleSequentialDownload()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSequentialDownloading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>جاري التنزيل ({sequentialDoneCount}/{selectedVideos.length})</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>تنزيل منفرد بالتتابع</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={selectedVideos.length === 0 || isZipping || isSequentialDownloading}
                onClick={() => void handleBatchZipDownload()}
                data-testid="download-zip-btn"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isZipping ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>جاري ضغط وتنزيل ({selectedVideos.length})...</span>
                  </>
                ) : (
                  <>
                    <FolderDown className="h-4 w-4" aria-hidden="true" />
                    <span>تنزيل المحدد دفعة واحدة (ZIP)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : null}

        {batchError ? (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{batchError}</span>
          </div>
        ) : null}

        {batchNotice ? (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
          >
            <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{batchNotice}</span>
          </div>
        ) : null}
      </div>

      {collection.videos.length > 0 ? (
        <div
          data-testid="profile-videos-grid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {collection.videos.map((video, idx) => {
            const isSelected = selectedIds.includes(video.id);
            const isPreviewing = previewVideoId === video.id;
            const proxiedThumb = video.thumbnailUrl
              ? `/api/media-proxy?url=${encodeURIComponent(video.thumbnailUrl)}`
              : undefined;
            const proxiedPlay = `/api/media-proxy?url=${encodeURIComponent(video.directUrl)}`;
            const safeAttr = sanitizeFilename(video.title, 'mp4').asciiFallback;

            return (
              <article
                key={video.id}
                data-testid="profile-video-card"
                className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-colors ${
                  isSelected ? 'border-blue-700' : 'border-slate-200'
                }`}
              >
                <div className="relative aspect-[4/5] bg-slate-900 overflow-hidden">
                  {isPreviewing ? (
                    <video
                      src={proxiedPlay}
                      controls
                      autoPlay
                      playsInline
                      className="h-full w-full bg-black object-contain"
                    />
                  ) : (
                    <>
                      {proxiedThumb && !failedThumbIds[video.id] ? (
                        <img
                          src={proxiedThumb}
                          alt={video.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbIds((prev) => ({ ...prev, [video.id]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-900 px-4 text-center text-slate-300">
                          <Film className="h-8 w-8 text-blue-400" aria-hidden="true" />
                          <span className="text-xs">فيديو #{idx + 1}</span>
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25" />

                      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3">
                        <label className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleItem(video.id)}
                            aria-label={`تحديد الفيديو ${idx + 1}: ${video.title.slice(0, 40)}`}
                            className="h-4 w-4 accent-blue-700 cursor-pointer"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => setPreviewVideoId(video.id)}
                          aria-label={`معاينة الفيديو ${idx + 1}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-white transition-colors cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>معاينة</span>
                        </button>
                      </div>

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-3 py-2.5 text-xs text-slate-100 tabular-nums">
                        <span>{video.ratio || 'MP4'}</span>
                        {video.playCount !== undefined ? (
                          <span>{formatCompactCount(video.playCount)} مشاهدة</span>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <p className="line-clamp-2 text-xs leading-relaxed font-medium text-slate-800">
                    {video.title}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <a
                      href={video.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>الأصل</span>
                    </a>

                    <a
                      href={buildSingleDownloadUrl(video)}
                      download={safeAttr}
                      onClick={() => onItemDownloaded(video)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>تنزيل</span>
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
