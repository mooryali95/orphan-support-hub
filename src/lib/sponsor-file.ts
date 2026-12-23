import { riyadhToday } from "@/lib/format";

/**
 * ملفّ الكفالة الموحّد يبدأ بالطفل: آخر لحظةٍ معتمدة، ثم الدفعة القادمة، ثم السجلّ السنوي.
 * دالّةٌ صافية يختبرها `sponsor-file.test.ts`؛ لا تقرأ إلّا ما وصل الكافلَ مأذوناً.
 */
export type FileMoment = { id: string; period: string; published_at: string | null };

export type SponsorFileLead = {
  /** آخر تقريرٍ معتمد منشور، أو لا شيء: لا تُعرض لحظةٌ لم تُعتمد. */
  moment: FileMoment | null;
  /** موعد الدفعة القادمة لكفالةٍ شهرية جارية فقط. */
  next: string | null;
  /** سنة السجلّ: السنة الجارية. */
  statementYear: number;
};

export function sponsorFileLead(input: {
  reports: ReadonlyArray<FileMoment & { status?: string }>;
  type: string;
  status: string;
  nextChargeAt: string | null;
  cancelEffectiveAt?: string | null;
  now?: Date;
}): SponsorFileLead {
  const now = input.now ?? new Date();
  const moment =
    input.reports
      .filter((r) => (r.status ?? "approved") === "approved" && r.published_at)
      .sort((a, b) => (b.published_at! < a.published_at! ? -1 : 1))[0] ?? null;
  const running = input.type === "monthly" && input.status === "active" && !input.cancelEffectiveAt;
  return {
    moment: moment
      ? { id: moment.id, period: moment.period, published_at: moment.published_at }
      : null,
    next: running ? input.nextChargeAt : null,
    statementYear: Number(riyadhToday(now).slice(0, 4)),
  };
}
