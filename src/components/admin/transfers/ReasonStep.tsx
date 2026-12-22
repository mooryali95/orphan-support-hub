import { useEffect, useRef, useState, type ReactNode } from "react";

import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Field, RefusalNote } from "@/components/admin/transfers/parts";
import type { Refused } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

/**
 * خطوةٌ يلزمها سببٌ مكتوب: زرٌّ يفتح مكانه حقلاً واحداً. التركيز يدخل الحقل عند الفتح، ويعود
 * إلى الزرّ عند التراجع. وحين تتمّ الخطوة قد يزول الزرّ معها، فينقل التركيزَ من أرسلها.
 */
export function ReasonStep({
  button,
  lead,
  yes,
  label,
  hint,
  danger = false,
  quiet = false,
  main = false,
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
  /** خطوةٌ نادرة تتكرّر في كلّ صفّ: رابطٌ هادئ بمساحة لمس الزرّ. */
  quiet?: boolean;
  /** هي الخطوة التالية نفسها. */
  main?: boolean;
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
  const back = useRef(false);
  useEffect(() => {
    if (open) field.current?.focus();
    else if (back.current) trigger.current?.focus();
    back.current = false;
  }, [open]);
  if (!open)
    return (
      <Button
        ref={trigger}
        type="button"
        variant={quiet ? "link" : main ? "default" : "outline"}
        className={cn(
          "h-auto min-h-11 whitespace-normal",
          quiet && "min-w-11 justify-start px-0 text-muted-foreground underline",
        )}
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
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            back.current = true;
            setOpen(false);
          }}
        >
          {c.cancelForm}
        </Button>
      </div>
    </form>
  );
}
