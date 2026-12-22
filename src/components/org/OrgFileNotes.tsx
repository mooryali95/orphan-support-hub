import { CompletenessLine } from "@/components/orphan/TrustSignals";
import { isolate } from "@/lib/format";
import type { OrgReviewNote } from "@/integrations/supabase/types.extra";
import { REVIEW_LABELS_COPY } from "@/lib/copy/review-labels";
import { defineCopy, useCopy } from "@/lib/locale";

export const FILE_NOTES_COPY = defineCopy("components/org-file-notes", {
  ar: {
    rejectReason: "سبب الرفض:",
    noReason: "غير محدّد",
    notes: {
      report_returned: (period: string) =>
        `أُعيد تقرير ${period} للتصحيح. أرسله من جديد بعد تصحيح ما يلي:`,
      edit_approved: () => "ملاحظة الإدارة على آخر تعديل نشرته:",
      edit_rejected: () => "ملاحظة الإدارة على آخر تعديل لم تنشره:",
    },
  },
  en: {
    rejectReason: "Reason for rejection:",
    noReason: "Not specified",
    notes: {
      report_returned: (period: string) =>
        `The report for ${period} was returned. Send it again after correcting this:`,
      edit_approved: () => "The admin team's note on the last edit it published:",
      edit_rejected: () => "The admin team's note on the last edit it did not publish:",
    },
  },
});

/**
 * ما كتبته الإدارة للجهة عن هذا الملفّ. الإشعار لا ينقل نصّ المراجع أبداً، بل يقول إنّه هنا؛
 * فهذا موضعه الوحيد الذي تقرؤه الجهة (`org_orphans.review_notes`).
 */
export function ReviewNotes({ notes }: { notes: OrgReviewNote[] | undefined }) {
  const c = useCopy(FILE_NOTES_COPY);
  if (!notes?.length) return null;
  return (
    <ul className="mt-3 space-y-2" data-review-notes>
      {notes.map((n) => (
        <li
          key={`${n.kind}:${n.at}:${n.period ?? ""}`}
          className="rounded-xl border border-bridge/50 p-3 text-sm"
        >
          <p className="font-semibold">{c.notes[n.kind](isolate(n.period ?? ""))}</p>
          <p dir="auto" className="mt-1 whitespace-pre-line leading-6">
            {n.note}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** سبب إعادة الملف بلغة القارئ؛ مشترك بين /org و/try/org. */
export function RejectionLine({ code, reason }: { code: string | null; reason?: string | null }) {
  const c = useCopy(FILE_NOTES_COPY);
  const labels = useCopy(REVIEW_LABELS_COPY);
  return (
    <p className="text-bridge-ink mt-1 text-xs font-semibold">
      {c.rejectReason} {labels.rejection[code ?? ""] ?? c.noReason}
      {reason ? `: ${reason}` : ""}
    </p>
  );
}

/** تمام البروفايل بأسماء أقسام بلغة القارئ. */
export function OrgCompletenessLine({ filled, missing }: { filled: number; missing: string[] }) {
  const labels = useCopy(REVIEW_LABELS_COPY);
  return (
    <CompletenessLine className="mt-3" filled={filled} missing={missing} labels={labels.sections} />
  );
}
