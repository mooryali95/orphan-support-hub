/**
 * قفل الدفع وقفل البريد: رفعهما طلبٌ من مشرفٍ واعتمادٌ من مشرفٍ آخر، وإعادتهما فورية
 * من مشرفٍ واحد (`admin_hold_*`، الهجرة 20261222160000). هنا الأنواع والقرار الصافي
 * لما يُعرض من أزرار؛ القاعدة تفرض القاعدة نفسها ولا تثق بالواجهة.
 */

export type HoldKind = "payments" | "email";

export type HoldRequest = {
  id: string;
  hold: HoldKind;
  reason: string;
  requested_by: string;
  requested_at: string;
};

export type HoldOverview = {
  payments_on_hold: boolean;
  email_on_hold: boolean;
  me: string | null;
  pending: HoldRequest[];
  recent: {
    hold: HoldKind;
    action: "request_lift" | "approve_lift" | "reapply" | "withdraw";
    actor: string;
    reason: string;
    on_hold_after: boolean;
    at: string;
  }[];
};

export type HoldAction = "request" | "approve" | "wait_other" | "reapply";

/** ما يملكه هذا المشرف لهذا القفل الآن. */
export function holdActions(o: HoldOverview, hold: HoldKind): HoldAction[] {
  const onHold = hold === "payments" ? o.payments_on_hold : o.email_on_hold;
  if (!onHold) return ["reapply"];
  const req = o.pending.find((r) => r.hold === hold);
  if (!req) return ["request", "reapply"];
  return [req.requested_by === o.me ? "wait_other" : "approve", "reapply"];
}

/** السبب مطلوب: خمسة أحرف على الأقلّ بعد التشذيب، كما تفحصه القاعدة. */
export const holdReasonOk = (s: string) => {
  const n = s.trim().length;
  return n >= 5 && n <= 500;
};
