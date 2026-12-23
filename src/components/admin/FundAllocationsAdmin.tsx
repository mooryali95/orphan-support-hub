import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { useQuietWhenEmpty } from "@/components/admin/QuietPanels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDemo } from "@/lib/demo-mode";
import { formatDate, formatMoneyPaid, riyadhToday } from "@/lib/format";
import {
  adminFundAllocations,
  adminFundSources,
  approveFundAllocation,
  recordFundAllocation,
  voidFundAllocation,
  type AdminAllocation,
  type FundSource,
} from "@/lib/fund-allocations.functions";
import { FUND_COPY, FUND_METHODS, isFundLevel, type FundMethod } from "@/lib/fund-levels";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/FundAllocationsAdmin", {
  ar: {
    title: "تخصيص الدعم",
    lead: "فريق الدولة أو المشرف يسجّل الصرف مسوّدة، ومشرفٌ آخر يعتمده بسبب. لا يرى الداعم إلا المعتمد. المبلغ بعملة المصدر وحدها، بلا تحويل.",
    drafts: "بانتظار الاعتماد",
    approved: "معتمد مؤخّراً",
    none: "لا شيء هنا.",
    failed: "تعذّر التحميل.",
    retry: "أعد المحاولة",
    by: (who: string) => `سجّله ${who}`,
    byMe: "سجّلته أنت: يعتمده مشرفٌ آخر",
    reason: "السبب",
    approve: "اعتمد",
    void: "أبطل",
    newTitle: "تسجيل صرفٍ جديد",
    country: "رمز الدولة",
    loadSources: "اعرض المصادر المدفوعة",
    source: "المصدر",
    remaining: (r: string) => `المتبقّي ${r}`,
    place: "المكان بكلماتٍ مفهومة",
    method: "الطريقة",
    description: "الوصف",
    amount: "المبلغ",
    spentOn: "تاريخ الصرف",
    evidence: "مرجع الإثبات (اختياري)",
    record: "سجّل مسوّدة",
    done: "تمّ.",
    noSources: "لا مصدر مدفوعاً متاحاً في هذه الدولة.",
    codes: {
      mfa_required: "يلزم التحقّق بعاملين لهذا الإجراء.",
      same_person: "لا تعتمد ما سجّلته بنفسك.",
      over_allocated: "المبلغ يتجاوز المتاح من المصدر.",
      source_in_transfer: "هذه الدفعة تُرسل بالتحويل الشهري إلى الجهة الميدانية، فلا تُخصَّص هنا.",
      refund_promised: "وُعد صاحب هذه الدفعة بردّها، فلا يُنفق منها شيء.",
      source_not_live: "المصدر لم يُدفع أو أُلغي أو رُدّ.",
      source_moved: "انتقل مصدر هذه المسوّدة إلى سجلّ دفعه. أبطلها ثم سجّلها من ذلك المصدر.",
      currency_mismatch: "العملة غير عملة المصدر.",
      out_of_scope: "المكان خارج نطاق المصدر.",
      reason_required: "اكتب سبباً من ثلاثة أحرفٍ على الأقل.",
      not_authorised: "ليست لديك صلاحية هذا الإجراء.",
      not_found: "لم يعد هذا متاحاً.",
    },
    generic: "تعذّر الإجراء.",
  },
  en: {
    title: "Support allocations",
    lead: "A country team member or an admin records a spend as a draft, and a different admin approves it with a reason. Supporters see approved rows only. The amount stays in the source's currency, never converted.",
    drafts: "Awaiting approval",
    approved: "Recently approved",
    none: "Nothing here.",
    failed: "It couldn't be loaded.",
    retry: "Try again",
    by: (who: string) => `Recorded by ${who}`,
    byMe: "You recorded this: another admin approves it",
    reason: "Reason",
    approve: "Approve",
    void: "Void",
    newTitle: "Record a new spend",
    country: "Country code",
    loadSources: "Show paid sources",
    source: "Source",
    remaining: (r: string) => `Remaining ${r}`,
    place: "Place, in plain words",
    method: "Method",
    description: "Description",
    amount: "Amount",
    spentOn: "Spent on",
    evidence: "Evidence reference (optional)",
    record: "Record as draft",
    done: "Done.",
    noSources: "No paid source is available in this country.",
    codes: {
      mfa_required: "This action needs two-factor verification.",
      same_person: "You can't approve what you recorded yourself.",
      over_allocated: "The amount exceeds what is left of the source.",
      source_in_transfer:
        "This payment goes in the monthly transfer to the care organisation, so it can't be allocated here.",
      refund_promised: "A refund of this payment was promised, so none of it can be spent.",
      source_not_live: "The source is unpaid, cancelled or refunded.",
      source_moved:
        "This draft's source is now its payment record. Void it, then record it from that source.",
      currency_mismatch: "The currency isn't the source's currency.",
      out_of_scope: "The place is outside the source's scope.",
      reason_required: "Write a reason of at least three characters.",
      not_authorised: "You don't have permission for this action.",
      not_found: "This is no longer available.",
    },
    generic: "The action failed.",
  },
});

