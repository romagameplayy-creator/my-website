import { Film, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getPlatformLabel, type DownloadHistoryItem } from '../lib/formatters';

interface HistorySectionProps {
  items: DownloadHistoryItem[];
  onReExtract: (url: string) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onFocusExtractor: () => void;
}

type HistoryFilter = 'all' | 'tiktok' | 'direct' | 'other';

export function HistorySection({
  items,
  onReExtract,
  onRemoveItem,
  onClearAll,
  onFocusExtractor,
}: HistorySectionProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'tiktok' && item.platform !== 'tiktok') return false;
      if (filter === 'direct' && item.platform !== 'direct') return false;
      if (filter === 'other' && (item.platform === 'tiktok' || item.platform === 'direct')) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.sourceUrl.toLowerCase().includes(q) ||
          item.quality.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, filter, query]);

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  return (
    <section id="history" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">سجل التنزيلات</h2>
          <p className="mt-1 text-sm text-slate-600">
            يُحفظ سجل الفيديوهات التي قمت بتحليلها أو تنزيلها محلياً على جهازك فقط لسهولة الرجوع إليها.
          </p>
        </div>

        {items.length > 0 ? (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>مسح السجل بالكامل</span>
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <div
          data-testid="history-empty-state"
          className="mt-6 rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center"
        >
          <Film className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-bold text-slate-900">لا توجد تنزيلات مسجلة بعد</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            عند تحليل رابط فيديو والضغط على زر التنزيل، سيظهر الفيديو هنا لتتمكن من إعادة تحميله لاحقاً بضغطة واحدة.
          </p>
          <button
            type="button"
            onClick={onFocusExtractor}
            className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ابدأ بتحليل أول رابط
          </button>
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="tablist" aria-label="تصفية سجل التنزيلات" className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'tiktok', label: 'تيك توك' },
                  { id: 'direct', label: 'روابط مباشرة' },
                  { id: 'other', label: 'منصات أخرى' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <label htmlFor="history-search" className="sr-only">
                بحث في سجل التنزيلات
              </label>
              <Search
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="history-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالعنوان أو الرابط..."
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pr-9 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div
            data-testid="history-list"
            className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white"
          >
            {filteredItems.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-slate-600">
                لا توجد نتائج مطابقة لبحثك في السجل.
              </div>
            ) : (
              filteredItems.map((item) => (
                <div
                  key={item.id}
                  data-testid="history-item"
                  className="flex flex-col gap-3 px-4 py-3.5 hover:bg-slate-50/70 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{item.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span>{getPlatformLabel(item.platform)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono uppercase">{item.extension}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.quality}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(item.savedAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onReExtract(item.sourceUrl)}
                      aria-label={`إعادة تحليل ${item.title}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>إعادة تحليل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`حذف ${item.title}`}
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
