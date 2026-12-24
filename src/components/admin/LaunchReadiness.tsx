import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CircleDashed, CircleHelp } from "lucide-react";

import { PanelState } from "@/components/admin/PanelState";
import { ATTEST_ITEMS, launchReady, type LaunchCheckId } from "@/lib/launch-readiness";
import { getLaunchReadiness } from "@/lib/launch-readiness.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/LaunchReadiness", {
  ar: {
    title: "ما بقي قبل الإطلاق",
    lead: "يُحسب على الخادم من حال المنصّة الآن. الأسرار تُذكر بأسمائها وحدها، وكلّ صفٍّ يشير إلى خطوته في دليل الإطلاق.",
    allOk: "لا شيء ناقص في هذه القائمة. تبقى خطوات الدليل التي لا تُفحص آلياً.",
    open: "ناقص",
    ok: "مكتمل",
    unknown: "تعذّر الفحص",
    step: (n: number) => `الخطوة ${n} في الدليل`,
    denied: "هذه الصفحة للإدارة وحدها.",
    provider_keys: "مفاتيح مزوّدي الدفع",
    base_url: "عنوان المنصّة العامّ",
    payments_env: "وضع التحصيل حقيقي",
    focus_routes: "طريق دفعٍ منشور لكلّ دولةٍ أساسية",
    focus_recurring: "طريق دفعٍ شهري لكلّ دولةٍ أساسية",
    sponsorship_amount: "مبلغ الكفالة منشور لكلّ دولةٍ أساسية",
    fx_rates: "أسعار صرفٍ حديثة لعملات الطرق",
    payment_hold: "قفل الدفع مرفوع",
    email_hold: "قفل البريد مرفوع",
    lift_requested: "طلب رفعٍ ينتظر اعتماد مشرفٍ آخر",
    email_spf: "سجلّ SPF لنطاق البريد (تأكيدٌ يدوي)",
    email_dkim: "توقيع DKIM لنطاق البريد (تأكيدٌ يدوي)",
    email_dmarc: "سياسة DMARC لنطاق البريد (تأكيدٌ يدوي)",
    email_webhook: "سرّ توقيع أحداث الارتداد والشكوى",
    comms_inbound_secret: "سرّ توقيع البريد الوارد",
    comms_reply_address: "عنوان الرد على الرسائل",
    comms_captcha_secret: "سرّ captcha لنموذج التواصل",
    comms_captcha_site_key: "مفتاح موقع captcha لنموذج التواصل",
    safeguarding_officer: "مسؤولا حمايةٍ مفعّلان، يغطّي أحدهما غياب الآخر",
    migrations_applied: "هجرات البناء مطبّقة على القاعدة",
    otp_template: "قالب رمز الدخول (إقرار)",
    smtp: "بريد SMTP للإنتاج (إقرار)",
    child_protection: "مسؤول الحماية وبديله مسمّيان (إقرار)",
    retention_policy: "مدد الاستبقاء معتمدة (إقرار)",
    legal_approval: "الموافقة القانونية والمالية (إقرار)",
    wamy_vector_logo: "شعار الندوة المتّجه أو قرار إبقاء الحالي (إقرار)",
    official_sources: "المصادر الرسمية لسريلانكا وباكستان (إقرار)",
    cron_secret: "سرّ المجدول",
    heartbeats: "روابط نبض المراقب",
    error_reporter: "مبلّغ الأخطاء",
    job_ops: "آخر فحص صحّةٍ ناجح حديث",
    job_dispatch: "آخر تصريف بريدٍ ناجح حديث",
    job_reconcile: "آخر مطابقةٍ ناجحة حديثة",
    job_retention: "آخر تشغيل استبقاءٍ ناجح حديث",
    scheduler: "المجدول مضبوط بمواعيده (إقرار)",
    backup_pitr: "النسخ الاحتياطي وPITR وتمرين استعادةٍ حديث (إقرار)",
    photo_consent: "موافقة أولياء الأمور على الصور (إقرار)",
    staff_mfa: "فريق الدولة كلّه بعاملٍ ثانٍ قبل نهاية المهلة",
    privacy_contact: "عنوان طلبات الخصوصية والعنوان البريدي للمتحكّم",
    transfer_people: "من يجهّز تحويل الجهة الميدانية ومن يعتمده ومن يؤكّد وصوله، ثلاثة مختلفون",
    transfer_fee_policy: "سياسة رسوم التحويل إلى الجهة الميدانية",
    no_transfer_setting: "لم يُفعَّل إعداد التحويل لأيّ دولة بعد",
    transfer_steps: { preparer: "المجهِّز", approver: "المعتمِد", confirmer: "المؤكِّد" },
  },
  en: {
    title: "What remains before launch",
    lead: "Computed on the server from the platform's current state. Secrets are named only, and each row points to its step in the launch runbook.",
    allOk:
      "Nothing in this list is missing. The runbook steps that cannot be checked automatically remain.",
    open: "Missing",
    ok: "Done",
    unknown: "Could not check",
    step: (n: number) => `Runbook step ${n}`,
    denied: "This page is for administrators only.",
    provider_keys: "Payment provider keys",
    base_url: "Public platform address",
    payments_env: "Payments in live mode",
    focus_routes: "A published payment route for each core country",
    focus_recurring: "A monthly payment route for each core country",
    sponsorship_amount: "Sponsorship amount published for each core country",
    fx_rates: "Fresh exchange rates for route currencies",
    payment_hold: "Payment hold lifted",
    email_hold: "Email hold lifted",
    lift_requested: "A lift request awaits another admin's approval",
    email_spf: "SPF record for the mail domain (manual confirmation)",
    email_dkim: "DKIM signing for the mail domain (manual confirmation)",
    email_dmarc: "DMARC policy for the mail domain (manual confirmation)",
    email_webhook: "Signing secret for bounce and complaint events",
    comms_inbound_secret: "Signing secret for inbound mail",
    comms_reply_address: "Reply address for messages",
    comms_captcha_secret: "Captcha secret for the contact form",
    comms_captcha_site_key: "Captcha site key for the contact form",
    safeguarding_officer: "Two active safeguarding officers, so one covers for the other",
    migrations_applied: "The build's migrations are applied to the database",
    otp_template: "Sign in code template (attested)",
    smtp: "Production SMTP (attested)",
    child_protection: "Safeguarding officer and deputy named (attested)",
    retention_policy: "Retention periods approved (attested)",
    legal_approval: "Legal and finance approval (attested)",
    wamy_vector_logo: "WAMY vector logo, or a decision to keep the current one (attested)",
    official_sources: "Official sources for Sri Lanka and Pakistan (attested)",
    cron_secret: "Scheduler secret",
    heartbeats: "Monitor heartbeat links",
    error_reporter: "Error reporter",
    job_ops: "Recent successful health check",
    job_dispatch: "Recent successful mail dispatch",
    job_reconcile: "Recent successful reconcile",
    job_retention: "Recent successful retention run",
    scheduler: "Scheduler configured with its times (attested)",
    backup_pitr: "Backups, PITR and a recent restore drill (attested)",
    photo_consent: "Guardian consent for photos (attested)",
    staff_mfa: "Every country team member has a second factor before the grace end",
    privacy_contact: "Privacy request contact and the controller's postal address",
    transfer_people:
      "Who prepares the transfer to the care organisation, who approves it and who confirms it arrived, three different people",
    transfer_fee_policy: "Fee policy for transfers to the care organisation",
    no_transfer_setting: "No country has an active transfer setting yet",
    transfer_steps: { preparer: "preparer", approver: "approver", confirmer: "confirmer" },
  },
});

