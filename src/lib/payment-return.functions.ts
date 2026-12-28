import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseDedications, relationOf } from "@/lib/gift-dedication";
import {
  paymentReturnState,
  refusedMoney,
  type PaymentReturn,
  type MoneyBack,
} from "@/lib/payment-return";
import type { MyRequest } from "@/lib/sponsorships.functions";

/**
 * حال آخر دفعةٍ لكفالةٍ يملكها المتّصل. الملكية تُتحقَّق بعميل المستخدم (RLS)، ثم تُقرأ
 * الدفعة بشرط `sponsor_id` نفسه؛ فمعرّفٌ لكفالة غيره يعود «منتهية» بلا أيّ تفصيل.
 */
/** سطر الإيصال بالعملتين والسعر وتاريخه لكل لغة، أو لا شيء إن لم يُعرض مقابلٌ محلي. */
async function displayLineOf(
  row: {
    amount: number | string;
    currency: string;
    display_currency: string | null;
    display_amount: number | string | null;
    display_rate: number | string | null;
    display_as_of: string | null;
  } | null,
): Promise<{ ar: string; en: string } | null> {
  if (!row?.display_currency || row.display_amount == null || row.display_rate == null) return null;
  if (!row.display_as_of) return null;
  const { receiptFxLine } = await import("@/lib/fx-display");
  const { formatMoney } = await import("@/lib/format");
  const snap = {
    currency: row.display_currency,
    amount: Number(row.display_amount),
    rate: Number(row.display_rate),
    asOf: row.display_as_of,
  };
  const charged = { amount: Number(row.amount), currency: row.currency };
  return {
    ar: receiptFxLine(snap, charged, "ar", formatMoney),
    en: receiptFxLine(snap, charged, "en", formatMoney),
  };
}

export const getMyPaymentReturn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ sponsorshipId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<PaymentReturn> => {
    const { supabase, userId } = context;
    const empty: PaymentReturn = {
      state: "expired",
      childName: null,
      amount: null,
      currency: null,
      reference: null,
    };

    const { data: sponsorship } = await supabase
      .from("sponsorships")
      .select("id, orphans(display_name)")
      .eq("id", data.sponsorshipId)
      .eq("sponsor_id", userId)
      .maybeSingle();
    if (!sponsorship) return empty;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { withPayments } = await import("@/integrations/supabase/types.extra");
    const { data: row } = await withPayments(supabaseAdmin)
      .from("sponsorship_payments")
      .select(
        "id, status, created_at, failure_reason, amount, currency, display_currency, display_amount, display_rate, display_as_of",
      )
      .eq("sponsorship_id", sponsorship.id)
      .eq("sponsor_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // بجلسة الكافل نفسه؛ تعذّرها يسكت عنها ولا يمسّ حال الدفعة.
    const { callRpc } = await import("@/lib/rpc-call");
    const mine = await callRpc<unknown>(supabase, "my_gift_dedications");
    // وصل مالُه ولم تبدأ به كفالة؟ وما تعذّرت قراءته لا يُخمَّن: الصفحة تقول تعذّر وتعيد.
    const asked = await callRpc<MyRequest[]>(supabase, "my_requests");
    if (!asked.ok) throw new Error("my_requests");
    const request = asked.data.find((r) => r.id === sponsorship.id);
    const state = paymentReturnState(row ?? null, Date.now(), request);
    // وصل ماله ولم يُقيَّد لكفالته (انتهت، أو بغير عملتها): المال عندنا، أيّاً كان صفُّ صفحته.
    let after: MoneyBack | undefined;
    if (state !== "success" && state !== "arrived") {
      const refused = await callRpc<MoneyBack[]>(supabaseAdmin, "refused_money", {
        _sponsorship: sponsorship.id,
      });
      if (!refused.ok) throw new Error("refused_money");
      after = refusedMoney(refused.data);
    }

    return {
      state: after ? "arrived" : state,
      ...(request ? { request } : {}),
      ...(after ? { after } : {}),
      childName: (sponsorship.orphans as { display_name?: string } | null)?.display_name ?? null,
      amount: row ? Number(row.amount) : null,
      currency: row?.currency ?? null,
      reference: row ? String(row.id).slice(0, 8).toUpperCase() : null,
      displayLine: await displayLineOf(row),
      dedication: mine.ok
        ? relationOf(parseDedications(mine.data), "sponsorship", sponsorship.id)
        : null,
    };
  });
