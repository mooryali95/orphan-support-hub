import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";

import { PayCurrencyChoice } from "@/components/sponsorship/PayCurrency";
import {
  ChildPickPanel,
  GivingTrackChoice,
  MonthlyTrackPanel,
} from "@/components/support/GivingTrackChoice";
import { Input } from "@/components/ui/input";
import type { GivingTrack } from "@/config/giving-tracks";
import type { Payable } from "@/lib/currency";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/SupportSheetBody", {
  ar: {
    whom: "إلى من؟",
    amount: "المبلغ الشهري",
    other: "مبلغ آخر",
    tooLow: "اكتب مبلغاً من 1 فأكثر.",
    tooHigh: (max: string) => `الحدّ الأعلى لمرّةٍ واحدة ${max}.`,
    fixAmount: "صحّح المبلغ المكتوب أولاً.",
  },
  en: {
    whom: "For whom?",
    amount: "Monthly amount",
    other: "Other amount",
    tooLow: "Enter an amount of 1 or more.",
    tooHigh: (max: string) => `The most for one pledge is ${max}.`,
    fixAmount: "Correct the amount you typed first.",
  },
});

/** هدفٌ في الورقة، كما يقدّمه المصدر (حقيقياً أو تجريبياً). */
export type SheetTarget = {
  key: string;
  label: string;
  hint?: string;
  /** «طفلٌ بعينه» يُختار من الدليل: الورقة تعرض طريقه بدل المبلغ والتأكيد */
  pickChild?: boolean;
  /** يوسم به الزرّ كما في الاختبارات القائمة */
  scope?: string;
};

/**
 * ارتفاع الفعل كما هو (سطرٌ أو ثلاثة، بحسب اسم المكان) على بطاقة الخريطة: منه موضع سبب الرفض
 * فوقه، وهامش تركيز الحقول، وارتفاع البطاقة المطويّة (`--act-h` في styles.css).
 */
function actHeight(el: HTMLDivElement | null) {
  if (!el?.closest(".map-sheet")) return;
  const ro = new ResizeObserver(() => measureAct(el));
  ro.observe(el);
  return () => ro.disconnect();
}
const measureAct = (el: HTMLElement) =>
  el.closest<HTMLElement>(".map-sheet")?.style.setProperty("--act-h", `${el.offsetHeight}px`);

export type SheetAmount = { key: string; label: string; sub?: string | null; value: number };

const sheetChip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm transition-[background-color,border-color,transform] active:scale-[0.97]",
    on
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background hover:border-primary/60",
  );

/**
 * جسم ورقة الدعم الواحد — الحقيقية والتجريبية: إلى من؟ ← نوع العطاء (الثلاثة) ← العملة ←
 * المبلغ ← التأكيد. المصدر يحسب الأهداف والمبالغ وما يفعله التأكيد؛ الجسم يرسمها بالطريقة نفسها.
 * ما يختلف بين المصدرين يمرّ في فتحاتٍ (`beforeTracks`، `reach`، `extra`، `confirm`…).
 */
