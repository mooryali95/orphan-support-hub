import type { PaymentProvider } from "@/lib/payments/types";

/**
 * صفحة البطاقة لدى مزوّد الدفع: رابطٌ جديد لكلّ ضغطة، لصاحب الكفالة وحده.
 *
 * المنطق مفصولٌ عن دالّة الخادم ليُختبر، وليسلكه `scripts/e2e-fake-pay.ts` على قاعدةٍ حقيقية.
 * رقم العميل والرابط لا يُسجَّلان ولا يُكتبان في الأثر، والرابط يعود مرّةً واحدة لصاحبه.
 */

export type CardPageRefusal = "rate_limited" | "not_found" | "try_later" | "no_card_page";
export type CardPageResult = { ok: true; url: string } | { ok: false; reason: CardPageRefusal };

type Rpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export type CardPageDeps = {
  rpc: Rpc;
  /** حدّ الضغطات؛ تعذّر العدّ رفض */
  allowed: () => Promise<boolean>;
  /** المزوّد كما سُجّل، أو null إن كان موقوفاً أو بلا أسرار */
  provider: (id: string) => Promise<PaymentProvider | null>;
  /** يُسجَّل اسم الخطوة وحده: نصّ المزوّد قد يحمل رقم العميل */
  onError: (step: string) => void;
};

type PortalRef = { provider: string; customer_id: string | null; subscription_id: string };

export async function openCardPage(
  deps: CardPageDeps,
  who: { userId: string; sponsorshipId: string },
): Promise<CardPageResult> {
  const no = (reason: CardPageRefusal): CardPageResult => ({ ok: false, reason });
  if (!(await deps.allowed())) return no("rate_limited");

  const found = await deps.rpc("billing_portal_ref", {
    _sponsorship: who.sponsorshipId,
    _user: who.userId,
  });
  if (found.error) {
    deps.onError("billing_portal_ref");
    return no("try_later");
  }
  const ref = found.data as PortalRef | null;
  // كفالةُ غيره كالتي لا وجود لها.
  if (!ref) return no("not_found");

  // دفعُ شهرٍ متعثّر تحصيلٌ أيضاً: تعليق التحصيل والإيقاف الطارئ يسبقانه، وما تعذّرت قراءته معلّق.
  const hold = await deps.rpc("payment_hold_state");
  const held = (hold.data as { payments_on_hold?: boolean } | null)?.payments_on_hold ?? true;
  const provider = await deps.provider(ref.provider);
  if (hold.error || held || !provider) return no("try_later");
  if (!provider.billingPortalLink) return no("no_card_page");

  try {
    let customerId = ref.customer_id;
    if (!customerId && provider.subscriptionSnapshot) {
      const now = await provider.subscriptionSnapshot(ref.subscription_id);
      customerId = now.customerId;
      const saved = await deps.rpc("billing_state_apply", {
        _sponsorship: who.sponsorshipId,
        _provider: ref.provider,
        _customer: customerId,
        _status: now.status,
        _next_charge: now.nextChargeAt,
        _at: new Date().toISOString(),
        _subscription_id: ref.subscription_id,
      });
      // العميل معروفٌ الآن وإن تعذّر حفظه: الضغطة التالية تسأل عنه من جديد.
      if (saved.error) deps.onError("billing_state_apply");
    }
    if (!customerId) return no("no_card_page");

    const { url } = await provider.billingPortalLink({
      customerId,
      subscriptionId: ref.subscription_id,
    });
    // لا رابط بلا أثر: ما تعذّرت كتابته لا يُسلَّم.
    const noted = await deps.rpc("billing_portal_opened", {
      _sponsorship: who.sponsorshipId,
      _user: who.userId,
    });
    if (noted.error) {
      deps.onError("billing_portal_opened");
      return no("try_later");
    }
    return { ok: true, url };
  } catch {
    deps.onError("provider");
    return no("try_later");
  }
}
