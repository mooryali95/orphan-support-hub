import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { BankList } from "@/components/admin/transfers/BankList";
import {
  BatchLines,
  Excluded,
  ReturnForm,
  type Settled,
} from "@/components/admin/transfers/BatchLines";
import { ArrivedCheck, RateGap, ShortfallCard } from "@/components/admin/transfers/BatchSettle";
import { BatchSteps } from "@/components/admin/transfers/BatchSteps";
import { refusalText, TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { countLines, TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import {
  Cash,
  DoneNote,
  Field,
  Fold,
  RefusalNote,
  Signature,
} from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { SETTLE_COPY } from "@/components/admin/transfers/settle.copy";
import {
  focusSoon,
  refusedBy,
  usePrintDoc,
  useSend,
} from "@/components/admin/transfers/use-transfer";
import { Name } from "@/components/kit/Name";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { Input } from "@/components/ui/input";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { StateChip } from "@/components/ui/state-chip";
import { formatRate } from "@/lib/currency";
import { formatDate, formatMoneyExact, isolate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import {
  bankMoney,
  batchSums,
  childrenIn,
  decidable,
  gapOf,
  keptFor,
  nextAction,
  rateGap,
  readMoney,
  riyadhToday,
  type BatchScreen,
  type NextAction,
  type TransferReturn,
} from "@/lib/transfers";
import {
  authoriseTransfer,
  decideTransferReturn,
  getTransferBatch,
  prepareTransfer,
  recordTransfer,
  stepTransferBack,
  submitTransfer,
  type StepBack,
} from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

/**
 * تحويلٌ واحد من أوّله إلى آخره: أين وصل ومن عمل كلّ خطوة، والخطوة التالية وحدها في بطاقةٍ ظاهرة،
 * والأرقام كيف تجتمع، والقائمة. كلّ ما سواها تحت «خيارات أخرى».
 */

/** المدفوع ناقص المحجوز والمردود والرسوم، والمجموع تحت خطّ. */
function Sums({ screen }: { screen: BatchScreen }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const s = batchSums(screen);
  const { currency } = screen.batch;
  const line = (label: ReactNode, amount: number, minus = false) => (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="min-w-0">{label}</dt>
      <dd className="tabular-nums">
        <bdi dir="ltr">
          {minus && "− "}
          <Cash amount={amount} currency={currency} />
        </bdi>
      </dd>
    </div>
  );
  return (
    <section className="rounded-2xl border border-border p-4 text-small" data-transfer-sums>
      <h4 className="text-title font-bold">{c.sumsTitle}</h4>
      <dl className="mt-2 max-w-md">
        {line(c.sum.paid, s.paid)}
        {s.heldCount > 0 && s.heldKnown && line(c.sum.held(s.heldCount), s.held, true)}
        {s.refunded > 0 && line(c.sum.refunded, s.refunded, true)}
        {s.fee > 0 && line(c.sum.fee, s.fee, true)}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-foreground pt-2 text-title font-bold">
          <dt>{c.sum.total}</dt>
          <dd data-total>
            <Cash amount={s.total} currency={currency} />
          </dd>
        </div>
      </dl>
      {s.heldCount > 0 && !s.heldKnown && (
        <p className="mt-2 text-muted-foreground">{c.sum.heldNoMoney(s.heldCount)}</p>
      )}
      {s.feeBorne > 0 && (
        <p className="mt-2 leading-7 text-muted-foreground">
          {c.sum.feeBorne(formatMoneyExact(s.feeBorne, currency, locale))}
        </p>
      )}
      {!s.adds && (
        <p role="alert" className="mt-3 font-bold text-destructive">
          {c.sumsBroken}
        </p>
      )}
    </section>
  );
}

/** ورقة البنك تُطبع قبل التحويل وبعده: من يراجع الحساب بعد أشهرٍ يحتاجها هي نفسها. */
function PrintList({ screen, note = false }: { screen: BatchScreen; note?: boolean }) {
  const c = useCopy(TRANSFERS_COPY);
  const paper = usePrintDoc();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="outline"
        data-print-bank
        onClick={() => paper.print(<BankList screen={screen} />)}
      >
        <Printer aria-hidden="true" />
        {note ? c.printList : c.printAgain}
      </Button>
      {note && <span className="text-caption text-muted-foreground">{c.printNote}</span>}
      {paper.doc}
    </div>
  );
}

/** بعد التحويل: ما خرج، وما وصل حساب الجهة، وما بقي عندها. */
function AtOrg({ screen }: { screen: BatchScreen }) {
  const c = useCopy(TRANSFERS_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const { batch: b, account, expected, accepted } = screen;
  const cur = b.received_currency ?? b.currency;
  const facts: [string, ReactNode][] = [
    [
      c.after.sent,
      <>
        <Cash amount={b.total ?? 0} currency={b.currency} />
        {b.transferred_on && (
          <span className="text-muted-foreground"> · {formatDate(b.transferred_on, locale)}</span>
        )}
      </>,
    ],
    [
      c.after.received,
      b.received_on && b.received_amount !== null ? (
        <>
          <Cash amount={b.received_amount} currency={cur} />
          <span className="text-muted-foreground"> · {formatDate(b.received_on, locale)}</span>
        </>
      ) : (
        c.after.none
      ),
    ],
  ];
  const gap = rateGap(screen);
  if (gap) {
    const rate = (n: number) => formatRate({ from: b.currency, to: cur, rate: n }, locale);
    facts.push([x.arrived.would, <Cash amount={gap.should} currency={cur} />]);
    facts.push([
      x.arrived.rate,
      <>
        {rate(gap.rate)}
        <span className="block font-normal text-muted-foreground">
          {x.arrived.platform} {rate(gap.platform)}
        </span>
      </>,
    ]);
    facts.push([x.arrived.gap, <RateGap screen={screen} />]);
    if (screen.rate_by) facts.push([x.arrived.rateBy, <Signature value={screen.rate_by} />]);
  }
  const bounced = expected === null ? 0 : ((b.total ?? 0) * 100 - expected * 100) / 100;
  if (bounced > 0) facts.push([c.after.bounced, <Cash amount={bounced} currency={b.currency} />]);
  if (account?.before_gap)
    facts.push([c.after.gap, <Cash amount={account.before_gap} currency={b.currency} />]);
  // المحفوظ لأسرٍ لم يُوصل إليها يُقال وحده، فلا يُعدّ مرّتين.
  if (b.received_on && account?.undistributed != null) {
    const kept = (account.waiting ?? 0) + (account.remainder ?? 0);
    const left = Math.round(account.undistributed * 100 - kept * 100) / 100;
    if (left !== 0 || kept === 0) facts.push([c.after.left, <Cash amount={left} currency={cur} />]);
    if (account.remainder)
      facts.push([c.after.remainder, <Cash amount={account.remainder} currency={cur} />]);
  }
  if (account?.waiting)
    facts.push([c.after.waiting, <Cash amount={account.waiting} currency={cur} />]);
  if (b.bank_ref) facts.push([c.print.ref, <bdi dir="ltr">{b.bank_ref}</bdi>]);
  return (
    <section className="rounded-2xl border border-border p-4 text-small" data-at-org>
      <h4 className="text-title font-bold">{c.after.title}</h4>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {accepted && (
        <p className="mt-4 leading-7" data-accepted>
          {x.arrived.by}{" "}
          {accepted.mine || !accepted.who ? c.by.you : <Signature value={accepted.who} />} ·{" "}
          {formatDate(accepted.at, locale)}
          {accepted.reason && (
            <span className="block text-muted-foreground">
              <bdi>{accepted.reason}</bdi>
            </span>
          )}
        </p>
      )}
      {b.status === "recorded" && b.bank_account_ref && <PrintList screen={screen} />}
      {screen.corrections.length > 0 && (
        <div className="mt-4">
          <p className="font-semibold">{c.corrections}</p>
          <ul>
            {screen.corrections.map((x) => (
              <li key={x.line_no}>
                {c.correction(x.line_no, formatMoneyExact(x.amount, b.currency, locale))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * بعد الاعتماد: ما يُكتب في البنك، ثم ما في إشعاره. وحين قد يكون المال خرج من قبل (قيل إنه لم يخرج، أو يسجّله غير من
 * اعتمده) لا يُعرض ما يُكتب في البنك، فلا يُحوَّل مرّتين.
 */
function RecordForm({
  screen,
  mayHaveLeft = false,
  onDone,
}: {
  screen: BatchScreen;
  mayHaveLeft?: boolean;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const { busy, refused, send, setRefused } = useSend();
  const today = riyadhToday();
  const [ref, setRef] = useState("");
  const [sum, setSum] = useState("");
  const [day, setDay] = useState(today);
  const [why, setWhy] = useState("");
  const asks = screen.can.record_reason;
  const b = screen.batch;
  const who = screen.steps.find((s) => s.step === "authorised");
  const facts: [string, string][] = [
    [c.print.to, b.org],
    ...(b.bank_account_ref ? [[c.account_ref, b.bank_account_ref] as [string, string]] : []),
    [c.sum.total, bankMoney(b.total ?? 0, b.currency)],
  ];
  return (
    <div className="mt-4 space-y-5">
      {!mayHaveLeft && (
        <div className="rounded-2xl bg-muted/50 p-4 text-small">
          <p className="font-bold">{c.bankTitle}</p>
          <dl className="mt-2 grid gap-3 sm:grid-cols-3">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-body font-bold">
                  <bdi>{v}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <PrintList note screen={screen} />
        </div>
      )}
      <form
        className="space-y-4"
        data-record-form
        onSubmit={(e) => {
          e.preventDefault();
          const amount = readMoney(sum, b.currency);
          if (!amount) return setRefused({ code: "bad_amount", more: {} });
          void send(() =>
            recordTransfer({
              data: { id: b.id, bankRef: ref, amount, on: day, ...(asks ? { reason: why } : {}) },
            }),
          ).then((done) => done && onDone(x.next.record.done));
        }}
      >
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={c.bankRef}>
            {(p) => (
              <Input
                {...p}
                className="mt-1"
                dir="ltr"
                autoComplete="off"
                maxLength={120}
                value={ref}
                onChange={(e) => setRef(e.target.value)}
              />
            )}
          </Field>
          <Field
            label={c.bankAmount(b.currency)}
            hint={c.recordTotal(formatMoneyExact(b.total ?? 0, b.currency, locale))}
          >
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
          <Field label={c.bankDay}>
            {(p) => (
              <Input
                {...p}
                type="date"
                className="mt-1"
                max={today}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            )}
          </Field>
        </div>
        {asks && (
          <Field label={c.recordForWhy} hint={c.recordForHint(isolate(who?.who ?? c.by.staff))}>
            {(p) => (
              <Input
                {...p}
                className="mt-1"
                data-record-why
                maxLength={500}
                autoComplete="off"
                value={why}
                onChange={(e) => setWhy(e.target.value)}
              />
            )}
          </Field>
        )}
        <RefusalNote refused={refused} />
        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          {busy ? c.wait : x.next.record.button}
        </Button>
      </form>
    </div>
  );
}

/** المال العائد الذي سجّله غيره: وصل أو لم يصل، ومعه ما رآه في كشف البنك. وما قيل إنه لن يعود: يوافق أو لا. */
function Returns({ screen, onDone }: { screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const yes = useSend();
  const no = useSend();
  const can = screen.can.confirm && !screen.why.confirm;
  if (screen.returns.length === 0) return null;
  const decide = (r: TransferReturn, confirm: boolean, s: typeof yes) => async (reason: string) => {
    const done = await s.send(() => decideTransferReturn({ data: { id: r.id, confirm, reason } }));
    if (!done) return false;
    const said = r.kind === "shortfall" ? c.shortDecided : c.returnDecided;
    // عاد بعضُ نصيب طفل: لا يُقال إنه حُسم حتى يُحسب باقيه. وباقي أسرةٍ سُلّم لها يُقرأ على صفّها.
    const row = screen.lines.find((l) => l.line_no === r.line_no)?.row;
    const text = !confirm
      ? said.refused
      : r.kind === "return" && row && row.status !== "delivered" && !done.released
        ? c.returnDecided.partly
        : said.confirmed;
    await onDone(done.closed ? `${text} ${c.allClosed}` : text);
    return true;
  };
  const anyShort = screen.returns.some((r) => r.kind === "shortfall");
  return (
    <section className="space-y-3" data-transfer-returns>
      <h4 className="text-title font-bold">{anyShort ? c.returnsShort : c.returnsTitle}</h4>
      <ul className="space-y-3">
        {screen.returns.map((r) => {
          const gap = r.kind === "shortfall";
          // ما عاد بعد وصول المبلغ محسوبٌ منه: ينتظر قبوله، ورفضه لا ينتظر.
          const later = !decidable(r, screen);
          return (
            <li
              key={r.id}
              className="space-y-3 rounded-2xl border border-border p-4 text-small"
              data-return={r.kind}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="leading-7">
                  {gap && r.amount === 0 && r.line_no !== null ? (
                    <b>{x.noneOf(r.line_no)}</b>
                  ) : (
                    <>
                      <b>
                        <Cash amount={r.amount} currency={r.currency} />
                      </b>{" "}
                      {r.line_no === null
                        ? c.returnRest
                        : gap
                          ? c.returnGap(r.line_no)
                          : c.returnLine(r.line_no)}
                    </>
                  )}
                  <span className="block text-muted-foreground">
                    {formatDate(r.returned_on, locale)} ·{" "}
                    {r.bank_ref && (
                      <>
                        <bdi dir="ltr">{r.bank_ref}</bdi> ·{" "}
                      </>
                    )}
                    <bdi>{r.reason}</bdi>
                  </span>
                </p>
                <StateChip
                  className="text-caption"
                  tone={
                    r.state === "proposed"
                      ? "warning"
                      : r.state === "confirmed"
                        ? "success"
                        : "neutral"
                  }
                >
                  {(gap ? c.shortState : c.returnState)[r.state]}
                </StateChip>
              </div>
              {r.state === "proposed" && r.mine && (
                <p className="text-muted-foreground">{c.returnMine}</p>
              )}
              {r.state === "proposed" && !r.mine && can && (
                <div className="flex flex-wrap gap-2">
                  {later ? (
                    <p className="w-full leading-7">{c.returnLater}</p>
                  ) : (
                    <ReasonStep
                      button={gap ? c.shortYes : c.returnYes}
                      yes={gap ? c.shortYes : c.returnYes}
                      label={gap ? c.shortWhy : c.returnWhy}
                      busy={yes.busy}
                      refused={yes.refused}
                      hook="return-yes"
                      onSend={decide(r, true, yes)}
                    />
                  )}
                  <ReasonStep
                    button={gap ? c.shortNo : c.returnNo}
                    yes={gap ? c.shortNo : c.returnNo}
                    label={gap ? c.shortWhy : c.returnWhy}
                    busy={no.busy}
                    refused={no.refused}
                    hook="return-no"
                    onSend={decide(r, false, no)}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const WAITS: Partial<Record<NextAction, "prepare" | "approve" | "confirm">> = {
  wait_submit: "prepare",
  settings_changed: "prepare",
  wait_authorise: "approve",
  wait_record: "approve",
  wait_remainder: "approve",
  wait_confirm: "confirm",
  wait_return: "confirm",
  wait_shortfall: "confirm",
};
/** ما يعمله القارئ نفسه الآن: بطاقةٌ بلون الخطوة، لا بلون الانتظار. */
const MINE: NextAction[] = [
  "refresh",
  "submit",
  "send_back",
  "authorise",
  "recheck",
  "record",
  "record_for",
  "confirm",
  "decide_return",
  "decide_shortfall",
  "accept",
  "shortfall",
  "child_left",
  "remainder",
];

/** قيل إن المال لم يخرج: من قاله ومتى ولماذا، ثم جوابان. «خرج» يفتح التسجيل، و«لم يخرج» يعيد الاعتماد. */
function Recheck({
  screen,
  onDone,
  onAgain,
}: {
  screen: BatchScreen;
  onDone: Settled;
  onAgain: () => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const [left, setLeft] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const said = screen.not_sent;
  const again = screen.can.authorise && !screen.why.authorise && screen.changed === 0;
  useEffect(() => {
    if (left) form.current?.querySelector("input")?.focus();
  }, [left]);
  return (
    <div className="mt-3 space-y-4">
      {said && (
        <p className="border-s-2 border-border ps-3 text-small leading-7" data-not-sent>
          {c.notSentBy(
            isolate(said.mine ? c.by.you : (said.who ?? c.by.staff)),
            formatDate(said.at, locale),
          )}
          {said.reason && (
            <span className="block text-muted-foreground">
              <bdi>{said.reason}</bdi>
            </span>
          )}
        </p>
      )}
      {!left && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="h-auto min-h-11 whitespace-normal"
            data-money-left
            onClick={() => setLeft(true)}
          >
            {c.recheckYes}
          </Button>
          {again && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal"
              data-authorise-again
              onClick={onAgain}
            >
              {c.recheckNo}
            </Button>
          )}
        </div>
      )}
      {!again && screen.changed > 0 && (
        <p className="max-w-3xl text-small leading-7">{c.recheckChanged}</p>
      )}
      {left && (
        <div ref={form}>
          <RecordForm mayHaveLeft screen={screen} onDone={onDone} />
        </div>
      )}
    </div>
  );
}

function NextCard({
  screen,
  headingRef,
  onDone,
  onOpen,
}: {
  screen: BatchScreen;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onDone: Settled;
  onOpen: (id: string, note: string) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const [ask, setAsk] = useState(false);
  const b = screen.batch;
  const next = nextAction(screen);
  const text: { title: string; text: string } = x.next[next.action];
  const hash = b.hash ?? "";
  const total = formatMoneyExact(b.total ?? 0, b.currency, locale);
  const waits = WAITS[next.action];
  const names = waits && screen.named ? screen.named[waits] : [];
  // «لست من المسمّين» لا يُقال لمن يقرأ فقط: يكفيه من ينتظره التحويل.
  const why =
    next.why && next.why !== "not_named" && next.why !== "settings_changed"
      ? refusalText(codes, next.why)
      : null;
  const act = next.action;
  const mine = MINE.includes(act);
  const gap = act === "remainder" ? gapOf(screen) : null;
  // أُكّد كلّ صفّ وبقي لأسرةٍ مبلغٌ زاد لها: يُنتظر تسليمه، ومن لا تُوصل إليه أسرتُه يُعاد باقيه.
  const rest =
    act === "wait_handover" && screen.can.propose_return && screen.account?.open_rows === 0
      ? gapOf(screen)
      : null;
  const waiting = screen.lines.filter((l) => l.row && keptFor(l.row)).length;
  return (
    <section
      aria-labelledby="transfer-next"
      data-transfer-next={act}
      className={cn(
        "rounded-3xl border p-5 sm:p-6",
        mine ? "border-2 border-primary/50 bg-primary/5" : "border-border",
      )}
    >
      {mine && <p className="text-caption font-semibold text-primary">{c.nextTitle}</p>}
      <h4
        id="transfer-next"
        ref={headingRef}
        tabIndex={-1}
        className="text-h3 font-bold focus-visible:outline-none"
      >
        {text.title}
      </h4>
      {text.text && <p className="mt-2 max-w-3xl text-body leading-8">{text.text}</p>}
      {next.count !== undefined && (
        <p className="mt-1 text-body font-semibold">
          {act === "refresh" || act === "send_back"
            ? c.changedCount(next.count)
            : act === "confirm" || act === "wait_confirm"
              ? c.waitCount(next.count)
              : act === "wait_handover"
                ? c.leftCount(next.count)
                : null}
        </p>
      )}
      {act === "closed" && (
        <p className="max-w-3xl text-body leading-8">
          {waiting > 0 ? (
            <>
              <b>{c.waitingFamily(waiting)}.</b> {c.closedKept}
            </>
          ) : (
            c.closedRest
          )}
        </p>
      )}
      {act === "confirm" && rateGap(screen) && (
        <p className="mt-1 max-w-3xl text-small leading-7" data-rate-gap>
          {x.arrived.gap}: <RateGap screen={screen} />
        </p>
      )}
      {gap && (
        <p className="mt-1 text-title font-bold">
          <Cash {...gap} />
        </p>
      )}
      {(act === "accept" || act === "wait_accept") && (
        <ArrivedCheck screen={screen} onDone={onDone} />
      )}
      {why && (
        <p className="mt-2 max-w-3xl text-small leading-7">
          {why.what} {why.next}
        </p>
      )}
      {waits && act !== "settings_changed" && (
        <p className="mt-2 text-small text-muted-foreground">
          {names.length > 0 ? (
            <>
              {c.waitFor[waits]}:{" "}
              {names.map((n, i) => (
                <span key={n}>
                  {i > 0 && (locale === "ar" ? "، " : ", ")}
                  <Signature value={n} />
                </span>
              ))}
            </>
          ) : (
            c.waitTeam
          )}
        </p>
      )}

      <div className="mt-4 space-y-3 empty:hidden">
        <RefusalNote refused={refused} />
        {act === "refresh" && (
          <Button
            size="lg"
            disabled={busy}
            className="w-full sm:w-auto"
            onClick={() =>
              void send(() =>
                prepareTransfer({
                  data: { country: b.country, org: b.org_id, currency: b.currency, month: b.month },
                }),
              ).then((done) => {
                if (!done) return;
                return done.batch && done.batch !== b.id
                  ? onOpen(done.batch, x.next.refresh.done)
                  : onDone(x.next.refresh.done);
              })
            }
          >
            {busy ? c.wait : x.next.refresh.button}
          </Button>
        )}
        {act === "submit" && (
          <Button
            size="lg"
            disabled={busy}
            className="w-full sm:w-auto"
            onClick={() =>
              void send(() => submitTransfer({ data: { id: b.id, hash } })).then(
                (done) => done && onDone(x.next.submit.done),
              )
            }
          >
            {busy ? c.wait : x.next.submit.button}
          </Button>
        )}
        {act === "authorise" && (
          <Button size="lg" className="w-full sm:w-auto" onClick={() => setAsk(true)}>
            {x.next.authorise.button}
          </Button>
        )}
      </div>
      {fixing(screen).length > 0 && (
        <div className="mt-4">
          <StepsBack main steps={fixing(screen)} screen={screen} onDone={onDone} />
        </div>
      )}
      {act === "record" && <RecordForm screen={screen} onDone={onDone} />}
      {act === "recheck" && (
        <Recheck screen={screen} onDone={onDone} onAgain={() => setAsk(true)} />
      )}
      {act === "record_for" && (
        <>
          <RecordForm mayHaveLeft screen={screen} onDone={onDone} />
          {screen.can.not_sent && (
            <div className="mt-5 space-y-2 border-t border-border pt-4">
              <p className="text-small font-semibold">{c.recordForNot}</p>
              <StepsBack steps={["not_sent"]} screen={screen} onDone={onDone} />
            </div>
          )}
        </>
      )}
      {act === "shortfall" && <ShortfallCard screen={screen} onDone={onDone} />}
      {rest && (
        <div className="mt-4 space-y-1">
          <p className="text-small">{x.unreachable}</p>
          <ReturnForm
            quiet
            target={{ batch: b.id }}
            currency={rest.currency}
            amount={rest.amount}
            button={c.restBack}
            lead={c.recordRestLead(formatMoneyExact(rest.amount, rest.currency, locale))}
            onDone={onDone}
          />
        </div>
      )}
      {gap && (
        <div className="mt-4">
          <ReturnForm
            target={{ batch: b.id }}
            currency={gap.currency}
            amount={gap.amount}
            lead={c.recordRestLead(formatMoneyExact(gap.amount, gap.currency, locale))}
            onDone={onDone}
          />
        </div>
      )}

      <AlertDialog open={ask} onOpenChange={(v) => !busy && setAsk(v)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-h3 leading-9">
              {c.askTitle(isolate(total), isolate(b.org))}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <ol className="list-decimal space-y-2 ps-6 text-start text-body leading-8 text-foreground">
                <li className="font-bold">{c.askLocks}</li>
                <li>{c.askThen}</li>
                <li>{c.askLast}</li>
              </ol>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <RefusalNote refused={refused} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{c.askNo}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="h-auto min-h-11 whitespace-normal"
              onClick={(e) => {
                e.preventDefault(); // لا يُغلق قبل جواب الخادم، فالرفض يُقرأ هنا
                void send(() => authoriseTransfer({ data: { id: b.id, hash } })).then((done) => {
                  if (!done) return;
                  setAsk(false);
                  return onDone(x.next.authorise.done);
                });
              }}
            >
              {busy ? c.wait : c.askYes}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

const backSteps = ({ can }: BatchScreen): StepBack[] => [
  ...(can.return ? (["return"] as const) : []),
  ...(can.not_sent ? (["not_sent"] as const) : []),
  ...(can.cancel ? (["cancel"] as const) : []),
];
/** حين تكون العودة هي الخطوة التالية نفسها يكون زرّها في بطاقتها، لا تحت «خيارات أخرى». */
const fixing = (s: BatchScreen): StepBack[] =>
  ["send_back", "settings_changed"].includes(nextAction(s).action) ? backSteps(s) : [];

/** إعادةٌ وإلغاءٌ و«لم يُحوَّل»: كلٌّ بسببٍ مكتوب. */
function StepsBack({
  steps,
  main = false,
  screen,
  onDone,
}: {
  steps: StepBack[];
  /** حين تكون هي الخطوة التالية: زرٌّ ممتلئ لا إطار. */
  main?: boolean;
  screen: BatchScreen;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const { busy, refused, send } = useSend();
  return (
    <div className="flex flex-wrap gap-2">
      {steps.map((to) => (
        <ReasonStep
          key={to}
          main={main}
          button={c.backStep[to].button}
          lead={c.backStep[to].lead}
          yes={c.backStep[to].yes}
          danger={to === "cancel"}
          busy={busy}
          refused={refused}
          hook={to}
          onSend={async (reason) => {
            const done = await send(() =>
              stepTransferBack({ data: { id: screen.batch.id, to, reason } }),
            );
            if (done) await onDone(c.backStep[to].done);
            return done !== null;
          }}
        />
      ))}
    </div>
  );
}

function OtherSteps({ screen, onDone }: { screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const [open, setOpen] = useState(false);
  // «لم يُحوَّل» في بطاقة من يسجّل عن غيره.
  const steps = backSteps(screen).filter(
    (to) => to !== "not_sent" || nextAction(screen).action !== "record_for",
  );
  if (steps.length === 0 || fixing(screen).length > 0) return null;
  return (
    <Fold title={c.more} open={open} onOpen={setOpen} hook="more">
      {() => <StepsBack steps={steps} screen={screen} onDone={onDone} />}
    </Fold>
  );
}

const BatchLog = lazy(() => import("@/components/admin/transfers/BatchLog"));
/** كلّ خطوةٍ في هذا التحويل بترتيبها: من ومتى وبكم ولماذا. لا يُقرأ حتى يُفتح. */
function Log({ id }: { id: string }) {
  const c = useCopy(TRANSFERS_COPY);
  const [open, setOpen] = useState(false);
  return (
    <Fold title={c.logTitle} open={open} onOpen={setOpen} hook="log">
      {() => (
        <Suspense fallback={<PanelSkeleton />}>
          <BatchLog id={id} />
        </Suspense>
      )}
    </Fold>
  );
}

export function BatchDetail({
  id,
  first,
  onBack,
  onOpen,
}: {
  id: string;
  /** ما تمّ قبل فتحها («جُهّز التحويل…»)، يُعلن مرّةً هنا. */
  first?: string | undefined;
  onBack: () => void;
  onOpen: (id: string, note: string) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["transfer-batch", id],
    queryFn: () => getTransferBatch({ data: { id } }),
    staleTime: 0,
  });
  const [note, setNote] = useState(first ?? "");
  const title = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const res = q.data;
  const ready = res?.ok === true;
  useEffect(() => {
    if (ready) title.current?.focus();
  }, [ready]);

  const settled: Settled = async (text, opts) => {
    setNote("");
    await q.refetch();
    void client.invalidateQueries({ queryKey: ["transfers"] });
    setNote(text);
    // الصفّ المؤكَّد يخرج من مجموعته: التالي يأخذ التركيز، فلا يضيع مكان من يؤكّد عشرين.
    focusSoon(
      () =>
        (opts?.row
          ? box.current?.querySelector<HTMLElement>('[data-lines="mine"] [data-open-slip]')
          : null) ?? next.current,
    );
  };

  const back = (
    <Button
      type="button"
      variant="link"
      className="min-w-11 px-0"
      onClick={onBack}
      data-transfer-back
    >
      <DirIcon sense="back" kind="arrow" aria-hidden="true" />
      {c.back}
    </Button>
  );
  if (q.isPending)
    return (
      <div className="space-y-4">
        {back}
        <PanelSkeleton shape="block" />
      </div>
    );
  if (!res?.ok)
    return (
      <div className="space-y-4">
        {back}
        <RefusalNote refused={res ? refusedBy(res) : { code: "failed", more: {} }} />
        <Button variant="outline" onClick={() => void q.refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  const screen = res.data;
  const b = screen.batch;
  const sent = b.status === "recorded";
  const confirming = nextAction(screen).action === "confirm";
  return (
    <div ref={box} className="space-y-6" data-transfer-batch={b.status}>
      <header>
        {back}
        <h3
          ref={title}
          tabIndex={-1}
          className="mt-1 text-h2 font-bold leading-snug focus-visible:outline-none"
        >
          {c.batchTitle(monthLabel(b.month, locale), isolate(b.org))}
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted-foreground">
          <bdi dir="ltr">{b.batch_no}</bdi>
          <span>{countLines(c, screen.lines.length, childrenIn(screen.lines, screen.refs))}</span>
          <Cash
            amount={b.total ?? 0}
            currency={b.currency}
            className="text-body font-bold text-foreground"
          />
          <StateChip
            className="text-caption"
            tone={b.closed_at ? "success" : b.status === "cancelled" ? "neutral" : "info"}
          >
            {b.closed_at ? c.closed : c.status[b.status]}
          </StateChip>
        </p>
      </header>
      <BatchSteps screen={screen} />
      <DoneNote>{note}</DoneNote>
      <NextCard screen={screen} headingRef={next} onDone={settled} onOpen={onOpen} />
      {b.cancel_reason && (
        <p className="text-small">
          {c.reason}: <Name>{b.cancel_reason}</Name>
        </p>
      )}
      <OtherSteps screen={screen} onDone={settled} />
      <Returns screen={screen} onDone={settled} />
      {sent ? (
        // من يؤكّد يجد الإيصالات تحت خطوته مباشرة، ثم الحساب.
        <>
          {!confirming && <AtOrg screen={screen} />}
          <BatchLines screen={screen} onDone={settled} />
          {confirming && <AtOrg screen={screen} />}
          <Sums screen={screen} />
          <Excluded screen={screen} />
          {screen.named && <Log id={b.id} />}
        </>
      ) : (
        <>
          <Sums screen={screen} />
          <Excluded screen={screen} />
          <BatchLines screen={screen} onDone={settled} />
          {screen.named && <Log id={b.id} />}
        </>
      )}
    </div>
  );
}