export function SupportSheetBody({
  lead,
  targets,
  target,
  onTarget,
  afterTargets,
  track,
  hideTrack,
  onTrack,
  trackDisabled,
  monthly,
  childPick,
  monthlyWhom,
  monthlyChild,
  payList,
  currency,
  onCurrency,
  amountTitle,
  amountLegend,
  amounts,
  amount,
  onAmount,
  amountMax,
  reach,
  extra,
  confirm,
  ctaNote,
  cta,
  footnote,
  after,
  startFocus = false,
}: {
  lead?: ReactNode;
  targets: SheetTarget[];
  target: SheetTarget;
  onTarget: (t: SheetTarget) => void;
  afterTargets?: ReactNode;
  track: GivingTrack;
  /** the track is chosen outside the sheet (a child page's tabs), so the sheet shows none */
  hideTrack?: boolean;
  onTrack: (t: GivingTrack) => void;
  trackDisabled?: (t: GivingTrack) => boolean;
  /** the way to a child's financial sponsorship from this target */
  monthly: ReactNode;
  /** the way to the directory when the target is «one child» */
  childPick?: ReactNode;
  monthlyWhom: string;
  monthlyChild?: string | null;
  payList: readonly Payable[];
  currency: string;
  onCurrency: (c: string) => void;
  /** what the amount is when it is not monthly (a one-off payment) */
  amountTitle?: string | undefined;
  amountLegend?: ReactNode;
  amounts: SheetAmount[];
  amount: number;
  onAmount: (v: number) => void;
  amountMax?: number;
  reach?: ReactNode;
  extra?: ReactNode;
  /** what precedes the act: the pay panel, or the note that replaces it */
  confirm?: ReactNode;
  /** why the act waits, or what it is instead of a payment: said right above it, in view with it */
  ctaNote?: ReactNode;
  /**
   * the one act of the sheet: inside the map card it stays in view while the sheet scrolls.
   * `blocked`: the amount field holds a number the form did not take, so the act does not run
   */
  cta?: ReactNode | ((blocked: boolean) => ReactNode);
  footnote?: ReactNode;
  after?: ReactNode;
  /** the form came back by a press that left with the thanks: the focus starts at its first choice */
  startFocus?: boolean;
}) {
  const t = useCopy(COPY);
  const max = amountMax ?? 100_000;
  // الفعل ظاهرٌ دائماً فيُضغط من أيّ موضع: سبب الرفض يُرى لحظة ظهوره (وفي البطاقة يلتصق فوق
  // الفعل، styles.css)، ولا يبقى مكتوباً حيث لا يُنظر.
  const body = useRef<HTMLDivElement>(null);
  const told = useRef<Element | null>(null);
  const focusFirst = useRef(startFocus);
  useEffect(() => {
    if (!focusFirst.current) return;
    focusFirst.current = false;
    body.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, []);
  useEffect(() => {
    const alert = body.current?.querySelector(':scope > [role="alert"]') ?? null;
    if (alert && alert !== told.current) alert.scrollIntoView({ block: "nearest" });
    told.current = alert;
  });
  // مسودّةٌ غير صالحة تخصّ المبلغ الذي كُتبت فوقه، وأيّ مبلغٍ مقترح يطويها ولو كان هو المختار.
  const [typed, setTyped] = useState<{ raw: string; over: number } | null>(null);
  const draft = typed && typed.over === amount ? typed.raw : null;
  const n = draft === null ? amount : Math.floor(Number(draft));
  const amountError =
    draft === null
      ? null
      : !Number.isFinite(n) || n < 1
        ? t.tooLow
        : n > max
          ? t.tooHigh(max.toLocaleString("en"))
          : null;
  // خطأ الحقل يُرى فوق الفعل لحظة ظهوره: الفعل زاد سطراً، فيُقاس قبل التمرير إلى الخطأ.
  const amountErrorAt = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!amountError) return;
    const act = body.current?.querySelector<HTMLElement>("[data-sheet-cta]");
    if (act) measureAct(act);
    amountErrorAt.current?.scrollIntoView({ block: "nearest" });
  }, [amountError]);
  return (
    // عمودٌ بعرض البطاقة: صفّ «إلى من؟» يتمرّر داخلها ولا يمدّها. وعمودٌ مرن لا شبكة:
    // زرّ التأكيد يلتصق بأسفل البطاقة، والالتصاق داخل خليّة شبكةٍ لا يتجاوز خليّتها.
    // و`role="alert"` ابنٌ مباشرٌ له في أيّ فتحةٍ جاء.
    <div ref={body} data-sheet-body className="ui-enter flex flex-col gap-3 *:min-w-0">
      {lead}
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">{t.whom}</legend>
        <div className="-mx-1 -mt-1 flex scroll-px-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
          {targets.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={x.key === target.key}
              data-scope={x.scope}
              onClick={() => onTarget(x)}
              className={sheetChip(x.key === target.key)}
            >
              {x.label}
              {x.hint && <span className="text-xs opacity-75">{x.hint}</span>}
            </button>
          ))}
        </div>
        {afterTargets}
      </fieldset>

      {!hideTrack && (
        <GivingTrackChoice value={track} onChange={onTrack} disabled={trackDisabled} />
      )}

      {target.pickChild && childPick ? (
        <ChildPickPanel whom={monthlyWhom} action={childPick} />
      ) : track === "monthly" ? (
        <MonthlyTrackPanel whom={monthlyWhom} childName={monthlyChild} action={monthly} />
      ) : (
        <>
          {/* تبديل العملة لا يمسّ المبلغ: الرقم يبقى كما اختاره الداعم، والزرّ يعرضه بعملته */}
          <PayCurrencyChoice options={payList} value={currency} onChange={onCurrency} />

          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
              {amountTitle ?? t.amount}
              {amountLegend}
            </legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {amounts.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={amount === a.value}
                  onClick={() => {
                    setTyped(null);
                    onAmount(a.value);
                  }}
                  className={cn(sheetChip(amount === a.value), "tabular-nums")}
                >
                  {a.label}
                  {a.sub && <span className="text-xs opacity-80">{a.sub}</span>}
                </button>
              ))}
              <OtherAmount
                amount={amount}
                max={max}
                draft={draft}
                error={amountError}
                errorRef={amountErrorAt}
                onDraft={(raw) => setTyped(raw === null ? null : { raw, over: amount })}
                onAmount={onAmount}
              />
            </div>
          </fieldset>

          {reach}
          {extra}
          {confirm}
          {cta && (
            // اسم المكان قد يطول: الزرّ يتّسع لسطرين بدل أن يضيق بهما
            <div
              ref={actHeight}
              data-sheet-cta
              className="[&>button]:h-auto [&>button]:px-4 [&>button]:py-2 [&>button]:leading-6"
            >
              {(amountError || ctaNote) && (
                <div
                  data-act-note
                  className="mb-2 text-small leading-6 text-pretty text-muted-foreground"
                >
                  {amountError ? <p role="status">{t.fixAmount}</p> : ctaNote}
                </div>
              )}
              {typeof cta === "function" ? cta(amountError !== null) : cta}
            </div>
          )}
          {footnote}
        </>
      )}
      {after}
    </div>
  );
}

