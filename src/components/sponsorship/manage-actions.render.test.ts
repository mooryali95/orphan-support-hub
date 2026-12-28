import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import rows from "../../../supabase/tests/fixtures/manage-actions.json";

/**
 * صفحة إدارة الكفالة لا تعرض زرّاً تردّه القاعدة. `manage-actions.json` كلُّ حالٍ تعيدها القاعدة وما تقبله دوالُّها فيها، ويقيسه
 * SL-9 في `silence-verification.sql` بالدوالّ نفسها؛ وهنا تُرسم الصفحة وحوار الإنهاء بكلّ حالٍ منها ويُقرأ ما فيهما من أزرار.
 */
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: ReactNode }) => createElement("a", null, children),
}));
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, validator: () => chain, handler: (fn: unknown) => fn };
  const either = {
    server: () => ({ client: () => () => "ar" }),
    client: () => ({ server: () => () => "ar" }),
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createServerFn: () => chain,
    createIsomorphicFn: () => either,
  };
});
vi.mock("@/components/sponsorship/ChildTimeline", () => ({ ChildTimeline: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
// نصُّ الحوار يُقرأ بلا فتحه.
vi.mock("@/components/ui/dialog", () => {
  const plain = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
  return {
    DialogDescription: plain,
    DialogFooter: plain,
    DialogHeader: plain,
    DialogTitle: plain,
  };
});

const { ManageSponsorship } = await import("./ManageSponsorship");
const { ActionStrip } = await import("./ActionStrip");
const { CancelForm } = await import("./SponsorshipControls");

const ID = "11111111-1111-4111-8111-111111111111";
type Row = (typeof rows)[number];

/** كلُّ زرٍّ في الشاشتين، والفعل الذي يطلبه. زرٌّ ليس هنا يُسقط الاختبار. */
const BUTTONS: Record<string, string> = {
  "اختر المدّة": "pause",
  "Choose a length": "pause",
  استأنف: "resume",
  Resume: "resume",
  "عدّل المبلغ": "amount",
  "Change amount": "amount",
  "أنهِ الكفالة": "cancel",
  "End sponsorship": "cancel",
  "ألغِ الطلب": "cancel",
  "Cancel request": "cancel",
  "تابع الكفالة": "continue",
  "Continue the sponsorship": "continue",
  // حوار الإنهاء
  "أوقفها مؤقّتاً": "pause",
  "Pause it": "pause",
  "خفّض المبلغ": "amount",
  "Lower the amount": "amount",
  "أنهِ الكفالة آخر الشهر المدفوع": "cancel",
  "End at the close of the paid month": "cancel",
  "إنهاء الكفالة": "cancel",
  "Cancel the request": "cancel",
};

function sponsorship({ status, facts }: Row): MySponsorship {
  const is = (fact: string) => (facts as string[]).includes(fact);
  return {
    id: ID,
    amount: 50,
    currency: "USD",
    type: "monthly",
    status,
    created_at: "2026-09-01T00:00:00Z",
    started_at: status === "pending_payment" ? null : "2026-09-02T00:00:00Z",
    paused_until: is("paused_until") ? new Date(Date.now() + 5 * 86_400_000).toISOString() : null,
    cancel_effective_at: is("ending") ? "2027-01-16T00:00:00Z" : null,
    provider_subscription_id: is("card") ? "sub_1" : null,
    ...(is("other_currency") && { credited: { amount: 45, currency: "EUR" } }),
    ...(is("second_live") && { second_live: true }),
    orphan: { id: "o1", display_name: "سلمى", code: "C-7", monthly_need: 50, funded_monthly: 50 },
  } as MySponsorship;
}

async function screen(row: Row, locale: string, node: (s: MySponsorship) => ReactNode) {
  const s = sponsorship(row);
  const is = (fact: string) => (row.facts as string[]).includes(fact);
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(["my-sponsorships"], { sponsorships: [s], error: null });
  client.setQueryData(["ledger", ID], { ok: true, ledger: null });
  client.setQueryData(["giving-state"], {
    ok: true,
    sponsorships: ["active", "paused"].includes(row.status)
      ? [
          {
            id: ID,
            past_due_month: null,
            charge: row.charge,
            ...(is("continue_by") && { continue_by: "2027-01-09" }),
            ...(is("last_day") && { last_day: true }),
          },
        ]
      : [],
  });
  const { prelude } = await prerender(
    createElement(
      LocaleProvider,
      { locale, children: null },
      createElement(QueryClientProvider, { client }, node(s)),
    ),
  );
  return new Response(prelude).text();
}

async function offered(...of: Parameters<typeof screen>) {
  return [...(await screen(...of)).matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(
    ([, inner]) => {
      const label = (inner ?? "").replace(/<[^>]+>/g, "").trim();
      return BUTTONS[label] ?? `زرٌّ لا يُعرف: ${label}`;
    },
  );
}

/** ما تقبله القاعدة ولا تعرضه الصفحة عمداً: من أوقفها ثم طلب إنهاءها لا يُقال له إنها «تعود جارية». */
const accepted = (row: Row) =>
  row.accepts.filter((a) => a !== "resume" || !(row.facts as string[]).includes("ending"));

describe("ما تعرضه إدارة الكفالة هو ما تقبله القاعدة", () => {
  for (const locale of ["ar", "en"])
    for (const row of rows) {
      it(`${locale}: ${row.state}`, async () => {
        const page = await offered(row, locale, () =>
          createElement(ManageSponsorship, { sponsorshipId: ID }),
        );
        expect([...page].sort()).toEqual(accepted(row).sort());
      });
      // «استأنف الآن» و«تابع الكفالة» في «أثري» يقودان إلى فعلٍ تقبله القاعدة وتعرضه الصفحة.
      if (row.status === "paused")
        it(`${locale}: «يحتاج إجراءك»، ${row.state}`, async () => {
          const strip = await screen(row, locale, (s) =>
            createElement(ActionStrip, { list: [s], onPay: () => {}, paying: null }),
          );
          const can = accepted(row);
          expect(/استأنف الآن|Resume now/.test(strip)).toBe(can.includes("resume"));
          expect(/تابع الكفالة|Continue the sponsorship/.test(strip)).toBe(
            can.includes("continue"),
          );
        });
      if (row.accepts.includes("cancel"))
        it(`${locale}: حوار الإنهاء وبديلاه، ${row.state}`, async () => {
          const dialog = await offered(row, locale, (s) =>
            createElement(CancelForm, {
              s,
              name: "سلمى",
              card: Boolean(s.provider_subscription_id),
              onAlternative: () => {},
              onDone: async () => {},
            }),
          );
          // طلبٌ لم يُدفع يُلغى بلا بديل: لا شيء يُخفَّف فيه.
          const all = row.status === "pending_payment" ? ["cancel"] : ["pause", "amount", "cancel"];
          expect([...dialog].sort()).toEqual(all.filter((a) => row.accepts.includes(a)).sort());
        });
    }
});