const KEY = ["fund-allocations-admin"];

/**
 * لوحة التخصيص على تبويب التحويلات (كسولة): مسوّدةٌ ثم اعتمادٌ بعينين، والسجلّ للإلحاق.
 * بلا معرّف طفلٍ ولا اسمه ولا صورته، والمسجِّل بريده مقنّع. التجربة لا تحملها.
 */
export default function FundAllocationsAdmin() {
  if (useDemo()) return null;
  return <Panel />;
}

function Panel() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(adminFundAllocations);
  const drafts = useQuery({
    queryKey: [...KEY, "draft"],
    queryFn: () => list({ data: { status: "draft" } }),
  });
  const approved = useQuery({
    queryKey: [...KEY, "approved"],
    queryFn: () => list({ data: { status: "approved" } }),
  });
  const [busy, setBusy] = useState(false);
  const run = async (call: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    try {
      const res = await call();
      if (!res.ok) {
        toast.error((t.codes as Record<string, string>)[res.error ?? ""] ?? t.generic);
        return false;
      }
      toast.success(t.done);
      return true;
    } catch {
      toast.error(t.generic);
      return false;
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: KEY });
    }
  };

  return (
    <section className="space-y-6" aria-labelledby="fund-allocations" data-fund-allocations>
      <header>
        <h2 id="fund-allocations" className="text-h3 font-bold">
          {t.title}
        </h2>
        <p className="mt-1 max-w-prose text-body text-muted-foreground">{t.lead}</p>
      </header>
      <AllocList title={t.drafts} q={drafts} busy={busy} run={run} decide />
      <NewAllocation busy={busy} run={run} />
      <AllocList title={t.approved} q={approved} busy={busy} run={run} />
    </section>
  );
}

type Run = (call: () => Promise<{ ok: boolean; error?: string }>) => Promise<boolean>;
type ListQ = {
  isPending: boolean;
  isError: boolean;
  data: { ok: true; data: { items: AdminAllocation[] } } | { ok: false; error: string } | undefined;
  refetch: () => unknown;
};

