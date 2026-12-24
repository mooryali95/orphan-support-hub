import { DirIcon } from "@/components/ui/dir-icon";
import { ContactLine } from "@/components/support/ContactLine";
import { Link } from "@tanstack/react-router";
import { useDataFn } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { trialRoute } from "@/lib/trial-gate";
import { useRef, useState } from "react";
import { FileSearch, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatMoneyPaid, formatMoneyExact, isolate } from "@/lib/format";
import { lookupPayment, refundOf, type PaymentLookup as Result } from "@/lib/ledger.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/sponsorship/PaymentLookup", {
  ar: {
    status: {
      paid: "مدفوعة",
      refunded: "مُردّة",
      disputed: "قيد منازعة",
    } as Record<string, string>,
    delivery: {
      transferred: "حُوِّلت للجهة",
      delivered: "وصلت الطفل بمستند",
      scheduled: "لم يُسجَّل تحويلها بعد",
    } as Record<string, string>,
    title: "تتبّع دفعة",
    lead: "اكتب أيّ رقمٍ لديك: رقم الإيصال، أو رمز التحقق، أو رقم المعاملة من بنكك",
    leadAdmin: " أو في لوحة المزوّد",
    inputLabel: "رقم الإيصال أو المعاملة",
    search: "ابحث",
    notFoundAdmin: "لا دفعة بهذا الرقم.",
    notFound: "لا دفعة بهذا الرقم في دفعاتك.",
    failed: "تعذّر البحث الآن. حاول مرّةً أخرى.",
    chain: "ربط الدفعة",
    invoice: "رقم الإيصال",
    transactionAt: (provider: string) => `المعاملة لدى ${provider}`,
    partBack: (paid: string, back: string) => `دُفع ${paid}، ورُدّ منه ${back}`,
    provider: "المزوّد",
    paidOn: (date: string) => `دُفعت ${date}`,
    sponsorshipMonth: "الكفالة والشهر",
    whatHappened: "ما جرى للمبلغ",
    awaitingTransfer: "لم يُسجَّل تحويلها بعد",
    receipt: "رمز التحقق",
    anchor: "بصمة الإيصال في سجلّ السلامة",
    open: "افتح الكفالة",
  },
  en: {
    status: {
      paid: "Paid",
      refunded: "Refunded",
      disputed: "Disputed",
    } as Record<string, string>,
    delivery: {
      transferred: "Sent to the field organization",
      delivered: "Reached the child, with a document",
      scheduled: "No transfer recorded yet",
    } as Record<string, string>,
    title: "Track a payment",
    lead: "Enter any number you have: the receipt number, the verification code, or your bank's transaction number",
    leadAdmin: " or in the provider's dashboard",
    inputLabel: "Receipt or transaction number",
    search: "Search",
    notFoundAdmin: "No payment with this number.",
    notFound: "No payment with this number among your payments.",
    failed: "The search didn't work. Please try again.",
    chain: "Payment trail",
    invoice: "Receipt number",
    transactionAt: (provider: string) => `Transaction at ${provider}`,
    partBack: (paid: string, back: string) => `${paid} paid, ${back} of it returned`,
    provider: "the provider",
    paidOn: (date: string) => `Paid ${date}`,
    sponsorshipMonth: "Sponsorship and month",
    whatHappened: "What happened to the amount",
    awaitingTransfer: "No transfer recorded yet",
    receipt: "Verification code",
    anchor: "Receipt fingerprint in the integrity log",
    open: "Open the sponsorship",
  },
});

/**
 * «أين ذهبت هذه الدفعة؟» — برقم الفاتورة عندنا أو برقم المعاملة في كشف
 * البطاقة. يُعرض الربط كاملاً، حلقةً حلقة، حتى بصمتها في سجلّ السلامة.
 */