/**
 * «مبلغ آخر» يُكتب بحرّية ويُقال خطؤه بجانبه: لا يقفز الرقم إلى ١ حين يُمسح الحقل،
 * ولا يُقصّ ما فوق الحدّ بصمت. المبلغ الصالح وحده يصل إلى النموذج.
 */
function OtherAmount({
  amount,
  max,
  draft,
  error,
  errorRef,
  onDraft,
  onAmount,
}: {
  amount: number;
  max: number;
  /** what is typed and not taken by the form, with its error: the sheet's act reads them too */
  draft: string | null;
  error: string | null;
  errorRef: Ref<HTMLSpanElement>;
  onDraft: (raw: string | null) => void;
  onAmount: (value: number) => void;
}) {
  const t = useCopy(COPY);
  const id = useId();
  return (
    <span className="inline-flex flex-col gap-1">
      <Input
        aria-label={t.other}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id : undefined}
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        className={cn(
          "h-11 w-28 rounded-full tabular-nums",
          // بلا سهمي المتصفّح: ضغطةٌ أو سحبةٌ على طرف الحقل كانت تبدّل المبلغ بلا قصد
          "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          error && "border-destructive",
        )}
        value={draft ?? amount}
        onChange={(e) => {
          // الصالح يصل إلى النموذج فوراً؛ وغيره يبقى في الحقل مع سببه.
          const raw = e.target.value;
          const v = Math.floor(Number(raw));
          if (raw !== "" && Number.isFinite(v) && v >= 1 && v <= max) {
            onDraft(null);
            onAmount(v);
          } else onDraft(raw);
        }}
        onBlur={() => {
          if (!error) onDraft(null);
        }}
      />
      {error && (
        <span ref={errorRef} id={id} role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
