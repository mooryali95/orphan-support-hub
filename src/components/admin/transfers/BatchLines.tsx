import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { countLines, TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { HoldForm, type HoldTarget } from "@/components/admin/transfers/HoldForm";
import { Cash, Field, RefusalNote, Signature } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { SETTLE_COPY } from "@/components/admin/transfers/settle.copy";
import { ShortfallStep } from "@/components/admin/transfers/ShortfallStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { Name } from "@/components/kit/Name";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { formatCount, formatDate, formatMoneyExact, isolate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import {
  childrenIn,
  lastHanded,
  nextAction,
  readMoney,
  riyadhToday,
  type BatchLine,
  type BatchScreen,
} from "@/lib/transfers";
import {
  acceptFamilyWait,
  confirmTransferDelivery,
  openTransferSlip,
  proposeTransferReturn,
  refuseTransferSlip,
} from "@/lib/transfers.functions";

/** تمّت خطوةٌ على صفّ: تُقرأ الشاشة من جديد، ويُعلن ما تمّ، وينتقل التركيز إلى الصفّ التالي. */
export type Settled = (text: string, opts?: { row?: string }) => Promise<void>;
export const RestSteps = lazy(() => import("@/components/admin/transfers/RestSteps"));
const PAGE = 20;
const SLIP_LINK_MS = 50_000;

