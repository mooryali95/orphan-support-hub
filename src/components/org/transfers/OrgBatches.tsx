import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Circle, CircleAlert, CircleCheck, Clock, Printer } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { DoneNote, Field, RefusalNote } from "@/components/admin/transfers/parts";
import {
  focusSoon,
  refusedBy,
  SELECT,
  usePrintDoc,
  useSend,
} from "@/components/admin/transfers/use-transfer";
import { Name } from "@/components/kit/Name";
import { ORG_TRANSFERS_COPY } from "@/components/org/transfers/copy";
import { HandoverForm } from "@/components/org/transfers/HandoverForm";
import { HandoverSlips } from "@/components/org/transfers/HandoverSlips";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { useDemo } from "@/lib/demo-mode";
import { formatCount, formatDate, formatMoneyExact, isolate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import {
  lastHanded,
  nextOrgRow,
  orgKept,
  orgMissing,
  orgProgress,
  orgReturned,
  orgRowState,
  readMoney,
  riyadhToday,
  type OrgBatch,
  type OrgRow,
  type OrgRowState,
} from "@/lib/transfers";
import { getOrgTransfers, recordOrgReceived } from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

const LateMoney = lazy(() =>
  import("@/components/org/transfers/OrgExtras").then((m) => ({ default: m.LateMoney })),
);
const Withdraw = lazy(() =>
  import("@/components/org/transfers/OrgExtras").then((m) => ({ default: m.Withdraw })),
);

/**
 * الجهة الميدانية على هاتفها: ما وصل حسابها أوّلاً، ثم أسرةً أسرة. صفٌّ واحد مفتوحٌ في كلّ لحظة، يُحفظ
 * وحده، فيُفتح التالي الذي ينقصه شيء ويأخذ التركيز. من عاد بعد ساعةٍ وجد مكانه: الناقص يُفتح أوّلاً.
 */
const MARK: Record<OrgRowState, { icon: typeof Clock; tone: string }> = {
  // ما لم يحن دوره ليس خطأً: الأحمر لما سُجّل ناقصاً وحده
  todo: { icon: Circle, tone: "text-muted-foreground" },
  refused: { icon: CircleAlert, tone: "text-destructive" },
  short: { icon: CircleAlert, tone: "text-destructive" },
  more: { icon: Circle, tone: "text-foreground" },
  rest: { icon: Clock, tone: "text-muted-foreground" },
  empty: { icon: Clock, tone: "text-muted-foreground" },
  sent: { icon: CircleCheck, tone: "text-primary" },
  confirmed: { icon: CircleCheck, tone: "text-primary" },
  problem: { icon: Clock, tone: "text-muted-foreground" },
  waiting: { icon: Clock, tone: "text-muted-foreground" },
  returned: { icon: Clock, tone: "text-muted-foreground" },
  return_pending: { icon: Clock, tone: "text-muted-foreground" },
};
// التسليم واقعة: كلّ صفٍّ يُكتب عليه ما وقع، إلا ما عاد ماله. وما أُكّد يقبل تسليماً آخر ما دام من المال باقٍ.
const FIXED: OrgRowState[] = ["confirmed", "returned", "return_pending"];

function Received({
  batch: b,
  country,
  onSaved,
}: {
  batch: OrgBatch;
  country?: string | undefined;
  onSaved: (waits: boolean) => Promise<void>;
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const locale = useLocale();
  const { busy, refused, send, setRefused } = useSend();
  const today = riyadhToday();
  const [edit, setEdit] = useState(false);
  const [on, setOn] = useState(b.received_on ?? today);
  const [sum, setSum] = useState(b.received_amount === null ? "" : String(b.received_amount));
  const [cur, setCur] = useState(b.received_currency ?? b.currency);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/local-currency").then((m) => live && setLocal(m.localCurrencyOf(country)));
    return () => {
      live = false;
    };
  }, [country]);
  // سُلّم منه أو عاد: عملتُه عملةُ ما كُتب، والمبلغ يُصحَّح زيادةً ونقصاً.
  const spent = b.received_amount !== null && Number(b.left ?? 0) < b.received_amount;
  const currencies = spent
    ? [cur]
    : [...new Set([b.currency, b.received_currency, local, "USD", "EUR", "SAR"])]
        .filter((x) => x !== null)
        .sort(
          (x, y) =>
            Number(y === b.currency || y === local) - Number(x === b.currency || x === local),
        );
  const missing = b.closed ? 0 : orgMissing(b);
  const money = (n: number) => formatMoneyExact(n, b.currency, locale);

  if (b.received_on && b.received_amount !== null && !edit)
    return (
      <div data-received>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-body font-semibold">
            <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
            {c.arrived(
              formatMoneyExact(b.received_amount, b.received_currency ?? b.currency, locale),
              formatDate(b.received_on, locale),
            )}
          </p>
          {!b.closed && (
            <Button
              type="button"
              variant="link"
              className="h-auto min-h-11 min-w-11 px-0 whitespace-normal underline"
              data-edit-received
              onClick={() => setEdit(true)}
            >
              {missing > 0 ? c.restCame : c.edit}
            </Button>
          )}
        </div>
        {b.waits && (
          <p
            className="mt-2 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-small leading-7"
            data-waits={b.waits}
          >
            <b className="block">
              {b.waits === "short" ? c.less(money(missing)) : c.waits[b.waits]}
            </b>
            {c.waitsDo}
          </p>
        )}
      </div>
    );
  return (
    <form
      className="space-y-4 rounded-2xl border-2 border-primary/50 bg-primary/5 p-4 text-small"
      data-received-form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const amount = readMoney(sum, cur);
        if (!amount) return setRefused({ code: "bad_amount", more: {} });
        void send(() => recordOrgReceived({ data: { id: b.id, on, amount, currency: cur } })).then(
          async (done) => {
            if (!done) return;
            setEdit(false);
            await onSaved(done.waits != null);
          },
        );
      }}
    >
      <div>
        <p className="text-title font-bold">{c.step1}</p>
        <p className="mt-1 leading-7">{c.step1Lead}</p>
        {b.expected < b.total && (
          <p className="mt-1 leading-7 font-semibold">
            {c.bounced(money((b.total * 100 - b.expected * 100) / 100), money(b.expected))}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={c.amount}>
          {(p) => (
            <Input
              {...p}
              className="mt-1"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={sum}
              onChange={(e) => setSum(e.target.value)}
            />
          )}
        </Field>
        <Field label={c.currency}>
          {(p) => (
            <select {...p} className={SELECT} value={cur} onChange={(e) => setCur(e.target.value)}>
              {currencies.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={c.day}>
          {(p) => (
            <Input
              {...p}
              type="date"
              className="mt-1"
              min={b.transferred_on}
              max={today}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          )}
        </Field>
      </div>
      <RefusalNote refused={refused} />
      <div className="grid gap-2 sm:flex">
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? c.wait : c.save1}
        </Button>
        {edit && (
          <Button type="button" variant="ghost" onClick={() => setEdit(false)}>
            {c.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}

function Row({
  row,
  batch: b,
  code,
  open,
  onToggle,
  day,
  onSaved,
  onWithdrawn,
}: {
  row: OrgRow;
  batch: OrgBatch;
  code?: string | undefined;
  open: boolean;
  onToggle: () => void;
  day: string;
  onSaved: React.ComponentProps<typeof HandoverForm>["onSaved"];
  onWithdrawn: React.ComponentProps<typeof Withdraw>["onDone"];
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const locale = useLocale();
  const state = orgRowState(row);
  // قبل تسجيل ما وصل لا يُنتظر من أحدٍ شيء: علامةٌ بلا كلمة.
  const early = b.received_on === null && state === "todo";
  const { icon: Icon, tone } = MARK[state];
  const cur = b.received_currency ?? b.currency;
  const money = (n: number, of: string | null = cur) => formatMoneyExact(n, of ?? cur, locale);
  // ما سُلّم يُكتب بما سُلّم، وما لم يُسلَّم بنصيبه، والصورة المطلوبة بمبلغها. وقبل أن يُقبل ما وصل لا نصيب يُعرض.
  const amount =
    b.received_on === null
      ? money(row.amount, b.currency)
      : state === "refused" && row.ask !== null
        ? money(row.ask)
        : row.handed_on !== null && row.handed_amount !== null && state !== "short"
          ? money((row.rest && row.more) || row.handed_amount, row.handed_currency)
          : row.due !== null
            ? money(row.due)
            : null;
  const left = Number(b.left ?? 0) > 0;
  const usable =
    b.received_on !== null &&
    (b.closed ? state === "waiting" : !FIXED.includes(state) || (state === "confirmed" && left));
  // تسليمٌ آخر للأسرة نفسها، أو تصحيحُ آخر ما سُجّل: ما أُكّد لا يُصحَّح، وما نقص يُكمَّل.
  const handed = row.handed_on !== null;
  const canFix = handed && row.status !== "delivered" && !row.slip_refused;
  const canAdd = handed && (left || (row.more ?? 0) > 0);
  const [mode, setMode] = useState<"add" | "fix" | null>(null);
  // ومن رُدّت صورة تسليمه الثاني يصوّر الثاني نفسه: الأوّل باقٍ كما سُجّل، ولا يُبدَّل به.
  const add =
    handed && (state === "refused" || (mode ? mode === "add" : state !== "sent" && canAdd));
  const head = (
    <>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", tone)} />
      <span className="min-w-0 flex-1 text-start">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-body font-bold">
            <Name>{row.child}</Name>
          </span>
          {amount && <span className="text-body font-semibold tabular-nums">{amount}</span>}
        </span>
        <span className="block text-caption leading-6 text-muted-foreground">
          {c.line(formatCount(row.line_no, locale))} · {monthLabel(row.month, locale)}
          {code && (
            <>
              {" · "}
              <bdi dir="ltr" className="whitespace-nowrap">
                {code}
              </bdi>
            </>
          )}
        </span>
        {!early && (
          <span className={cn("block text-small font-semibold", tone)}>{c.state[state]}</span>
        )}
        {row.slip_refused && (
          <span className="block text-small leading-7" data-slip-refused>
            <bdi>{row.slip_refused}</bdi>
          </span>
        )}
      </span>
    </>
  );
  return (
    <li
      className={cn("rounded-2xl border", open ? "border-2 border-primary/50" : "border-border")}
      data-org-row={row.line_no}
      data-state={state}
    >
      {usable ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          data-row-toggle={row.id}
          className="flex min-h-14 w-full scroll-mt-24 items-start gap-3 rounded-2xl p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {head}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>
      ) : (
        <div className="flex items-start gap-3 p-4">{head}</div>
      )}
      {open && usable && (
        <div className="space-y-4 border-t border-border p-4">
          {handed && (
            <ul className="text-small leading-7" data-handed-parts>
              {[
                ...row.parts,
                {
                  handed_on: row.handed_on ?? "",
                  amount: lastHanded(row.handed_amount, row.parts),
                },
              ].map((p, i) => (
                <li key={i}>
                  {c.handed(money(p.amount, row.handed_currency), formatDate(p.handed_on, locale))}
                </li>
              ))}
            </ul>
          )}
          {handed && (row.more ?? 0) > 0 && (
            <p className="text-small leading-7 font-semibold">{c.rest(money(row.more ?? 0))}</p>
          )}
          {/* صُحّح ما وصل: يتغيّر المستحقّ وعملته، فلا يبقى في الحقل مبلغٌ قديم. */}
          <HandoverForm
            key={`${cur}:${row.due}:${row.handed_amount}:${add}`}
            row={row}
            add={add}
            currency={cur}
            sentOn={b.transferred_on}
            day={handed && !add ? (row.handed_on ?? day) : day}
            onSaved={onSaved}
          />
          <div className="grid justify-items-start empty:hidden">
            {canFix && canAdd && (
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-11 px-0 whitespace-normal underline"
                data-other-mode={add ? "fix" : "add"}
                onClick={() => setMode(add ? "fix" : "add")}
              >
                {add ? c.fix : c.addAgain}
              </Button>
            )}
            {(canFix || state === "refused") && (
              <Suspense fallback={null}>
                <Withdraw row={row} onDone={onWithdrawn} />
              </Suspense>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function Batch({
  batch: b,
  codes,
  country,
  first,
  refetch,
}: {
  batch: OrgBatch;
  codes: Record<string, string>;
  country?: string | undefined;
  /** أوّل تحويلٍ ينتظر عملاً: يُفتح صفّه الناقص وحده عند الدخول، بلا أخذ التركيز. */
  first: boolean;
  refetch: () => Promise<OrgBatch[]>;
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const locale = useLocale();
  const paper = usePrintDoc();
  const box = useRef<HTMLElement>(null);
  const progress = orgProgress(b);
  const [open, setOpen] = useState<string | null>(first && b.received_on ? progress.nextId : null);
  const [day, setDay] = useState(riyadhToday());
  const [note, setNote] = useState("");
  const cur = b.received_currency ?? b.currency;
  const leftover = Number(b.leftover ?? 0);
  // ورقةٌ لمن لم يُوقَّع إيصاله بعد؛ وما سُجّل لا يُطبع ثانية.
  const toPrint = b.rows.filter((r) =>
    (b.waits
      ? ["refused"]
      : ["todo", "refused", "short", "more", "rest", "problem", "waiting"]
    ).includes(orgRowState(r)),
  );
  const next = b.rows.find((r) => r.id === progress.nextId);
  // اكتمل وبقي نصيب أسرةٍ لم يُوصل إليها: تُعرض صفوفها وحدها.
  const rows = b.closed ? orgKept(b) : b.rows;

  const go = (id: string | null) => {
    setOpen(id);
    focusSoon(
      () =>
        box.current?.querySelector<HTMLElement>(
          id ? `[data-row-toggle="${id}"]` : "[data-progress]",
        ),
      "start",
    );
  };
  const after = async (text: string, row?: string) => {
    setNote("");
    const fresh = (await refetch()).find((x) => x.id === b.id);
    setNote(text);
    go(fresh ? (row ? nextOrgRow(fresh, row) : orgProgress(fresh).nextId) : null);
  };
  return (
    <article
      ref={box}
      className="space-y-5 rounded-3xl border border-border bg-card p-4 sm:p-6"
      data-org-batch={b.batch_no}
    >
      <header>
        <h3 className="text-h3 font-bold">{c.batch(monthLabel(b.month, locale))}</h3>
        <p className="text-small leading-7 text-muted-foreground">
          {c.sent(
            formatMoneyExact(b.total, b.currency, locale),
            formatDate(b.transferred_on, locale),
          )}{" "}
          · <bdi dir="ltr">{b.batch_no}</bdi>
        </p>
      </header>
      <Received
        batch={b}
        country={country}
        onSaved={(waits) => after(waits ? c.savedWaits : c.saved1)}
      />
      <Late batch={b} onSaved={() => after(c.savedWaits)} />

      <section className="space-y-4">
        <div className="space-y-2">
          <h4 className="text-title font-bold">{c.step2}</h4>
          {b.closed ? (
            <div data-progress tabIndex={-1} className="scroll-mt-24 focus-visible:outline-none">
              <p className="text-small leading-7" data-kept>
                <b className="block">{c.kept(rows.length)}</b>
                {c.keptDo}
              </p>
            </div>
          ) : b.received_on ? (
            <div data-progress tabIndex={-1} className="scroll-mt-24 focus-visible:outline-none">
              <p className="text-small">
                <b>
                  {c.progress(formatCount(progress.done, locale), formatCount(progress.of, locale))}
                </b>
                {progress.left > 0 && (
                  <span className="text-muted-foreground"> · {c.left(progress.left)}</span>
                )}
              </p>
              <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-(--dur-2)"
                  style={{ width: `${progress.of ? (progress.done / progress.of) * 100 : 0}%` }}
                />
              </div>
              {progress.left === 0 && !b.waits && (
                <p className="mt-3 text-small leading-7">{c.allDone}</p>
              )}
            </div>
          ) : (
            <p className="text-small leading-7">{c.first}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {b.received_on && next && open !== next.id && (
            <Button
              type="button"
              className="h-auto min-h-11 w-full whitespace-normal sm:w-auto"
              data-next-row
              onClick={() => go(next.id)}
            >
              {c.next(isolate(next.child))}
            </Button>
          )}
          {toPrint.length > 0 && (
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              data-print-slips
              onClick={() => paper.print(<HandoverSlips batch={b} rows={toPrint} />)}
            >
              <Printer aria-hidden="true" />
              {c.print}
            </Button>
          )}
          {toPrint.length > 0 && (
            <span className="text-caption text-muted-foreground">{c.printNote}</span>
          )}
        </div>
        {paper.doc}
        <DoneNote>{note}</DoneNote>
        <ul className="space-y-2">
          {rows.map((r) => (
            <Row
              key={r.id}
              row={r}
              batch={b}
              code={codes[r.id]}
              open={open === r.id}
              onToggle={() => setOpen((v) => (v === r.id ? null : r.id))}
              day={day}
              onSaved={async (done) => {
                if (done.day) setDay(done.day);
                const child = isolate(r.child);
                await after(
                  done.problem
                    ? (done.rest ? c.savedRest : c.savedProblem)(child)
                    : done.short
                      ? c.savedShort(child)
                      : c.saved(child),
                  r.id,
                );
              }}
              onWithdrawn={(said) => after(said(isolate(r.child)), r.id)}
            />
          ))}
        </ul>
      </section>
      {progress.left === 0 && !b.closed && !b.waits && leftover > 0 && (
        <p className="rounded-2xl border border-warning/50 bg-warning/10 p-4 text-small leading-7">
          {c.leftover(formatMoneyExact(leftover, cur, locale))}
        </p>
      )}
      {b.not_in.length > 0 && !b.closed && (
        <details className="text-small">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {c.notIn} ({formatCount(b.not_in.length, locale)})
          </summary>
          <p className="leading-7 text-muted-foreground">{c.notInLead}</p>
          <ul className="mt-1 leading-7">
            {b.not_in.map((x, i) => (
              <li key={i}>
                <Name>{x}</Name>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

/** بعملة التحويل لا يصل أكثر ممّا أُرسل: ما وصل كلُّه لا يُسأل عن غيره. وبعملةٍ أخرى لا يُعرف. */
const Late = (props: React.ComponentProps<typeof LateMoney>) => {
  const b = props.batch;
  if (!b.closed || b.received_amount === null) return null;
  if (b.received_currency === b.currency && orgMissing(b) <= 0) return null;
  return (
    <Suspense fallback={null}>
      <LateMoney {...props} />
    </Suspense>
  );
};

/** تحويلات الجهة: ما ينتظر عملاً مفتوحٌ، وما اكتمل مطويّ. */
export default function OrgBatches({ country }: { country?: string | undefined }) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const locale = useLocale();
  const q = useQuery({ queryKey: ["org-transfers"], queryFn: () => getOrgTransfers() });
  const res = q.data;
  const refetch = async () => {
    const r = await q.refetch();
    return r.data?.ok ? r.data.data.batches : [];
  };
  const batches = res?.ok ? res.data.batches : [];
  // ما ينتظر عملاً أوّلاً، ثم ما اكتمل وبقي منه نصيب أسرة.
  const kept = (b: OrgBatch) => b.closed && orgKept(b).length > 0;
  const live = [...batches.filter((b) => !b.closed), ...batches.filter(kept)];
  const done = batches.filter((b) => b.closed && !kept(b));
  const first = live.find((b) => !b.received_on || orgProgress(b).left > 0);
  return (
    <>
      {(q.isError || (res && !res.ok)) && (
        <div className="space-y-3">
          {res && !res.ok && !res.missing ? (
            <RefusalNote refused={refusedBy(res)} />
          ) : (
            <p role="alert" className="text-small">
              {c.loadFailed}
            </p>
          )}
          <Button variant="outline" onClick={() => void q.refetch()}>
            {c.retry}
          </Button>
        </div>
      )}
      {res?.ok &&
        live.map((b) => (
          <Batch
            key={b.id}
            batch={b}
            codes={res.data.codes}
            country={country}
            first={b === first}
            refetch={refetch}
          />
        ))}
      {res?.ok && done.length > 0 && (
        <details className="rounded-2xl border border-border px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-body font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {c.closedTitle(formatCount(done.length, locale))}
          </summary>
          <ul className="divide-y divide-border pb-2 text-small">
            {done.map((b) => {
              const back = orgReturned(b);
              return (
                <li key={b.id} className="flex flex-wrap justify-between gap-x-4 py-3">
                  <span>
                    {c.batch(monthLabel(b.month, locale))} · <bdi dir="ltr">{b.batch_no}</bdi>
                  </span>
                  <span className="font-semibold">
                    {formatMoneyExact(b.total, b.currency, locale)}
                  </span>
                  {back > 0 && (
                    <span className="w-full leading-7 text-muted-foreground" data-went-back>
                      {back >= b.total
                        ? c.wentBack
                        : c.partBack(formatMoneyExact(back, b.currency, locale))}
                    </span>
                  )}
                  <Late
                    batch={b}
                    onSaved={async () => {
                      await refetch();
                      focusSoon(
                        () =>
                          document.querySelector<HTMLElement>(
                            `[data-org-batch="${b.batch_no}"] [data-progress]`,
                          ),
                        "start",
                      );
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </>
  );
}
