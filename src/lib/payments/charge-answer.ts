import type { PaymentProvider } from "./types";

/**
 * جواب المزوّد عن طلب إيقاف الخصم أو إعادته، كما تفهمه `mark_charge_pause_result`:
 * `ok` نُفّذ، و`error` رُفض أو لم يُعرف، و`unchanged` قال المزوّد إنه لم يُنفَّذ، و`unsupported`
 * لا يعرفه المزوّد.
 */
export type ChargeAnswer = {
  result: "ok" | "error" | "unchanged" | "unsupported";
  message: string | null;
};
type Wanted = "pause" | "resume";

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** اشتراكٌ يُخصم له: عاد الخصم ولو تعثّرت البطاقة. */
const RUNNING = new Set(["active", "trialing", "past_due", "unpaid"]);

/** أنُفّذ ما طلبناه؟ تُقرأ حال الاشتراك من المزوّد ولا يُطلب منه شيء. وما لا يُقرأ يبقى مجهولاً. */
export async function readCharge(
  provider: PaymentProvider,
  subscriptionId: string,
  wanted: Wanted,
): Promise<ChargeAnswer> {
  if (!provider.subscriptionSnapshot)
    return { result: "error", message: "المزوّد لا يخبر بحال الاشتراك" };
  try {
    const { status } = await provider.subscriptionSnapshot(subscriptionId);
    const done = wanted === "pause" ? status === "paused" : RUNNING.has(status);
    return done
      ? { result: "ok", message: null }
      : { result: "unchanged", message: `حال الاشتراك لدى المزوّد: ${status}` };
  } catch (error) {
    return { result: "error", message: textOf(error) };
  }
}

/**
 * يطلب، وإن تعثّر الجواب سأل عن حال الاشتراك: طلبٌ نُفّذ وضاع جوابه ليس رفضاً. وما قال المزوّد
 * إنه لم يُنفَّذ يبقى `error`، فقد يُنفَّذ بعد لحظة، ويُسأل عنه ثانيةً في دورٍ لاحق.
 */
export async function askCharge(
  provider: PaymentProvider,
  subscriptionId: string,
  wanted: Wanted,
): Promise<ChargeAnswer> {
  const ask = wanted === "pause" ? provider.pauseSubscription : provider.resumeSubscription;
  if (!ask) return { result: "unsupported", message: null };
  try {
    await ask.call(provider, subscriptionId);
    return { result: "ok", message: null };
  } catch (error) {
    const now = await readCharge(provider, subscriptionId, wanted);
    return now.result === "ok" ? now : { result: "error", message: textOf(error) };
  }
}