function AllocList({
  title,
  q,
  busy,
  run,
  decide = false,
}: {
  title: string;
  q: ListQ;
  busy: boolean;
  run: Run;
  decide?: boolean;
}) {
  const t = useCopy(COPY);
  const fc = useCopy(FUND_COPY);
  const locale = useLocale();
  const items = q.data && q.data.ok ? q.data.data.items : [];
  const failed = q.isError || (q.data !== undefined && !q.data.ok);
  const quiet = useQuietWhenEmpty(
    `${t.title} (${title})`,
    !q.isPending && !failed && items.length === 0,
  );
  if (quiet) return null;
  return (
    <div>
      <h3 className="text-title font-bold">{title}</h3>
      {q.isPending ? null : failed ? (
        <p role="alert" className="mt-2 text-small text-destructive">
          {t.failed}{" "}
          <Button variant="outline" size="sm" onClick={() => void q.refetch()}>
            {t.retry}
          </Button>
        </p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-small text-muted-foreground">{t.none}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-2xl border border-border">
          {items.map((a) => (
            <li key={a.id} className="space-y-2 p-3" data-allocation={a.status}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-body font-semibold">
                  <span className="me-2 rounded-full border border-border px-2 text-caption">
                    {fc.method[a.method]}
                  </span>
                  {a.office ?? a.place} · {a.country}
                </p>
                <p className="text-body font-bold tabular-nums">
                  {formatMoneyPaid(a.amount, a.currency, locale)}
                </p>
              </div>
              <p className="text-caption text-muted-foreground">
                {isFundLevel(a.level) ? fc.level[a.level] : a.level} · {a.description} ·{" "}
                {formatDate(a.spent_on, locale)} · <span dir="ltr">{a.source_ref}</span>
                {a.evidence_ref ? ` · ${a.evidence_ref}` : ""} ·{" "}
                {a.recorded_by_me ? t.byMe : t.by(a.recorded_by ?? "—")}
              </p>
              {decide && <Decide id={a.id} mine={a.recorded_by_me} busy={busy} run={run} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Decide({ id, mine, busy, run }: { id: string; mine: boolean; busy: boolean; run: Run }) {
  const t = useCopy(COPY);
  const approve = useServerFn(approveFundAllocation);
  const voidIt = useServerFn(voidFundAllocation);
  const [reason, setReason] = useState("");
  const ok = reason.trim().length >= 3;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-caption text-muted-foreground">
        {t.reason}
        <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </label>
      {!mine && (
        <Button
          size="sm"
          disabled={busy || !ok}
          onClick={() => void run(() => approve({ data: { id, reason: reason.trim() } }))}
        >
          {t.approve}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={busy || !ok}
        onClick={() => void run(() => voidIt({ data: { id, reason: reason.trim() } }))}
      >
        {t.void}
      </Button>
    </div>
  );
}

function NewAllocation({ busy, run }: { busy: boolean; run: Run }) {
  const t = useCopy(COPY);
  const fc = useCopy(FUND_COPY);
  const locale = useLocale();
  const readSources = useServerFn(adminFundSources);
  const record = useServerFn(recordFundAllocation);
  const [country, setCountry] = useState("");
  const [sources, setSources] = useState<FundSource[] | null>(null);
  const [src, setSrc] = useState<FundSource | null>(null);
  const [placeCountry, setPlaceCountry] = useState("");
  const [place, setPlace] = useState("");
  const [method, setMethod] = useState<FundMethod>("in_kind");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [spentOn, setSpentOn] = useState(() => riyadhToday());
  const [evidence, setEvidence] = useState("");

  const code = country.trim().toUpperCase();
  const load = async () => {
    const res = await readSources({ data: { country: code } }).catch(() => null);
    setSrc(null);
    setSources(res && res.ok ? res.data.items : []);
  };
  const target = src?.level === "wamy_general" ? placeCountry.trim().toUpperCase() : code;
  const value = Number(amount);
  const ready =
    src &&
    /^[A-Z]{2}$/.test(target) &&
    place.trim().length >= 2 &&
    description.trim().length >= 3 &&
    value > 0 &&
    value <= src.remaining;

  return (
    <div className="rounded-2xl border border-border p-4">
      <h3 className="text-title font-bold">{t.newTitle}</h3>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-caption text-muted-foreground">
          {t.country}
          <Input
            dir="ltr"
            className="w-24"
            maxLength={2}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={!/^[A-Z]{2}$/.test(code)}
          onClick={() => void load()}
        >
          {t.loadSources}
        </Button>
      </div>
      {sources && sources.length === 0 && (
        <p className="mt-2 text-small text-muted-foreground" role="status">
          {t.noSources}
        </p>
      )}
      {sources && sources.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-caption text-muted-foreground sm:col-span-2">
            {t.source}
            <select
              className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-body text-foreground"
              value={src ? `${src.kind}:${src.id}` : ""}
              onChange={(e) => {
                const next = sources.find((s) => `${s.kind}:${s.id}` === e.target.value) ?? null;
                setSrc(next);
                setPlaceCountry(code);
              }}
            >
              <option value="" disabled>
                {t.source}
              </option>
              {sources.map((s) => (
                <option key={`${s.kind}:${s.id}`} value={`${s.kind}:${s.id}`}>
                  {s.ref} · {isFundLevel(s.level) ? fc.level[s.level] : s.level}
                  {s.office ? ` (${s.office})` : s.region ? ` (${s.region})` : ""} ·{" "}
                  {t.remaining(formatMoneyPaid(s.remaining, s.currency, locale))}
                </option>
              ))}
            </select>
          </label>
          {src?.level === "wamy_general" && (
            <label className="text-caption text-muted-foreground">
              {t.country}
              <Input
                dir="ltr"
                maxLength={2}
                value={placeCountry}
                onChange={(e) => setPlaceCountry(e.target.value)}
              />
            </label>
          )}
          <label className="text-caption text-muted-foreground">
            {t.place}
            <Input value={place} maxLength={200} onChange={(e) => setPlace(e.target.value)} />
          </label>
          <label className="text-caption text-muted-foreground">
            {t.method}
            <select
              className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-body text-foreground"
              value={method}
              onChange={(e) => setMethod(e.target.value as FundMethod)}
            >
              {FUND_METHODS.map((m) => (
                <option key={m} value={m}>
                  {fc.method[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-caption text-muted-foreground">
            {t.description}
            <Input
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="text-caption text-muted-foreground">
            {t.amount} {src ? `(${src.currency})` : ""}
            <Input
              dir="ltr"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="text-caption text-muted-foreground">
            {t.spentOn}
            <Input
              type="date"
              dir="ltr"
              value={spentOn}
              onChange={(e) => setSpentOn(e.target.value)}
            />
          </label>
          <label className="text-caption text-muted-foreground">
            {t.evidence}
            <Input value={evidence} maxLength={200} onChange={(e) => setEvidence(e.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <Button
              disabled={busy || !ready}
              onClick={() =>
                src &&
                void run(() =>
                  record({
                    data: {
                      sourceKind: src.kind,
                      sourceId: src.id,
                      country: target,
                      region: src.level === "region" ? src.region : null,
                      office: src.level === "office" ? src.office_id : null,
                      place: place.trim(),
                      method,
                      description: description.trim(),
                      amount: value,
                      currency: src.currency,
                      spentOn,
                      evidence: evidence.trim() || null,
                    },
                  }),
                ).then((ok) => {
                  if (ok) {
                    setAmount("");
                    setDescription("");
                    void load();
                  }
                })
              }
            >
              {t.record}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