export function PaymentLookup({ admin = false }: { admin?: boolean }) {
  const find = useDataFn("ledger.lookupPayment", lookupPayment);
  const demo = useDemo();
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const answerBox = useRef<HTMLDivElement>(null);
  const c = useCopy(COPY);
  const locale = useLocale();

  return (
    <section
      className="rounded-3xl bg-card p-5 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] sm:p-6"
      aria-labelledby="pl-h"
    >
      <h2 id="pl-h" className="flex items-center gap-2 font-bold">
        <FileSearch className="size-5 text-primary" strokeWidth={1.5} aria-hidden="true" />
        {c.title}
      </h2>
      <p className="mt-1 text-small leading-6 text-muted-foreground">
        {c.lead}
        {admin ? c.leadAdmin : ""}.
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const answer = await find({ data: { ref } }).catch(() => null);
          setBusy(false);
          setR(answer);
          setFailed(!answer);
          // الجواب تحت الطيّة على الجوال: يُحمل القارئ إليه بدل أن يظنّ أن شيئاً لم يحدث.
          requestAnimationFrame(() =>
            answerBox.current?.scrollIntoView({
              block: "nearest",
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "auto"
                : "smooth",
            }),
          );
        }}
      >
        <Input
          dir="ltr"
          value={ref}
          onChange={(e) => {
            setRef(e.target.value);
            setR(null);
            setFailed(false);
          }}
          placeholder="INV-2026-000123"
          aria-label={c.inputLabel}
          className="h-10 flex-1 font-mono text-body"
        />
        <Button type="submit" className="h-10" disabled={busy || ref.trim().length < 6}>
          {busy ? <Loader2 className="animate-spin" /> : c.search}
        </Button>
      </form>

      {/* هامشٌ أسفلها: شريط التنقّل على الجوال لا يغطّي الجواب */}
      <div ref={answerBox} className="scroll-mt-24 scroll-mb-28">
        {failed && (
          <p role="alert" className="mt-4 text-small text-destructive">
            {c.failed}
          </p>
        )}
        {r && !r.found && (
          <p role="status" className="map-rise mt-4 text-small text-muted-foreground">
            {admin ? c.notFoundAdmin : c.notFound}
          </p>
        )}
        {r?.found && <LookupResult r={r} />}
        {r && !admin && <ContactLine receipt={r.found ? r.invoice_no : null} className="mt-3" />}
      </div>
    </section>
  );
}

/** سلسلة الدفعة حلقةً حلقة؛ وما رُدّ منها يُقال مع مبلغها في سطرٍ واحد. */
export function LookupResult({ r }: { r: Extract<Result, { found: true }> }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  const back = r.status === "paid" ? refundOf(r) : null;
  return (
    <ol role="status" className="map-rise mt-5 space-y-0" aria-label={c.chain}>
      <Step
        label={c.invoice}
        value={r.invoice_no}
        mono
        sub={
          back
            ? c.partBack(
                formatMoneyExact(back.paid, r.currency, locale),
                formatMoneyExact(back.back, r.currency, locale),
              )
            : `${formatMoneyPaid(r.amount, r.currency, locale)} · ${c.status[r.status] ?? r.status}`
        }
      />
      <Step
        label={c.transactionAt(
          r.provider === "creem" ? "Creem" : r.provider ? isolate(r.provider) : c.provider,
        )}
        value={r.provider_payment_id ?? "—"}
        mono
        sub={r.paid_at ? c.paidOn(formatDate(r.paid_at, locale)) : undefined}
      />
      <Step
        label={c.sponsorshipMonth}
        value={`${isolate(r.orphan)} · ${isolate(r.month)}`}
        sub={r.orphan_code}
      />
      {r.country_open !== false && (
        <Step
          label={c.whatHappened}
          value={
            r.delivery_status
              ? (c.delivery[r.delivery_status] ?? r.delivery_status)
              : c.awaitingTransfer
          }
          tone={r.delivery_status === "delivered" ? "done" : "wait"}
        />
      )}
      <Step label={c.receipt} value={r.month_receipt ?? "—"} mono />
      <Step label={c.anchor} value={r.anchor ? `${r.anchor}…` : "—"} mono last />
      <li className="pt-3">
        <Link
          {...(demo
            ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(r.sponsorship_id)}`) }
            : {
                to: "/sponsorships/$sponsorshipId" as const,
                params: { sponsorshipId: r.sponsorship_id },
              })}
          className="inline-flex items-center gap-1 text-small font-semibold text-primary"
        >
          {c.open}
          <DirIcon sense="forward" kind="arrow" className="size-4" />
        </Link>
      </li>
    </ol>
  );
}

function Step({
  label,
  value,
  sub,
  mono,
  tone,
  last,
}: {
  label: string;
  value: string;
  sub?: string | undefined;
  mono?: boolean;
  tone?: "done" | "wait";
  last?: boolean;
}) {
  return (
    <li className={cn("relative ps-6 pb-3", !last && "border-s-2 border-border")}>
      <span
        aria-hidden="true"
        className={cn(
          "absolute -start-[5px] top-1 size-2 rounded-full",
          tone === "wait" ? "bg-bridge" : "bg-primary",
        )}
      />
      <p className="text-caption text-muted-foreground">{label}</p>
      <p className={cn("text-small font-semibold", mono && "font-mono")}>
        {mono ? <bdi dir="ltr">{value}</bdi> : value}
      </p>
      {sub && <p className="text-caption text-muted-foreground tabular-nums">{sub}</p>}
    </li>
  );
}
