import { moneyMonth, riyadhToday } from "@/lib/format";
import type { SponsorshipLedger } from "@/lib/ledger.functions";

/**
 * لحظات الاحتفاء الموحّدة: ثلاث لحظاتٍ فقط تستحقّ الإقرار، ومن الحقائق المقيّدة وحدها.
 *  - `first_sponsorship`: أوّل دفعةٍ مدفوعة لكفالة.
 *  - `monthly_letter`: وصلت رسالة الشهر الميداني بتسليمٍ موثّق.
 *  - `anniversary`: تمّت سنةٌ كاملة أو أكثر على بدء الكفالة، في شهر بدئها.
 * لا سلاسل أيام ولا لوحات متصدّرين؛ والعيّنة لا تحمل الختم أبداً.
 */
export type MomentKind = "first_sponsorship" | "monthly_letter" | "anniversary";

export type CelebrationMoment = {
  kind: MomentKind;
  sponsorshipId: string;
  /** اسم البطاقة العامّة فقط، لا بياناتٍ خاصة */
  child: string;
  /** YYYY-MM */
  month: string;
  /** للذكرى: عدد السنين */
  years?: number;
};

function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return (by! - ay!) * 12 + (bm! - am!);
}

/** اللحظات القائمة لهذا الشهر، أثقلها أوّلاً (الذكرى ثم البداية ثم الرسالة). */
export function momentsFor(
  ledgers: readonly SponsorshipLedger[],
  now: Date = new Date(),
): CelebrationMoment[] {
  const current = riyadhToday(now).slice(0, 7);
  const out: CelebrationMoment[] = [];
  for (const l of ledgers) {
    const s = l.sponsorship;
    if (s.status === "cancelled" || s.status === "pending_payment") continue;
    const child = l.orphan.display_name;
    const paid = l.months.filter((m) => !m.upcoming && m.payment_status === "paid");
    if (s.started_at) {
      const span = monthsBetween(moneyMonth(s.started_at), current);
      if (span >= 12 && span % 12 === 0 && paid.length >= 12) {
        out.push({
          kind: "anniversary",
          sponsorshipId: s.id,
          child,
          month: current,
          years: span / 12,
        });
      }
    }
    if (paid.length === 1 && paid[0]!.month.slice(0, 7) === current) {
      out.push({ kind: "first_sponsorship", sponsorshipId: s.id, child, month: current });
    }
    const letter = l.months.find(
      (m) => m.month.slice(0, 7) === current && m.delivery_status === "delivered" && m.delivered_at,
    );
    if (letter) out.push({ kind: "monthly_letter", sponsorshipId: s.id, child, month: current });
  }
  const weight: Record<MomentKind, number> = {
    anniversary: 0,
    first_sponsorship: 1,
    monthly_letter: 2,
  };
  return out.sort((a, b) => weight[a.kind] - weight[b.kind]);
}

export type MomentPresentation = {
  /** الختم على سجلٍّ حقيقيّ فقط */
  seal: boolean;
  /** شارة «محاكاة» على كلّ عيّنة */
  sampleChip: boolean;
  /** الحركة لمن لم يطلب تقليلها؛ والنصّ يحمل المعنى في الحالتين */
  animate: boolean;
  /** الموجة الأوسع للحظة النادرة وحدها */
  grand: boolean;
};

export function presentMoment(
  kind: MomentKind,
  opts: { sample: boolean; reducedMotion: boolean },
): MomentPresentation {
  return {
    seal: !opts.sample,
    sampleChip: opts.sample,
    animate: !opts.reducedMotion,
    grand: kind !== "monthly_letter" && !opts.reducedMotion,
  };
}

export type MonthlyLetter = {
  month: string;
  child: string;
  code: string;
  amount: number;
  currency: string;
  delivered: boolean;
  deliveredAt: string | null;
  receipt: string | null;
};

/** رسالة شهرٍ واحد لكفالة، أو null إن لم يقع في الشهر شيء يُكتب. */
export function letterFor(ledger: SponsorshipLedger, month: string): MonthlyLetter | null {
  const m = ledger.months.find((x) => x.month.slice(0, 7) === month.slice(0, 7));
  if (!m || m.upcoming || m.payment_status !== "paid") return null;
  return {
    month: month.slice(0, 7),
    child: ledger.orphan.display_name,
    code: ledger.orphan.code,
    amount: m.paid,
    currency: ledger.sponsorship.currency,
    delivered: m.delivery_status === "delivered" && Boolean(m.delivered_at),
    deliveredAt: m.delivered_at,
    receipt: m.receipt ?? null,
  };
}

/** الختم على الرسالة: حقيقية، وفيها تسليمٌ موثّق. لا على عيّنة ولا على رسالةٍ فارغة. */
export function letterSealed(letter: MonthlyLetter | null, sample: boolean): boolean {
  return !sample && letter !== null && letter.delivered;
}
