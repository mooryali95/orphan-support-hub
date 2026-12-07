import { createFileRoute } from "@tanstack/react-router";

import { importWithRetry } from "@/lib/chunk-retry";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

/**
 * «جرّب المنصّة»: رحلة الداعم كاملةً للعميل بلا حساب ولا دفعٍ حقيقي — أطفالٌ افتراضيون،
 * ودفعٌ محاكى، و«أثري» من كفالاتٍ محفوظة في المتصفّح. منفصلةٌ عن الدليل والدفع الحقيقيين.
 */
// الغلاف (TryShell) في try.lazy.tsx: لا يدخل الحزمة المشتركة لكلّ الصفحات.
export const Route = createFileRoute("/try")({
  // كتالوج بقية الدول يُحمَّل هنا قبل أيّ قراءة، فلا يدخل حزمة الدخول ويجده كل ما تحت «جرّب».
  beforeLoad: () =>
    Promise.all([
      importWithRetry(() => import("@/lib/try-places")),
      // try-cycle is preloaded on entry to /try, so /try/journey and role pages find it cached
      importWithRetry(() => import("@/lib/try-cycle")),
      // نسخ مركز الكافل التجريبية في منفذ البيانات: تُسجَّل قبل أن تُرسم أيّ شاشة تحت «جرّب».
      importWithRetry(() => import("@/lib/try-sponsor-center")).then((m) =>
        m.registerSponsorCenterDemos(),
      ),
    ]).then(() => {}),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const c = copyOf(COPY_HEAD, l);
    return {
      meta: [
        { title: pageTitle(c.section, true, l) },
        { name: "description", content: c.description },
        { name: "robots", content: "noindex" },
      ],
    };
  },
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.head", {
  ar: {
    section: "جرّب المنصّة",
    description: "تجربةٌ كاملة لرحلة الكفالة ببياناتٍ نموذجية، دون حسابٍ ودون أي خصم.",
  },
  en: {
    section: "Try the platform",
    description:
      "The complete sponsorship journey with sample data. No account, and nothing is charged.",
  },
});

const COPY = defineCopy("routes/try", {
  ar: {
    ...COPY_HEAD.ar,
  },
  en: {
    ...COPY_HEAD.en,
  },
});
