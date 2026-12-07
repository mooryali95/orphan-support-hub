import { createFileRoute } from "@tanstack/react-router";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

/**
 * العودة من بوابة الدفع. الرابط لا يحمل إلا معرّف الكفالة مفتاحاً للقراءة؛ الحال نفسها
 * يقرؤها الخادم لدفعة المتّصل (`getMyPaymentReturn`). المكوّن في payment.return.lazy.tsx.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const RETURN_COPY_HEAD = defineCopy("routes/payment.return.head", {
  ar: {
    title: "حال الدفعة",
  },
  en: {
    title: "Payment status",
  },
});

export const RETURN_COPY = defineCopy("routes/payment.return", {
  ar: {
    ...RETURN_COPY_HEAD.ar,
  },
  en: {
    ...RETURN_COPY_HEAD.en,
  },
});

export const Route = createFileRoute("/_authenticated/payment/return")({
  validateSearch: (raw: Record<string, unknown>): { s?: string } =>
    typeof raw["s"] === "string" && UUID.test(raw["s"]) ? { s: raw["s"] } : {},
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(RETURN_COPY_HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
});
