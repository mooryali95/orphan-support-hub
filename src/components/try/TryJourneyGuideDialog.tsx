import { Link } from "@tanstack/react-router";
import { exitDemo } from "@/lib/demo-mode";
import {
  Box,
  Check,
  Clock3,
  DoorOpen,
  HandCoins,
  HeartHandshake,
  Map as MapIcon,
  MapPinned,
  Route as RouteIcon,
  Sparkles,
  Sprout,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useState } from "react";

import { COPY, dot, STAGE_TO, useStages } from "@/components/try/TryJourneyGuide";
import { useTryJourney } from "@/components/try/try-journey-context";
import { useTryHallSearch } from "@/components/try/useTryHallSearch";
import { useCopy, useLocale } from "@/lib/locale";
import { localTryChild, tryChildrenByWait } from "@/lib/try-demo";
import type { TryStage, TryStageState } from "@/lib/try-handoff";
import { cn } from "@/lib/utils";

// the guide's dialog lives apart from the header rail (TryJourneyGuide.tsx), so the shared trial
// header does not carry the dialog code on every trial page (page budget)
/**
 * «الرحلة كاملة»: دليلٌ قصير لوضع التجربة يُريه العميل من أوّل فتح الموقع إلى ظهور الأثر،
 * وكلّ خطوةٍ رابطٌ إلى موضعها، بحالها (تمّت، أنت هنا)، وآخرها باب الرحلة الحقيقية: التسجيل.
 * لا يحفظ شيئاً، ولا يمسّ الدليل أو الدفع الحقيقيين.
 */
export function TryJourneyGuide({ variant = "bar" }: { variant?: "bar" | "hero" }) {
  const c = useCopy(COPY);
  const first = localTryChild(tryChildrenByWait()[0]!, useLocale());
  const { registered, register } = useTryJourney();
  const stageState = Object.fromEntries(useStages().map((s) => [s.stage, s.state])) as Record<
    TryStage,
    TryStageState
  >;
  const [open, setOpen] = useState(false);
  const hallSearch = useTryHallSearch();
  const steps = [
    {
      stage: "choose" as const,
      icon: HeartHandshake,
      title: c.choose.title,
      text: c.choose.text,
      to: "/try" as const,
    },
    {
      stage: "give" as const,
      icon: MapIcon,
      title: c.hall.title,
      text: c.hall.text,
      to: "/hall" as const,
      search: hallSearch,
    },
    {
      stage: "give" as const,
      icon: Clock3,
      title: c.time.title,
      text: c.time.text,
    },
    {
      stage: "give" as const,
      icon: Box,
      title: c.file.title(first.name),
      text: c.file.text,
      to: "/try/$childId" as const,
      params: { childId: first.id },
    },
    {
      stage: "give" as const,
      icon: HandCoins,
      title: c.pay.title,
      text: c.pay.text,
    },
    {
      stage: "impact" as const,
      icon: Sparkles,
      title: c.impact.title,
      text: c.impact.text,
      to: "/try/impact" as const,
    },
    {
      stage: "give" as const,
      icon: MapPinned,
      title: c.place.title,
      text: c.place.text,
      to: "/try/support" as const,
      search: { c: "EG", r: "EGY-1533", kind: "qualification" as const },
    },
    {
      stage: "impact" as const,
      icon: Sprout,
      title: c.kinds.title,
      text: c.kinds.text,
      to: "/try/impact" as const,
      search: { kind: "qualification" as const },
    },
  ];
  const realBody = (
    <>
      <span className="relative z-10 grid size-10 shrink-0 place-items-center rounded-full border border-bridge bg-card text-bridge-ink">
        <DoorOpen className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <span className="min-w-0 text-start">
        <span className="block font-bold">
          {steps.length + 1}. {c.real.title}
        </span>
        <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">
          {registered ? c.real.textRegistered : c.real.text}
        </span>
      </span>
    </>
  );
  const realRow =
    "flex w-full gap-3 rounded-2xl border border-bridge/40 bg-bridge/8 p-2 transition-colors hover:bg-bridge/10";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {variant === "hero" ? (
          <Button size="lg" variant="outline">
            <RouteIcon className="size-4" aria-hidden="true" />
            {c.triggerHero}
          </Button>
        ) : (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-bold text-primary hover:bg-secondary"
          >
            <RouteIcon className="size-4" aria-hidden="true" />
            {c.trigger}
          </button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{c.title}</DialogTitle>
          <DialogDescription className="leading-7">{c.description}</DialogDescription>
        </DialogHeader>
        <ol className="relative mt-2 space-y-1 before:absolute before:inset-y-5 before:start-5 before:w-px before:bg-border">
          {steps.map((s, i) => {
            const state = stageState[s.stage];
            const body = (
              <>
                <span
                  className={cn(
                    "relative z-10 grid size-10 shrink-0 place-items-center rounded-full border bg-card",
                    state === "current"
                      ? "border-primary text-primary"
                      : state === "done"
                        ? "border-primary/40 text-primary"
                        : "border-border text-muted-foreground",
                  )}
                >
                  <s.icon className="size-4.5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 font-bold">
                    <span>
                      {i + 1}. {s.title}
                    </span>
                    {state === "done" && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        <Check className="size-3.5" strokeWidth={2} aria-hidden="true" />
                        {c.stateDone}
                      </span>
                    )}
                    {state === "current" && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {c.youAreHere}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-sm leading-6 text-muted-foreground">
                    {s.text}
                  </span>
                </span>
              </>
            );
            return (
              <li key={s.title}>
                {s.to ? (
                  <Link
                    to={s.to}
                    {...("search" in s ? { search: s.search } : {})}
                    {...("params" in s ? { params: s.params } : {})}
                    // the hall's heavy chunks start on hover, touch or focus of its link
                    {...(s.to === "/hall" ? { preload: "intent" as const } : {})}
                    onClick={() => setOpen(false)}
                    className="flex gap-3 rounded-2xl p-2 transition-colors hover:bg-secondary"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex gap-3 p-2">{body}</div>
                )}
              </li>
            );
          })}
          {/* the door out of the trial: the last step is the real journey itself */}
          <li className="pt-1">
            {registered ? (
              <Link to="/dashboard" onClick={exitDemo} className={realRow}>
                {realBody}
              </Link>
            ) : (
              <button
                type="button"
                data-try-real="register"
                onClick={() => {
                  // one dialog at a time: the guide closes, then the sign-in opens
                  setOpen(false);
                  register();
                }}
                className={realRow}
              >
                {realBody}
              </button>
            )}
          </li>
        </ol>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button asChild size="lg" className="flex-1">
            <Link to="/hall" search={hallSearch} preload="intent">
              {c.fromMap}
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="flex-1">
            <Link to="/try/$childId" params={{ childId: first.id }}>
              {c.fromFile}
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
