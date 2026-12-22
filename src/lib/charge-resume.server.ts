import type { CardPageDeps } from "@/lib/card-page.server";

/**
 * «تابع الكفالة»: صاحب الكفالة وحده يعيد خصماً أوقفناه، بعد أن رُفع ما احتجز ماله.
 *
 * القاعدة تحكم أوّلاً (`charge_resume_begin`: قفل الكفالة، موقوفة، لم يُطلب إنهاؤها، ولا مال
 * محتجز) وتحفظ موافقته قبل طلب المزوّد: خصمٌ يصل بعد ضغطته صحيحٌ ولو ضاع جواب المزوّد.
 */

export type ChargeResumeRefusal =
  | "rate_limited"
  | "try_later"
  /** طُلب من المزوّد ولم يُعرف جوابه بعد: من هذه الضغطة أو من ضغطةٍ قبل دقيقة */
  | "busy"
  /** تغيّرت حالها منذ رُسمت الصفحة، أو ليست له */
  | "not_released"
  /** لا يعيده المزوّد من عندنا: وصل بندٌ إلى الإدارة */
  | "contact";
export type ChargeResumeResult = { ok: true } | { ok: false; reason: ChargeResumeRefusal };

type Begun = {
  ok: boolean;
  code?: string;
  stop?: string;
  provider?: string;
  subscription_id?: string;
};

export async function resumeCharge(
  deps: CardPageDeps,
  who: { userId: string; sponsorshipId: string },
): Promise<ChargeResumeResult> {
  const no = (reason: ChargeResumeRefusal): ChargeResumeResult => ({ ok: false, reason });
  if (!(await deps.allowed())) return no("rate_limited");

  // الاستئناف تحصيل: تعليق التحصيل يسبقه، وما تعذّرت قراءته معلّق.
  const hold = await deps.rpc("payment_hold_state");
  const held = (hold.data as { payments_on_hold?: boolean } | null)?.payments_on_hold ?? true;
  if (hold.error || held) return no("try_later");

  const begun = await deps.rpc("charge_resume_begin", {
    _sponsorship: who.sponsorshipId,
    _user: who.userId,
  });
  if (begun.error) {
    deps.onError("charge_resume_begin");
    return no("try_later");
  }
  const stop = begun.data as Begun | null;
  if (!stop?.ok) return no(stop?.code === "busy" ? "busy" : "not_released");

  const provider = await deps.provider(stop.provider ?? "");
  // إيقافٌ طارئ أو سرٌّ ناقص: لا يُطلب شيء، وتبقى الكفالة كما هي حتى يضغط من جديد.
  if (!provider) return no("try_later");
  let result: "ok" | "error" | "unsupported" = "unsupported";
  let message: string | null = null;
  if (provider.resumeSubscription) {
    try {
      await provider.resumeSubscription(stop.subscription_id ?? "");
      result = "ok";
    } catch (error) {
      result = "error";
      message = error instanceof Error ? error.message : String(error);
      deps.onError("provider");
    }
  }
  const marked = await deps.rpc("mark_charge_pause_result", {
    _stop: stop.stop,
    _action: "resume",
    _result: result,
    _error: message,
  });
  if (marked.error) deps.onError("mark_charge_pause_result");
  if (result === "unsupported") return no("contact");
  if (result === "error" || marked.error) return no("busy");
  // «stopping»: احتُجز المال من جديد بين الضغطة وجواب المزوّد.
  return marked.data === "restarted" ? { ok: true } : no("not_released");
}