/** سُجّل أن المال عاد: يومه ورقمه في كشف البنك، ومبلغه حين يكون نصيب طفل. */
export function ReturnForm({
  target,
  currency,
  amount,
  button,
  lead,
  quiet = false,
  onDone,
}: {
  target: { row: string } | { batch: string };
  currency: string;
  /** للصفّ: ما يُملأ به الحقل. ولباقي التحويل: ما قاله السطر الذي فوقه. */
  amount: number;
  button?: string;
  lead?: string;
  /** في كلّ صفّ: رابطٌ هادئ، فلا تتكرّر عشرون زرّاً بحجم الخطوة التالية. */
  quiet?: boolean;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const { busy, refused, send, setRefused } = useSend();
  const today = riyadhToday();
  const [day, setDay] = useState(today);
  const [ref, setRef] = useState("");
  const [sum, setSum] = useState(String(amount));
  const one = "row" in target;
  return (
    <ReasonStep
      quiet={quiet}
      button={button ?? c.recordReturn}
      lead={lead ?? c.recordReturnLead}
      yes={c.recordReturn}
      busy={busy}
      refused={refused}
      hook="return"
      onSend={async (reason) => {
        const typed = one ? readMoney(sum, currency) : null;
        if (one && !typed) {
          setRefused({ code: "bad_amount", more: {} });
          return false;
        }
        const done = await send(() =>
          proposeTransferReturn({
            data:
              one && typed
                ? { row: target.row, amount: typed, on: day, bankRef: ref, reason }
                : {
                    batch: (target as { batch: string }).batch,
                    seen: amount,
                    on: day,
                    bankRef: ref,
                    reason,
                  },
          }),
        );
        if (done) await onDone(c.returnSaved);
        return done !== null;
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {one && (
          <Field label={c.returnAmount(currency)}>
            {(p) => (
              <Input
                {...p}
                className="mt-1"
                inputMode="decimal"
                dir="ltr"
                value={sum}
                onChange={(e) => setSum(e.target.value)}
              />
            )}
          </Field>
        )}
        <Field label={c.returnDay}>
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
        <Field label={c.returnRef}>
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
      </div>
    </ReasonStep>
  );
}

/**
 * الإيصال تحت صفّه: صورةٌ تُقرأ هنا، أو ملفٌّ في نافذة. التأكيد لا يظهر قبل أن يُرى، ولا على صفٍّ أُكّد أو ينقصه
 * شيء: يُقال ما ينقصه.
 */
function Slip({
  line,
  part,
  parts = [],
  can,
  onDone,
  onClose,
}: {
  line: BatchLine;
  /** إيصالُ تسليمٍ سبق الأخير: يُقرأ وحده، ولا يُؤكَّد من هنا. */
  part?: Part | undefined;
  parts?: Part[] | undefined;
  /** ينتظر تأكيد القارئ الآن. */
  can: boolean;
  onDone: Settled;
  onClose: () => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const row = line.row;
  const open = useSend();
  const confirm = useSend();
  const refuse = useSend();
  const [slip, setSlip] = useState<{ url: string; pdf: boolean } | null>(null);
  // رابط الإيصال يعيش دقيقة: بعدها يُطلب غيره، ولا يُترك زرٌّ يفتح صفحة خطأ.
  const [old, setOld] = useState(false);
  const [seen, setSeen] = useState(false);
  const [broken, setBroken] = useState(false);
  const asked = useRef(false);
  const load = () =>
    void open
      .send(() =>
        openTransferSlip({ data: { row: row?.id ?? "", ...(part && { part: part.id }) } }),
      )
      .then((s) => {
        setBroken(false);
        if (!s) return;
        setSlip(s);
        setOld(false);
      });
  useEffect(() => {
    if (asked.current) return; // كلّ فتحٍ مسجَّل، فلا يُفتح مرّتين
    asked.current = true;
    load();
  });
  useEffect(() => {
    if (!slip) return;
    const t = setTimeout(() => setOld(true), SLIP_LINK_MS);
    return () => clearTimeout(t);
  }, [slip]);
  if (!row) return null;
  // الإيصال يشهد لتسليمه وحده: مبلغُه ويومُه، لا مجموعُ ما سُلّم.
  const of = part ?? {
    handed_on: row.handed_on,
    amount: row.handed_amount === null ? null : lastHanded(row.handed_amount, parts),
    currency: row.handed_currency,
  };
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4" data-slip>
      <p className="text-small font-bold">
        {c.slipOf(line.child)}
        {of.handed_on && of.amount !== null && of.currency && (
          <span className="block font-normal">
            {c.handedOn(
              formatDate(of.handed_on, locale),
              formatMoneyExact(of.amount, of.currency, locale),
            )}
            {row.due !== null && parts.length === 0 && (
              <>
                {" · "}
                {c.dueIs(formatMoneyExact(row.due, of.currency, locale))}
              </>
            )}
          </span>
        )}
      </p>
      {open.busy && <p className="text-small text-muted-foreground">{c.wait}</p>}
      <RefusalNote refused={open.refused} />
      {slip && !slip.pdf && !broken && (
        <img
          src={slip.url}
          alt={c.slipOf(line.child)}
          className="max-h-[60vh] w-auto max-w-full rounded-xl border border-border bg-background"
          onLoad={() => setSeen(true)}
          onError={() => setBroken(true)}
        />
      )}
      {broken && (
        <p role="alert" className="text-small leading-7">
          {c.slipFailed}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {slip && !old && (
          <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
            <a
              href={slip.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setSeen(true)}
            >
              {slip.pdf ? c.slipPdf : c.slipFull}
            </a>
          </Button>
        )}
        {(broken || open.refused || old) && (
          <Button type="button" variant="outline" disabled={open.busy} onClick={load}>
            {old && !broken ? c.slipAgain : c.retry}
          </Button>
        )}
      </div>
      <RefusalNote refused={confirm.refused} />
      {!can && !part && (row.short || row.step === "accept") && (
        <p className="text-small leading-7">{row.short ? c.shortBy : c.confirmLater}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {can && (
          <Button
            type="button"
            disabled={!seen || confirm.busy}
            data-confirm
            onClick={() =>
              void confirm
                .send(() =>
                  confirmTransferDelivery({
                    data: {
                      row: row.id,
                      ...(row.handed_amount !== null &&
                        row.handed_on && {
                          seen: { amount: row.handed_amount, on: row.handed_on },
                        }),
                    },
                  }),
                )
                .then((done) => {
                  if (!done) return;
                  const text = c.confirmed(line.child);
                  return onDone(done.closed ? `${text} ${c.allClosed}` : text, { row: row.id });
                })
            }
          >
            {confirm.busy ? c.wait : seen ? c.confirm : c.confirmFirst}
          </Button>
        )}
        {can && seen && (
          <ReasonStep
            button={c.refuseSlip}
            lead={c.refuseSlipLead}
            yes={c.refuseSlip}
            label={c.refuseSlipWhy}
            busy={refuse.busy}
            refused={refuse.refused}
            hook="refuse-slip"
            onSend={async (reason) => {
              const done = await refuse.send(() =>
                refuseTransferSlip({ data: { row: row.id, reason } }),
              );
              if (done) await onDone(c.refuseSlipDone(line.child), { row: row.id });
              return done !== null;
            }}
          />
        )}
        <Button type="button" variant="ghost" onClick={onClose}>
          {c.closeSlip}
        </Button>
      </div>
    </div>
  );
}

type Part = NonNullable<BatchScreen["parts"]>[string][number];

function stateOf(line: BatchLine): {
  key:
    "todo" | "handed" | "problem" | "delivered" | "waiting_family" | "returned" | "return_pending";
  tone: ChipTone;
} | null {
  const r = line.row;
  if (!r) return null;
  // رُدّت صورته: ينتظر أن تسجّل الجهة غيرها، ولو سُلّم له بعضُه من قبل.
  if (r.step === "photo") return { key: "todo", tone: "warning" };
  if (r.status === "delivered") return { key: "delivered", tone: "success" };
  if (r.status === "returned") return { key: "returned", tone: "neutral" };
  if (r.return_pending) return { key: "return_pending", tone: "warning" };
  if (r.handed_on) return { key: "handed", tone: "info" };
  if (r.status === "waiting_family") return { key: "waiting_family", tone: "warning" };
  if (r.problem) return { key: "problem", tone: "danger" };
  return { key: "todo", tone: "neutral" };
}

function LineItem({
  line,
  screen,
  onDone,
}: {
  line: BatchLine;
  screen: BatchScreen;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const x = useCopy(SETTLE_COPY);
  /** إيصال آخر تسليم، أو رقم تسليمٍ سبقه. */
  const [slip, setSlip] = useState<"last" | string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const wait = useSend();
  const { batch: b, can } = screen;
  const ref = screen.refs[line.id];
  const r = line.row;
  const parts = (r && screen.parts?.[r.id]) ?? [];
  const state = stateOf(line);
  const canConfirm = can.confirm && !screen.why.confirm;
  const slipWaits = canConfirm && r?.step === "check";
  // نصيبٌ لم يُسلَّم منه شيء: يُسجَّل عائداً في أيّ خطوةٍ له فيها مبلغ، إلا إيصالاً رُدّت صورته. وما
  // عاد ناقصاً يُسجَّل باقيه من بطاقة التحويل، والخادم يرفضه على السطر.
  const canReturn =
    can.propose_return &&
    r?.handed_on === null &&
    r.status !== "returned" &&
    !["photo", "decide"].includes(r.step) &&
    (r.ask ?? 0) > 0;
  // حين تكون الخطوة التالية نفسها تكون في بطاقتها.
  const inCard =
    nextAction(screen).action === "shortfall" && (r?.step === "gap" || r?.step === "empty");
  const before = b.status === "draft" || b.status === "submitted";
  const holds: HoldTarget[] = [];
  if (before && ref?.orphan)
    holds.push({ scope: "child", id: ref.orphan, text: c.holdChild(line.child) });
  if (before && ref?.payment)
    holds.push({ scope: "payment", id: ref.payment, text: c.holdPayment });
  if (before && ref?.guest) holds.push({ scope: "guest", id: ref.guest, text: c.holdPayment });

  // بعد وصول المال: نصيب الطفل ممّا وصل هو ما يُقارن به إيصاله، لا ما خرج من البنك.
  const share =
    r && r.due !== null && b.received_currency
      ? { amount: r.due, currency: b.received_currency }
      : { amount: line.sent, currency: b.currency };
  const odd = line.refunded > 0 || line.resent || (b.fee_policy === "deducted" && line.fee > 0);
  return (
    <li className="flex flex-col gap-3 p-4" data-transfer-line={line.line_no} data-row={r?.id}>
      <div>
        <p className="flex items-baseline justify-between gap-4 text-body font-bold">
          <Name>{line.child}</Name>
          <Cash {...share} />
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-caption leading-6 text-muted-foreground">
            {c.line(formatCount(line.line_no, locale))}
            {" · "}
            {monthLabel(line.month, locale)}
            {ref?.code && (
              <>
                {" · "}
                <bdi dir="ltr">{ref.code}</bdi>
              </>
            )}
            {share.amount !== line.sent && (
              <>
                {" · "}
                {c.sentPart(formatMoneyExact(line.sent, b.currency, locale))}
              </>
            )}
          </p>
          {state && (
            <StateChip tone={state.tone} className="text-caption">
              {c.rowState[state.key]}
            </StateChip>
          )}
        </div>
      </div>

      {odd && (
        <p className="text-caption leading-6 text-muted-foreground">
          {c.paid} <Cash amount={line.paid} currency={b.currency} />
          {line.refunded > 0 && (
            <>
              {" · "}
              {c.refunded} <Cash amount={line.refunded} currency={b.currency} />
            </>
          )}
          {b.fee_policy === "deducted" && line.fee > 0 && (
            <>
              {" · "}
              {c.fee} <Cash amount={line.fee} currency={b.currency} />
            </>
          )}
          {line.resent && <span className="block">{c.resent}</span>}
        </p>
      )}
      {before && line.moved != null && (
        <p className="text-small leading-7" data-line-moved>
          {c.movedLine(line.moved || c.movedFromOld)}
          {line.moved_said && <> {c.movedLineSaid}</>}
        </p>
      )}

      {r?.handed_on && r.handed_amount !== null && r.handed_currency && !slip && (
        <p className="text-small leading-7">
          {c.handedOn(
            formatDate(r.handed_on, locale),
            formatMoneyExact(lastHanded(r.handed_amount, parts), r.handed_currency, locale),
          )}
          {parts.map((p) => (
            <span key={p.id} className="flex flex-wrap items-center gap-x-3" data-part>
              {x.part(
                formatDate(p.handed_on, locale),
                formatMoneyExact(p.amount, p.currency, locale),
              )}
              {can.confirm && (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto min-h-11 min-w-11 px-0 underline"
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setSlip(p.id);
                  }}
                >
                  {x.partSlip}
                </Button>
              )}
            </span>
          ))}
          {!!r.more && !r.rest && (
            <span className="block" data-more>
              {x.more(formatMoneyExact(r.more, r.handed_currency, locale))}
            </span>
          )}
          {r.short && r.due !== null && (
            <span className="block font-semibold">
              {c.dueIs(formatMoneyExact(r.due, r.handed_currency, locale))}. {c.shortBy}
            </span>
          )}
        </p>
      )}
      {r?.rest && !inCard && (
        <Suspense fallback={null}>
          <RestSteps line={line} screen={screen} onDone={onDone} />
        </Suspense>
      )}
      {r?.slip_refused && (
        <p className="text-small leading-7" data-slip-refused>
          {c.slipRefused(isolate(r.slip_refused))}
        </p>
      )}
      {ref?.confirmed_by && (
        <p className="text-caption leading-6 text-muted-foreground" data-confirmed-by>
          {c.confirmedBy} <Signature value={ref.confirmed_by} />
        </p>
      )}
      {r?.problem && !r.rest && r.status !== "delivered" && r.status !== "returned" && (
        <p className="text-small leading-7">
          {c.problem[r.problem]}
          {r.waiting_reason && (
            <span className="block text-muted-foreground">
              <bdi>{r.waiting_reason}</bdi>
            </span>
          )}
        </p>
      )}

      {!inCard && <ShortfallStep quiet line={line} screen={screen} onDone={onDone} />}

      {slip ? (
        <Slip
          line={line}
          part={parts.find((p) => p.id === slip)}
          parts={parts}
          can={slipWaits && slip === "last"}
          onDone={onDone}
          onClose={() => {
            const part = slip !== "last";
            setSlip(null);
            queueMicrotask(() =>
              (part && opener.current?.isConnected ? opener : button).current?.focus(),
            );
          }}
        />
      ) : (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden",
            !slipWaits && "-my-2",
          )}
        >
          {r?.slip && can.confirm && r.status !== "returned" && (
            <Button
              ref={button}
              type="button"
              variant={slipWaits ? "default" : "outline"}
              data-open-slip
              onClick={() => setSlip("last")}
            >
              {c.openSlip}
            </Button>
          )}
          {canConfirm && r?.step === "absent" && !r.rest && (
            <ReasonStep
              button={c.acceptWait}
              lead={c.acceptWaitLead}
              yes={c.acceptWait}
              busy={wait.busy}
              refused={wait.refused}
              hook="wait"
              onSend={async (reason) => {
                const done = await wait.send(() =>
                  acceptFamilyWait({ data: { row: r.id, reason } }),
                );
                if (done) await onDone(c.waited(line.child), { row: r.id });
                return done !== null;
              }}
            />
          )}
          {canReturn && r.ask !== null && (
            <ReturnForm
              quiet
              target={{ row: r.id }}
              currency={r.ask_currency}
              amount={r.ask}
              onDone={onDone}
            />
          )}
          {holds.length > 0 && (
            <HoldForm
              quiet
              button={c.hold}
              targets={holds}
              onDone={(n) => onDone(n > 0 ? c.heldSent(n) : c.held)}
            />
          )}
        </div>
      )}
    </li>
  );
}

function List({ lines, ...rest }: { lines: BatchLine[]; screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, PAGE);
  return (
    <>
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {shown.map((l) => (
          <LineItem key={l.id} line={l} {...rest} />
        ))}
      </ul>
      {!all && lines.length > PAGE && (
        <Button type="button" variant="outline" onClick={() => setAll(true)}>
          {c.showAll(formatCount(lines.length, locale))}
        </Button>
      )}
    </>
  );
}

/**
 * سطور القائمة. من يؤكّد يرى أوّلاً ما ينتظره، فإذا أكّد صفّاً خرج من مجموعته وحلّ التالي محلّه؛
 * وغيره يرى القائمة واحدةً بترتيبها.
 */
export function BatchLines({ screen, onDone }: { screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const canConfirm = screen.can.confirm && !screen.why.confirm;
  const mine = screen.lines.filter(
    (l) => canConfirm && (l.row?.step === "check" || l.row?.step === "absent"),
  );
  // ومن غادر يأتي سطرُه أوّلاً عند من يسجّل ما عاد من نصيبه.
  const late = (l: BatchLine) => Number(screen.can.propose_return && l.row?.step === "left");
  const rest = screen.lines.filter((l) => !mine.includes(l)).sort((p, q) => late(q) - late(p));
  const kids = childrenIn(rest, screen.refs);
  if (screen.lines.length === 0) return null;
  return (
    <div className="space-y-6">
      {mine.length > 0 && (
        <section className="space-y-3" data-lines="mine">
          <h4 className="text-title font-bold">{c.toConfirm(mine.length)}</h4>
          <List lines={mine} screen={screen} onDone={onDone} />
        </section>
      )}
      {rest.length > 0 && (
        <section className="space-y-3" data-lines="rest">
          <h4 className="text-title font-bold">
            {(mine.length > 0 ? c.others : c.linesTitle)(countLines(c, rest.length, kids))}
          </h4>
          <List lines={rest} screen={screen} onDone={onDone} />
        </section>
      )}
    </div>
  );
}

/** ما بقي خارج القائمة: للمدير بسببه، ولفريق الدولة اسمه وشهره. */
export function Excluded({ screen }: { screen: BatchScreen }) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const locale = useLocale();
  const [open, setOpen] = useState(screen.excluded.length <= 5);
  if (screen.excluded.length === 0) return null;
  const known = screen.excluded.some((e) => e.code);
  return (
    <section data-transfer-excluded>
      <details
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
        className="rounded-2xl border border-border p-4"
      >
        <summary className="flex min-h-11 cursor-pointer items-center text-body font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {c.excludedTitle(screen.excluded.length)}
        </summary>
        {open && (
          <>
            {!known && <p className="mt-2 text-small text-muted-foreground">{c.excludedTeam}</p>}
            <ul className="mt-2 divide-y divide-border">
              {screen.excluded.map((e, i) => (
                <li key={i} className="py-3 text-small leading-7">
                  <span className="flex flex-wrap justify-between gap-x-4">
                    <span>
                      <b>
                        <Name>{e.child}</Name>
                      </b>{" "}
                      <span className="text-muted-foreground">{monthLabel(e.month, locale)}</span>
                    </span>
                    {typeof e.paid === "number" && (
                      <Cash amount={e.paid} currency={screen.batch.currency} />
                    )}
                  </span>
                  {e.code && (
                    <span className="block">
                      {codes.hold[e.code] ?? codes.hold.review}
                      {e.note && (
                        <span className="text-muted-foreground">
                          {" · "}
                          <bdi>{e.note}</bdi>
                        </span>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </section>
  );
}
