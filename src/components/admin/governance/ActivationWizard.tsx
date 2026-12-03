import { useMutation } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { SOURCES_COPY } from "@/components/admin/data/sources-copy";
import { useDataFn } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import type { OfficeMode } from "@/lib/golden-record";
import { canCommit, changedGroups, needsTypedConfirm, type SourcePreview } from "@/lib/governance";
import { previewCountrySource } from "@/lib/governance.functions";
import { useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

import { GOVERNANCE_COPY } from "./copy";

type Props = {
  country: string;
  from: OfficeMode;
  to: OfficeMode;
  /** الحقول صالحة وفيها ما يُحفظ. */
  ready: boolean;
  pending: boolean;
  onCommit: () => void;
  errorOf: (code: string) => string;
};

/**
 * معالج التفعيل: اختر، ثم حاكِ، ثم أكّد. لا يُحفظ وضعٌ قبل محاكاةٍ تطابقه
 * (`admin_country_source_preview`)، والتفعيل يأتي بعد الظلّ ويُؤكَّد برمز الدولة.
 */
export function ActivationWizard({ country, from, to, ready, pending, onCommit, errorOf }: Props) {
  const t = useCopy(GOVERNANCE_COPY);
  const demo = useDemo();
  const typedId = useId();
  const run = useDataFn("governance.preview", previewCountrySource);
  const [preview, setPreview] = useState<SourcePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const sim = useMutation({
    mutationFn: () => run({ data: { country, mode: to } }),
    onSuccess: (res) => {
      if (!res.ok) return setError(errorOf(res.error));
      setError(null);
      setPreview(res.data);
    },
  });
  const current = preview && preview.to === to ? preview : null;
  const step = current ? (needsTypedConfirm(current.from, to) ? 3 : 2) : 1;

  return (
    <div className="mt-5">
      <ol className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {t.steps.map((label, i) => (
          <li
            key={label}
            aria-current={i + 1 === step ? "step" : undefined}
            className={cn(i + 1 === step && "text-foreground font-bold")}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {t.stepOf(step, t.steps.length)}
      </p>

      {!current ? (
        <Button
          type="button"
          className="mt-3 min-h-11"
          disabled={!ready || sim.isPending}
          onClick={() => sim.mutate()}
        >
          {sim.isPending ? t.simulating : t.simulate}
        </Button>
      ) : (
        <PreviewPanel preview={current} sample={demo} />
      )}
      {error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {error}
        </p>
      )}

      {current && current.step !== "shadow_first" && (
        <div className="mt-4 space-y-3">
          {needsTypedConfirm(current.from, to) && (
            <label htmlFor={typedId} className="block text-sm font-semibold">
              {t.typeCode(country)}
              <input
                id={typedId}
                dir="ltr"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="border-input bg-background mt-1 block min-h-11 w-32 rounded-xl border px-3 font-mono uppercase"
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={!ready || pending || !canCommit(current, to, typed, country)}
              onClick={() => {
                onCommit();
                setPreview(null);
                setTyped("");
              }}
            >
              {t.commit}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setPreview(null)}
            >
              {t.back}
            </Button>
          </div>
        </div>
      )}
      {current?.step === "shadow_first" && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 min-h-11"
          onClick={() => setPreview(null)}
        >
          {t.back}
        </Button>
      )}
    </div>
  );
}

function PreviewPanel({ preview, sample }: { preview: SourcePreview; sample: boolean }) {
  const t = useCopy(GOVERNANCE_COPY);
  const src = useCopy(SOURCES_COPY);
  const role = (r: string | null) =>
    r ? ((src.roles as Record<string, string>)[r] ?? r) : src.nobody;
  const groups = changedGroups(preview);
  const stats: Array<[string, number]> = [
    [t.files, preview.files],
    [t.withoutOffice, preview.without_office],
    [t.children, preview.totals.children],
    [t.disagreements, preview.totals.disagreements],
    [t.holds, preview.totals.holds],
    [t.updates, preview.totals.updates],
  ];
  return (
    <section
      aria-labelledby="sim-title"
      className="border-border bg-secondary/40 mt-3 rounded-2xl border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 id="sim-title" className="text-sm font-bold">
          {t.simTitle}
        </h5>
        {sample && (
          <span className="bg-bridge/15 text-bridge-ink inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-bold">
            <FlaskConical className="size-3" aria-hidden="true" />
            {t.sample}
          </span>
        )}
      </div>
      <p className="text-muted-foreground mt-1 text-xs leading-6">{t.simLead}</p>
      {preview.step === "shadow_first" ? (
        <p role="alert" className="mt-3 text-sm leading-7 font-semibold">
          {t.shadowFirst}
        </p>
      ) : (
        <>
          {preview.step === "unchanged" && <p className="mt-3 text-sm">{t.unchanged}</p>}
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {stats.map(([label, n]) => (
              <div key={label} className="bg-card rounded-xl p-3">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="font-display text-xl tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <h6 className="mt-4 text-xs font-bold">{t.groupsTitle}</h6>
          {groups.length === 0 ? (
            <p className="text-muted-foreground mt-1 text-sm">{t.noChanges}</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {groups.map(([g, x]) => (
                <li key={g} className="leading-7">
                  <span className="font-semibold">{src.groups[g]}</span>
                  <span aria-hidden="true"> · </span>
                  {x.owner_was !== x.owner_to
                    ? t.ownerMove(role(x.owner_was), role(x.owner_to))
                    : t.ownerStays(role(x.owner_to))}
                  <span aria-hidden="true"> · </span>
                  {t.verifier(role(x.verifier_to))}
                </li>
              ))}
            </ul>
          )}
          {preview.totals.holds > 0 && (
            <p className="text-muted-foreground mt-3 text-xs leading-6">{t.fourEyes}</p>
          )}
        </>
      )}
    </section>
  );
}
