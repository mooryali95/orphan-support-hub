import { Link } from "@tanstack/react-router";
import { ChevronDown, CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { refusalText, TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import type { Refused } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** ما تشترك فيه شاشات التحويل: المبلغ، والرفض بجملتيه، والحقل، والسبب. */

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

/** ما حدث، ثم ما يُفعل. يُقرأ فور ظهوره. */
export function RefusalNote({ refused, id }: { refused: Refused | null; id?: string }) {
  const t = useCopy(TRANSFER_CODES_COPY);
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  if (!refused) return null;
  const text = refusalText(t, refused.code, refused.more, (a, cur) =>
    formatMoneyExact(a, cur, locale),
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
            <Link to="/account">{c.account}</Link>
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
      className="group/fold rounded-2xl border border-border bg-background"
      data-transfer-fold={hook}
    >
      <summary
        ref={summaryRef}
        className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-body font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden"
      >
        <span className="min-w-0">{title}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--dur-2) group-open/fold:rotate-180"
        />
      </summary>
      {open && <div className="border-t border-border p-4">{children()}</div>}
    </details>
  );
}

/**
 * خطوةٌ يلزمها سببٌ مكتوب: زرٌّ يفتح مكانه حقلاً واحداً. التركيز يدخل الحقل عند الفتح، ويعود
 * إلى الزرّ عند التراجع.
 */
export function ReasonStep({
  button,
  lead,
  yes,
  label,
  hint,
  danger = false,
  busy,
  refused,
  onSend,
  children,
  hook,
}: {
  button: string;
  lead?: string | undefined;
  yes: string;
  label?: string;
  hint?: string;
  danger?: boolean;
  busy: boolean;
  refused: Refused | null;
  /** يعيد true حين تمّت الخطوة. */
  onSend: (reason: string) => Promise<boolean>;
  children?: ReactNode;
  hook?: string;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) field.current?.focus();
    else if (was.current) trigger.current?.focus();
    was.current = open;
  }, [open]);
  if (!open)
    return (
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="h-auto min-h-11 whitespace-normal"
        data-reason-step={hook}
        onClick={() => setOpen(true)}
      >
        {button}
      </Button>
    );
  return (
    <form
      className="w-full space-y-3 rounded-2xl border border-border bg-muted/40 p-4"
      data-reason-form={hook}
      onSubmit={(e) => {
        e.preventDefault();
        void onSend(reason).then((ok) => ok && setOpen(false));
      }}
    >
      <p className="text-small font-bold">{button}</p>
      {lead && <p className="text-small leading-7 text-muted-foreground">{lead}</p>}
      {children}
      <Field label={label ?? c.reason} hint={hint ?? c.reasonHint}>
        {(p) => (
          <Input
            {...p}
            ref={field}
            className="mt-1"
            value={reason}
            maxLength={500}
            autoComplete="off"
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </Field>
      <RefusalNote refused={refused} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} variant={danger ? "destructive" : "default"}>
          {busy ? c.wait : yes}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {c.cancelForm}
        </Button>
      </div>
    </form>
  );
}
