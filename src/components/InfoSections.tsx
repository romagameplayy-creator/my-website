import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

const FAQ_ITEMS = [
  {
    q: 'هل يمكنني تحميل فيديوهات تيك توك بدون علامة مائية؟',
    a: 'نعم، عند لصق أي رابط فيديو تيك توك عام يقوم المحرك باستخراج نسخة HD ونسخة قياسية خاليتين تماماً من العلامة المائية، بالإضافة إلى خيار تنزيل الصوت بصيغة MP3.',
  },
  {
    q: 'ما هي الروابط الأخرى التي يدعمها الموقع؟',
    a: 'يدعم الموقع روابط الفيديو المباشرة (MP4, WebM, MOV)، وروابط فيميو وريديت، بالإضافة إلى استخراج الفيديوهات المدمجة تلقائياً من صفحات ومقالات الويب العامة.',
  },
  {
    q: 'أين يتم حفظ الفيديوهات التي أقوم بتحميلها؟',
    a: 'تُنزّل الملفات مباشرة إلى مجلد التنزيلات في جهازك أو هاتفك، ولا نحتفظ بأي نسخ من الفيديوهات على خوادمنا.',
  },
  {
    q: 'لماذا لا تقبل بعض المنصات تنزيل بعض الروابط؟',
    a: 'الفيديوهات الخاصة أو المحمية بتسجيل الدخول أو البث المشفر لا يمكن سحبها بدون صلاحية دخول، لذا تظهر رسالة توضيحية عندما يكون الفيديو غير متاح للعامة.',
  },
];

export function InfoSections() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <>
      <section id="platforms" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            مصادر التنزيل المدعومة
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            محرك تحليل متعدد المسارات يتعرف تلقائياً على نوع الرابط ويختار أنسب طريقة لاستخراج أعلى جودة متاحة.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-medium text-blue-700">01. المنصة الأكثر طلباً</p>
            <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
              فيديوهات تيك توك بدون علامة مائية + استخراج الصوت
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              يدعم الروابط الكاملة والروابط المختصرة (vm.tiktok.com و vt.tiktok.com) مع توفير خيارات الجودة العالية HD والجودة القياسية وملف الصوت MP3 منفصلاً.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums">
              <span>MP4 HD 1080p</span>
              <span aria-hidden="true">·</span>
              <span>MP4 قياسي</span>
              <span aria-hidden="true">·</span>
              <span>MP3 صوت نقي</span>
              <span aria-hidden="true">·</span>
              <span>معاينة قبل التحميل</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-medium text-slate-500">02. روابط مباشرة</p>
            <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
              ملفات الفيديو والصوت المباشرة
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              أي رابط ينتهي بـ MP4 أو WebM أو MOV أو MP3 يتم فحص حجمه الفعلي وتمريره للتحميل المباشر باسم ملف واضح.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-medium text-slate-500">03. استكشاف الويب</p>
            <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
              أي فيديو داخل صفحات الإنترنت
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              يفحص الصفحة بحثاً عن وسوم HTML5 Video وبيانات OpenGraph و JSON-LD لعرض كل ملفات الفيديو القابلة للحفظ.
            </p>
          </div>

          <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-medium text-slate-500">04. فيميو وريديت</p>
            <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
              استخراج الجودات المتعددة من المنصات المفتوحة
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              عند إدخال رابط من Vimeo أو Reddit يتم فرز الدقات المتوفرة من الأعلى للأقل مع عرض حجم كل ملف قبل بدء التنزيل.
            </p>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="font-display text-2xl font-bold text-slate-900">طريقة الاستخدام في 3 خطوات</h2>

          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <span className="font-mono text-sm font-medium text-blue-700 tabular-nums">01</span>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">انسخ رابط الفيديو</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                من تطبيق تيك توك اضغط على «مشاركة» ثم «نسخ الرابط»، أو انسخ رابط أي صفحة أو ملف فيديو من المتصفح.
              </p>
            </div>

            <div>
              <span className="font-mono text-sm font-medium text-blue-700 tabular-nums">02</span>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">الصق الرابط واضغط استخراج</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                ضع الرابط في الخانة الرئيسية واضغط «استخراج الفيديو» ليتم فحص الرابط وجلب كافة الصيغ المتاحة.
              </p>
            </div>

            <div>
              <span className="font-mono text-sm font-medium text-blue-700 tabular-nums">03</span>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">عاين الفيديو واختر الجودة</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                شغّل المعاينة للتأكد من المقطع، ثم اضغط «تنزيل الملف» لحفظه فوراً على جهازك.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-3xl">
          <h2 className="font-display text-2xl font-bold text-slate-900">الأسئلة الشائعة</h2>
          <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200 bg-white rounded-2xl border overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 py-4 text-right text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen ? (
                    <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-4 text-sm leading-relaxed text-slate-600">
                      {item.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
