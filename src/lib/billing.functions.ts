import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CardPageResult } from "@/lib/card-page.server";
import type { ChargeResumeResult } from "@/lib/charge-resume.server";
import { callRpc } from "@/lib/rpc-call";

/**
 * الخصم الشهري كما هو عندنا: `stopped` أوقفناه نحن ولن يُخصم شيء، و`released` زال ما أوقفه
 * وينتظر ضغطة صاحبه، و`on` ما عدا ذلك.
 */
export type ChargeState = "on" | "stopped" | "released";

/** حال عطاء صاحب الجلسة (`my_giving_state`): الشهر المتعثّر ما دام المزوّد يقول إنه لم يُدفع. */
export type GivingState = {
  sponsorships: {
    id: string;
    past_due_month: string | null;
    charge?: ChargeState;
    /** ربطها بحسابه بعد أن أُلغي اشتراكها: يتابعها باشتراكٍ جديد قبل هذا اليوم، وإلا انتهت. */
    continue_by?: string;
    /** ولا يحفظ الطفلَ له الآن إلا صفحةُ دفعٍ مفتوحة: لا يُعدَّل مبلغها. */
    last_day?: boolean;
  }[];
};

export const getMyGivingState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GivingState & { ok: boolean }> => {
    const res = await callRpc<GivingState | null>(context.supabase, "my_giving_state");
    return res.ok
      ? { ok: true, sponsorships: res.data?.sponsorships ?? [] }
      : { ok: false, sponsorships: [] };
  });

/**
 * «حدّث بطاقتك»: يفتح صفحة البطاقة لدى المزوّد. الرفض رمزٌ ثابت تكتبه الشاشة بلغة القارئ،
 * والرابط يُطلب من جديد مع كلّ ضغطة ولا يُحفظ.
 */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ sponsorshipId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<CardPageResult> => {
    const { openCardPage } = await import("@/lib/card-page.server");
    const { providerDeps } = await import("@/lib/provider-deps.server");
    return openCardPage(providerDeps(context.userId, "billing.portal_failed", data.sponsorshipId), {
      userId: context.userId,
      sponsorshipId: data.sponsorshipId,
    });
  });

/**
 * «تابع الكفالة»: يعيد خصماً أوقفناه، بضغطة صاحبه وحده. قد تُخصم البطاقة الآن، والشاشة تقولها
 * قبل الضغطة (`ChargeStopNotice`).
 */
export const resumeMyCharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ sponsorshipId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<ChargeResumeResult> => {
    const { resumeCharge } = await import("@/lib/charge-resume.server");
    const { providerDeps } = await import("@/lib/provider-deps.server");
    return resumeCharge(providerDeps(context.userId, "billing.resume_failed", data.sponsorshipId), {
      userId: context.userId,
      sponsorshipId: data.sponsorshipId,
    });
  });
