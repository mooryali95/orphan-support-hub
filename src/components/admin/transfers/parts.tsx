import { Link } from "@tanstack/react-router";
import { ChevronDown, CircleAlert, CircleCheck } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";

import { refusalText, TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import type { Refused } from "@/components/admin/transfers/use-transfer";
import { Name } from "@/components/kit/Name";
import { Button } from "@/components/ui/button";
import { formatDate, formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** ما تشترك فيه شاشات التحويل: المبلغ، والرفض بجملتيه، والحقل، والطيّة. بلا نصوص الإدارة، فتستعملها صفحة الجهة. */

export function Cash({
  amount,
  currency,
  className,
}: {
  amount: number | string;
  currency: string;
  className?: string;
}) {
  const locale = useLocale();
  return (
    <span className={cn("tabular-nums whitespace-nowrap", className)}>
      {formatMoneyExact(amount, currency, locale)}
    </span>
  );
}

/** بريدٌ مقنّع ينكسر عند @ لا في وسط الكلمة. */
export function Mail({ value }: { value: string }) {
  const at = value.indexOf("@");
  return (
    <bdi dir="ltr" className="break-words">
      {at > 0 ? (
        <>
          {value.slice(0, at)}
          <wbr />
          {value.slice(at)}
        </>
      ) : (
        value
      )}
    </bdi>
  );
}

/** «الاسم · البريد المقنّع» كما توقّعه القاعدة على كلّ خطوة: الاسم أوّلاً، والبريد معه لأن الاسم يكتبه صاحبه. */
export function Signature({ value }: { value: string }) {
  const at = value.lastIndexOf(" · ");
  return at > 0 ? (
    <Who name={value.slice(0, at)} mail={value.slice(at + 3)} />
  ) : (
    <Mail value={value} />
  );
}

/** من يُسمّى أو يُعتمد: اسمه أوّلاً، وبريده المقنّع معه لأنّ الاسم يكتبه صاحبه. */
export function Who({ name, mail }: { name: string | undefined; mail: string }) {
  if (!name) return <Mail value={mail} />;
  return (
    <>
      <b className="font-semibold">
        <Name>{name}</Name>
      </b>{" "}
      <span className="text-muted-foreground">
        <Mail value={mail} />
      </span>
    </>
  );
}

/** ما حدث، ثم ما يُفعل. يُقرأ فور ظهوره. */
export function RefusalNote({ refused, id }: { refused: Refused | null; id?: string }) {
  const t = useCopy(TRANSFER_CODES_COPY);
  const locale = useLocale();
  if (!refused) return null;
  const text = refusalText(
    t,
    refused.code,
    refused.more,
    (a, cur) => formatMoneyExact(a, cur, locale),
    (d) => formatDate(d, locale),
  );
  return (
    <div
      id={id}
      role="alert"
      data-refusal={refused.code}
      className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="min-w-0 text-small leading-7">
        <p className="font-bold">{text.what}</p>
        <p>{text.next}</p>
        {refused.code === "mfa_required" && (
          <Button asChild variant="outline" className="mt-2">
            <Link to="/account">{t.account}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/** ما تمّ، يُعلن بهدوء ويبقى مقروءاً. */
export function DoneNote({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="empty:hidden">
      {children && (
        <p className="flex items-start gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-small leading-7">
          <CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
          <span className="min-w-0">{children}</span>
        </p>
      )}
    </div>
  );
}

/** `DoneNote` يأخذ التركيز (`useSaid`). */
export const Said = ({ box, children }: { box: Ref<HTMLDivElement>; children: ReactNode }) => (
  <div ref={box} tabIndex={-1} className="focus-visible:outline-none">
    <DoneNote>{children}</DoneNote>
  </div>
);

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: (p: { id: string; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0 text-small", className)}>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children({ id, ...(hint ? { "aria-describedby": `${id}-h` } : {}) })}
      {hint && (
        <p id={`${id}-h`} className="mt-1 text-caption leading-6 text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

/** لوحةٌ مطويّة لا تُرسم حتى تُفتح. الفتح من زرٍّ آخر ينقل التركيز إليها. */
export function Fold({
  title,
  open,
  onOpen,
  summaryRef,
  children,
  hook,
}: {
  title: ReactNode;
  open: boolean;
  onOpen: (v: boolean) => void;
  summaryRef?: RefObject<HTMLElement | null>;
  children: () => ReactNode;
  hook?: string;
}) {
  return (
    <details
      open={open}
      onToggle={(e) => onOpen(e.currentTarget.open)}
      className="rounded-2xl border border-border bg-background"
      data-transfer-fold={hook}
    >
      <summary
        ref={summaryRef}
        className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-body font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden"
      >
        <span className="min-w-0">{title}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-5 shrink-0 text-muted-foreground transition-transform duration-(--dur-2)",
            open && "rotate-180",
          )}
        />
      </summary>
      {open && <div className="border-t border-border p-4">{children()}</div>}
    </details>
  );
}
