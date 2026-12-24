import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";

import { TRANSFERS_COPY, type TransfersCopy } from "@/components/admin/transfers/copy";
import { Signature } from "@/components/admin/transfers/parts";
import { formatDate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { batchSteps, type BatchScreen, type StepView } from "@/lib/transfers";
import { cn } from "@/lib/utils";

/**
 * أين وصل التحويل، في سطر: سبع خطوات، ومن عمل كلّاً منها ومتى. على الجوال شريطٌ قصير وجملة،
 * والتفصيل بضغطة؛ ومن عرض 1024 السطر كلّه.
 */
function who(s: StepView, c: TransfersCopy) {
  if (s.state !== "done") return null;
  if (s.mine) return c.by.you;
  if (s.step === "received" || s.step === "handed") return c.by.org;
  return s.who ? <Signature value={s.who} /> : c.by.staff;
}

function Marker({ s, n }: { s: StepView; n: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full border text-caption font-bold tabular-nums",
        s.state === "done" && "border-primary bg-primary text-primary-foreground",
        s.state === "now" && "border-2 border-primary bg-background text-primary",
        s.state === "todo" && "border-border bg-background text-muted-foreground",
      )}
    >
      {s.state === "done" ? <Check className="size-4" /> : n}
    </span>
  );
}

function StepText({ s }: { s: StepView }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const by = who(s, c);
  return (
    <span className="min-w-0 text-caption leading-6">
      <span className={cn("block text-small", s.state === "now" && "font-bold")}>
        {c.step[s.step]}
      </span>
      <span className="sr-only">{c.stepState[s.state]}. </span>
      {s.of !== undefined && s.done !== undefined && (
        <span className="block text-muted-foreground">
          {[c.ofRows(s.done, s.of), s.back ? c.ofBack(s.back) : "", s.kept ? c.ofKept(s.kept) : ""]
            .filter(Boolean)
            .join(locale === "ar" ? "، " : ", ")}
        </span>
      )}
      {by && <span className="block break-words text-muted-foreground">{by}</span>}
      {s.at && <span className="block text-muted-foreground">{formatDate(s.at, locale)}</span>}
    </span>
  );
}

export function BatchSteps({ screen }: { screen: BatchScreen }) {
  const c = useCopy(TRANSFERS_COPY);
  const steps = batchSteps(screen);
  const at = steps.findIndex((s) => s.state === "now");
  const now = steps[at];
  const [open, setOpen] = useState(false);
  return (
    <section aria-label={c.stepsTitle} data-transfer-steps>
      <ol className="hidden grid-cols-7 gap-3 lg:grid">
        {steps.map((s, i) => (
          <li
            key={s.step}
            aria-current={s.state === "now" ? "step" : undefined}
            className="space-y-2"
          >
            <span className="flex items-center gap-2">
              <Marker s={s} n={i + 1} />
              {i < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn("h-0.5 flex-1", s.state === "done" ? "bg-primary" : "bg-border")}
                />
              )}
            </span>
            <StepText s={s} />
          </li>
        ))}
      </ol>

      <div className="lg:hidden">
        <div aria-hidden="true" className="flex gap-1">
          {steps.map((s) => (
            <span
              key={s.step}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                s.state === "done" && "bg-primary",
                s.state === "now" && "bg-primary/45",
                s.state === "todo" && "bg-border",
              )}
            />
          ))}
        </div>
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-small focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <span>
              {now ? (
                <>
                  <span className="text-muted-foreground">{c.stepOf(at + 1, steps.length)}</span>{" "}
                  <b>{c.step[now.step]}</b>
                </>
              ) : (
                c.stepsAll
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
              {now && c.stepsAll}
              <ChevronDown
                aria-hidden="true"
                className={cn("size-4 transition-transform", open && "rotate-180")}
              />
            </span>
          </summary>
          {open && (
            <ol className="space-y-2 pb-2">
              {steps.map((s, i) => (
                <li
                  key={s.step}
                  aria-current={s.state === "now" ? "step" : undefined}
                  className="flex items-start gap-3"
                >
                  <Marker s={s} n={i + 1} />
                  <StepText s={s} />
                </li>
              ))}
            </ol>
          )}
        </details>
      </div>
    </section>
  );
}
