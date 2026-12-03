/**
 * توجيه الدفع في العرض التفاعلي: طرقٌ نموذجية بالمزوّد التجريبي وحده (`fake`)، تُحسب
 * بالدالة الحقيقية نفسها (`resolveCheckoutOptions`) فيرى الزائر الترتيب حسب دولته كما
 * سيعمل. لا مزوّد حقيقي يُذكر، ولا دفع. يُسجَّل بنداءٍ صريح (`registerPaymentDemos`).
 */
import { registerDemo } from "@/lib/data-port";
import type { PaymentAdminOverview, PublicCheckoutOptions } from "@/lib/payment-routing.functions";
import { resolvePayerCountry } from "@/lib/payer-country";
import { resolveCheckoutOptions, type RouteRow } from "@/lib/payment-routes";

const sample = (
  scope: string,
  priority: number,
  method: string,
  label_ar: string,
  label_en: string,
  currency: string,
  recurring: boolean,
): RouteRow => ({
  scope,
  priority,
  provider: "fake",
  method,
  label_ar: `${label_ar} (محاكاة)`,
  label_en: `${label_en} (simulated)`,
  currency,
  min: null,
  max: null,
  recurring,
  enabled: true,
  env: "live",
});

export const TRY_ROUTES: readonly RouteRow[] = ["EUR", "USD"].flatMap((cur) => [
  sample("DEFAULT", cur === "EUR" ? 1 : 3, "card", "بطاقة", "Card", cur, true),
  sample("DEFAULT", cur === "EUR" ? 2 : 4, "bank", "تحويل بنكي", "Bank transfer", cur, false),
  sample("EG", cur === "EUR" ? 1 : 4, "wallet", "محفظة محلية", "Local wallet", cur, false),
  sample("EG", cur === "EUR" ? 2 : 5, "card", "بطاقة", "Card", cur, true),
  sample("EG", cur === "EUR" ? 3 : 6, "cash", "دفع نقدي", "Cash payment", cur, false),
  sample("US", cur === "EUR" ? 1 : 3, "wallet", "محفظة الهاتف", "Phone wallet", cur, true),
  sample("US", cur === "EUR" ? 2 : 4, "card", "بطاقة", "Card", cur, true),
]);

type OptionsInput = {
  data: {
    country?: string | null;
    stored?: string | null;
    amount: number;
    currency: string;
    recurring: boolean;
  };
};

/** العرض للقراءة وحدها: لا مسودة ولا نشر ولا إيقاف. */
const READ_ONLY = async () => ({ ok: false as const, missing: false, error: "sample_read_only" });
export function registerPaymentDemos() {
  registerDemo("payments.admin.open", READ_ONLY);
  registerDemo("payments.admin.save", READ_ONLY);
  registerDemo("payments.admin.submit", READ_ONLY);
  registerDemo("payments.admin.return", READ_ONLY);
  registerDemo("payments.admin.discard", READ_ONLY);
  registerDemo("payments.admin.publish", READ_ONLY);
  registerDemo("payments.admin.stop", READ_ONLY);
  registerDemo("payments.admin.copy", READ_ONLY);
  // تقارير المكاتب في التجربة: لا تقارير حقيقية، والمراجعة للقراءة وحدها.
  registerDemo("admin.officeReports", async () => ({ ok: true as const, data: [] }));
  registerDemo("admin.officeReports.review", async () => ({
    ok: false as const,
    error: "sample_read_only",
  }));
  registerDemo("payments.fx.set", READ_ONLY);
  registerDemo("payments.fx.maxAge", READ_ONLY);
  // التجربة لا تعرض مقابلاً محلياً بسعرٍ نموذجي: الخصم بعملة التحصيل وحده.
  registerDemo("payments.fx", async () => null);
  registerDemo("payments.fx.admin", async () => ({
    ok: true as const,
    data: { max_age_days: 7, rates: [] },
  }));
  registerDemo(
    "payments.options",
    async ({ data }: OptionsInput): Promise<PublicCheckoutOptions> => {
      let payer = resolvePayerCountry({ explicit: data.country, stored: data.stored });
      // بلا اختيارٍ ولا محفوظ: اقتراح الحافة من الخادم نفسه، كما في المنصّة الحقيقية.
      if (!payer.code) {
        const { getPayerCountry } = await import("@/lib/payment-routing.functions");
        payer = await getPayerCountry({ data: {} }).catch(() => payer);
      }
      const out = resolveCheckoutOptions({
        ...data,
        routes: TRY_ROUTES,
        country: payer.code,
        ready: () => true,
      });
      return {
        country: payer.code,
        source: payer.source,
        version: 1,
        scope: out.scope,
        featured: out.featured,
        others: out.others,
        currencies: out.currencies,
        suggestedCurrency: out.suggestedCurrency,
      };
    },
  );
  registerDemo("payments.admin", async (): Promise<{ ok: true; data: PaymentAdminOverview }> => ({
    ok: true,
    data: {
      me: null,
      providers: [
        {
          id: "fake",
          label_ar: "مزوّد تجريبي",
          label_en: "Sandbox provider",
          kind: "sandbox",
          test_only: true,
          stopped: false,
          registered: true,
          ready: { test: true, live: false },
          secrets: [],
        },
      ],
      published: {
        id: "00000000-0000-4000-8000-000000000001",
        version: 1,
        status: "published",
        note: null,
        created_by: null,
        routes: [...TRY_ROUTES],
      },
      draft: null,
      audit: [],
    },
  }));
}