/** «LK: approver» ← «LK: المعتمِد»؛ ما لا يُعرف يبقى كما جاء. */
function stepName(item: string, names: Record<string, string>): string {
  const [country, step = ""] = item.split(": ");
  return names[step] ? `${country}: ${names[step]}` : item;
}

/** صفوف الإقرار المكتملة تُظهر من أقرّ ومتى. */
const ATTESTED: ReadonlySet<string> = new Set(ATTEST_ITEMS);

/** جاهزية الإطلاق: قائمةٌ يحسبها الخادم بعد فحص `is_admin`، وكلّ صفٍّ بخطوته في الدليل. */
export default function LaunchReadiness() {
  const t = useCopy(COPY);
  const fn = useServerFn(getLaunchReadiness);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["launch-readiness"],
    queryFn: () => fn(),
  });
  const rows = data && data.ok ? data.rows : null;

  return (
    <section
      aria-labelledby="launch-readiness"
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-launch-readiness
    >
      <h2 id="launch-readiness" className="font-display text-xl font-bold">
        {t.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <PanelState
        pending={isPending}
        failed={isError}
        onRetry={() => void refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {data && !data.ok && <p className="mt-4 text-sm">{t.denied}</p>}
      {rows && (
        <>
          {launchReady(rows) && <p className="mt-4 text-sm font-bold text-primary">{t.allOk}</p>}
          <ul className="mt-5 space-y-3">
            {rows.map((r) => {
              const Icon =
                r.status === "ok"
                  ? CheckCircle2
                  : r.status === "unknown"
                    ? CircleHelp
                    : CircleDashed;
              const label = r.status === "ok" ? t.ok : r.status === "unknown" ? t.unknown : t.open;
              return (
                <li key={r.id} className="flex gap-3" data-check={r.id} data-status={r.status}>
                  <Icon
                    className={`mt-0.5 size-5 shrink-0 ${r.status === "ok" ? "text-primary" : "text-muted-foreground"}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block font-bold">
                      {t[r.id as LaunchCheckId]}
                      <span className="ms-2 text-xs font-normal text-muted-foreground">
                        {label}، {t.step(r.step)}
                      </span>
                    </span>
                    {(r.status === "missing" || (ATTESTED.has(r.id) && r.status === "ok")) &&
                      r.items.length > 0 && (
                        <span className="block text-sm leading-6 break-words text-muted-foreground">
                          {r.items[0] === "lift_requested" ||
                          r.items[0] === "no_transfer_setting" ? (
                            t[r.items[0]]
                          ) : r.id === "transfer_people" ? (
                            // «LK: approver» من الخادم رمزٌ، ويُقرأ هنا باسم الخطوة.
                            r.items.map((item) => stepName(item, t.transfer_steps)).join("، ")
                          ) : (
                            <bdi dir="ltr">{r.items.join(", ")}</bdi>
                          )}
                        </span>
                      )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
