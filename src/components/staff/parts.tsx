import { Link } from "@tanstack/react-router";
import { CircleAlert } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Refused } from "@/components/admin/transfers/use-transfer";
import { DUTY_CODES_COPY, dutyText } from "@/components/staff/duty-codes";
import { Button } from "@/components/ui/button";
import { PanelFailed, PanelSkeleton } from "@/components/ui/panel-state";
import { Textarea } from "@/components/ui/textarea";
import { defineCopy, useCopy } from "@/lib/locale";
import type { TransferResult } from "@/lib/transfers.functions";

export const DESK_CARD = "rounded-2xl border border-border bg-card p-5 shadow-soft";

const COPY = defineCopy("components/staff/parts", {
  ar: {
    cancel: "إلغاء",
    hint: "عشرة أحرفٍ على الأقل.",
    failed: "تعذّرت القراءة. ما هنا غائبٌ الآن، وليس فارغاً.",
    retry: "أعد المحاولة",
  },
  en: {
    cancel: "Cancel",
    hint: "At least ten characters.",
    failed: "This could not be read. It is missing for now, not empty.",
    retry: "Try again",
  },
});

/** الرفض بجملته، وطريقه إن كان التحقّق بخطوتين. */
export function DutyNote({ refused }: { refused: Refused | null }) {
  const c = useCopy(DUTY_CODES_COPY);
  if (!refused) return null;
  return (
    <div
      role="alert"
      data-refusal={refused.code}
      className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm leading-7"
    >
      <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-destructive" />
      <div className="min-w-0">
        <p>{dutyText(c, refused.code)}</p>
        {refused.code === "mfa_required" && (
          <Button asChild variant="outline" className="mt-2 min-h-11">
            <Link to="/account">{c.account}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * قراءةٌ واحدة بحالاتها: هيكلٌ، ثم رفضٌ بجملته، ثم تعذّرٌ يُعاد، ثم ما قُرئ. التعذّر لا يُقرأ «لا بلاغات» ولا «لا مدفوعات».
 */
export function DutyRead<T>({
  data,
  failed,
  onRetry,
  children,
}: {
  data: TransferResult<T> | undefined;
  failed: boolean;
  onRetry: () => void;
  children: (data: T) => ReactNode;
}) {
  const c = useCopy(COPY);
  if (data?.ok) return <>{children(data.data)}</>;
  if (data && !data.missing && data.error !== "failed")
    return <DutyNote refused={{ code: data.error, more: {} }} />;
  if (data || failed) return <PanelFailed title={c.failed} retry={c.retry} onRetry={onRetry} />;
  return <PanelSkeleton shape="rows" count={4} />;
}

/** ملاحظةٌ مكتوبة قبل خطوةٍ لا تُتَّخذ بضغطة: لا يُفتح زرّها قبل عشرة أحرف. */
export function NoteForm({
  label,
  hint,
  submit,
  busy,
  refused,
  onSend,
  onCancel,
  children,
}: {
  label: string;
  hint?: ReactNode;
  submit: string;
  busy: boolean;
  refused: Refused | null;
  onSend: (note: string) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const c = useCopy(COPY);
  const id = useId();
  const [note, setNote] = useState("");
  const ready = note.trim().length >= 10;
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) onSend(note.trim());
      }}
    >
      {children}
      <label className="block font-bold" htmlFor={id}>
        {label}
      </label>
      <Textarea
        id={id}
        autoFocus
        rows={2}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        aria-describedby={`${id}-hint`}
        className="-mt-2 text-base"
      />
      <p id={`${id}-hint`} className="leading-6 text-muted-foreground">
        {c.hint} {hint}
      </p>
      <DutyNote refused={refused} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={!ready || busy}>
          {submit}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
          {c.cancel}
        </Button>
      </div>
    </form>
  );
}
