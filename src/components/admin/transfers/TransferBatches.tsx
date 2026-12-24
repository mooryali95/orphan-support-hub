import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Cash, DoneNote, Field, Fold, RefusalNote } from "@/components/admin/transfers/parts";
import { TEAM_TRANSFERS_COPY } from "@/components/admin/transfers/TeamTransfers.copy";
import { focusSoon, refusedBy, SELECT, useSend } from "@/components/admin/transfers/use-transfer";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { countryName } from "@/lib/countries";
import { useDemo } from "@/lib/demo-mode";
import { getFocusCountries } from "@/lib/focus-countries.functions";
import { formatCount, formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import {
  heldCountry,
  HOLD_CODES,
  movedCount,
  recentMonths,
  riyadhToday,
  setupNeeds,
  type BatchSummary,
  type Coverage,
  type SetupState,
  type SetupStep,
  type TransferBoard,
  type TransferOrg,
  type Turn,
} from "@/lib/transfers";
import { getTransferBoard, getTransferTurns, prepareTransfer } from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

// ما لا يُرى عند الفتح في قطعه: التحويل الواحد، واللوحات الثلاث المطويّة.
const BatchDetail = lazy(() =>
  import("@/components/admin/transfers/BatchDetail").then((m) => ({ default: m.BatchDetail })),
);
const SettlementImport = lazy(() =>
  import("@/components/admin/transfers/SettlementImport").then((m) => ({
    default: m.SettlementImport,
  })),
);
const TransferHolds = lazy(() =>
  import("@/components/admin/transfers/TransferHolds").then((m) => ({ default: m.TransferHolds })),
);
const TransferExport = lazy(() => import("@/components/admin/transfers/TransferExport"));
const TransferSettings = lazy(() =>
  import("@/components/admin/transfers/TransferSettings").then((m) => ({
    default: m.TransferSettings,
  })),
);
const Later = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<PanelSkeleton shape="block" />}>{children}</Suspense>
);

/**
 * تحويل الكفالات إلى الجهات الميدانية: ما ينتظر القارئ أوّلاً عبر دوله كلّها، ثم دولةٌ واحدة: ما يلزم
 * قبل أوّل تحويل، وجهاتها وما جهز لكلٍّ منها، وتحويلاتها. الإدارة تفتحها من «التحويلات»، وفريق الدولة من
 * «بيانات الدولة» بدوله وحدها. كلّ حقٍّ تقرّره القاعدة.
 */
type Team = { code: string; role: string }[];
type Panel = "import" | "settings" | "holds";
type Opened = { id: string; note?: string };

const TONE: Record<BatchSummary["status"], ChipTone> = {
  draft: "neutral",
  submitted: "warning",
  authorised: "warning",
  recorded: "info",
  cancelled: "neutral",
};

/** خطوةٌ يفتحها زرّها. وما لا يستطيع أحدٌ أن يجيب عنه يُقرأ ولا يُفتح: وراءه رفضٌ لا باب. */
function TurnRow({ onOpen, children }: { onOpen: (() => void) | null; children: ReactNode }) {
  const row =
    "flex min-h-11 w-full items-center justify-between gap-4 rounded-2xl border-2 border-primary/50 bg-primary/5 p-4 text-start";
  if (!onOpen) return <div className={row}>{children}</div>;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        row,
        "transition-colors duration-(--duration-fast) hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      )}
    >
      {children}
    </button>
  );
}

function Turns({ turns, onOpen }: { turns: Turn[]; onOpen: (t: Turn) => void }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  return (
    <section data-transfer-turns>
      <h3 className="text-title font-bold">{c.turnsTitle}</h3>
      <ul className="mt-3 grid gap-3 lg:grid-cols-2">
        {turns.map((t) => (
          <li key={`${t.id}:${t.currency}:${t.turn}`} data-turn={t.turn}>
            <TurnRow onOpen={t.turn === "moved_nobody" ? null : () => onOpen(t)}>
              <span className="min-w-0">
                <span className="block text-body font-bold">{c.turn[t.turn]}</span>
                <span className="block text-small leading-7">
                  {monthLabel(t.month, locale)} · <bdi>{t.org}</bdi>
                </span>
                <span className="block text-caption leading-6 text-muted-foreground">
                  {countryName(t.country, locale)}
                  {t.batch_no && (
                    <>
                      {" · "}
                      <bdi dir="ltr">{t.batch_no}</bdi>
                    </>
                  )}
                  {t.turn.startsWith("moved") && ` · ${c.payments(t.count)}`}
                  {t.turn === "confirm" && ` · ${c.handovers(t.count)}`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-body font-bold">
                {t.total !== null && <Cash amount={t.total} currency={t.currency} />}
                {t.turn !== "moved_nobody" && (
                  <DirIcon sense="forward" kind="arrow" aria-hidden="true" className="size-4" />
                )}
              </span>
            </TurnRow>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** ما يلزم قبل أوّل تحويل: أربع خطواتٍ بترتيبها، وواحدةٌ «الآن» معها زرّها. */
function Setup({
  need,
  admin,
  onPanel,
}: {
  need: SetupStep;
  admin: boolean;
  onPanel: (p: Panel) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const order = ["officer", "settings", "statement", "prepare"] as const;
  const at = order.indexOf(need === "settings_wait" ? "settings" : need);
  return (
    <section className="rounded-3xl border border-border p-5 sm:p-6" data-transfer-setup={need}>
      <h3 className="text-title font-bold">{c.setupTitle}</h3>
      <ol className="mt-4 space-y-4">
        {order.map((k, i) => (
          <li
            key={k}
            aria-current={i === at ? "step" : undefined}
            className={cn("flex items-start gap-3", i > at && "text-muted-foreground")}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full border text-caption font-bold",
                i < at && "border-primary bg-primary text-primary-foreground",
                i === at && "border-2 border-primary text-primary",
                i > at && "border-border",
              )}
            >
              {i < at ? <Check className="size-4" /> : i + 1}
            </span>
            <div className="min-w-0 text-small leading-7">
              <p className={cn("text-body", i === at && "font-bold")}>
                {c.setup[k].title}
                {i < at && <span className="text-muted-foreground"> · {c.setupDone}</span>}
              </p>
              {i === at && (
                <>
                  <p>{need === "settings_wait" ? c.setupWaiting : c.setup[k].text}</p>
                  {!admin && k !== "prepare" && k !== "statement" && (
                    <p className="font-semibold">{c.setupTeam}</p>
                  )}
                  {admin && k === "settings" && (
                    <Button className="mt-2" onClick={() => onPanel("settings")}>
                      {c.openSettings}
                    </Button>
                  )}
                  {k === "statement" && (
                    <Button className="mt-2" onClick={() => onPanel("import")}>
                      {c.openImport}
                    </Button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function OrgCard({
  org,
  country,
  coverage,
  open,
  onOpen,
}: {
  org: TransferOrg;
  country: string;
  coverage: Coverage[];
  /** قائمةٌ لم يخرج مالها بعد، لكلّ عملة: تُفتح ولا تُجهَّز ثانية. */
  open: BatchSummary[];
  onOpen: (o: Opened) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const months = recentMonths(riyadhToday(), 6).filter((m) => m >= org.start_month);
  const [month, setMonth] = useState(months[0] ?? org.start_month);
  return (
    <li className="space-y-4 rounded-3xl border border-border p-5" data-transfer-org={org.org_id}>
      <h4 className="text-title font-bold">
        <bdi>{org.org}</bdi>
      </h4>
      {coverage.length === 0 && <p className="text-small text-muted-foreground">{c.noPayments}</p>}
      {coverage.map((x) => {
        const doing = open.find((b) => b.currency === x.currency);
        const facts = [
          [c.coverage.ready, x.ready, x.sums?.ready],
          [c.coverage.open, x.open, x.sums?.open],
          [c.coverage.out, x.out, x.sums?.out],
          [c.coverage.sent, x.sent, x.sums?.sent],
        ] as const;
        const why = HOLD_CODES.filter((k) => (x.out_by_code?.[k] ?? 0) > 0);
        const ledger = (["before", "part"] as const).filter((k) => (x[k]?.count ?? 0) > 0);
        return (
          <div key={x.currency} className="space-y-3" data-coverage={x.currency}>
            <p className="text-caption text-muted-foreground">{c.inCurrency(x.currency)}</p>
            <dl className="grid grid-cols-2 gap-3 text-small sm:grid-cols-4">
              {facts.map(([k, n, sum]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className={cn("text-body", n > 0 ? "font-bold" : "text-muted-foreground")}>
                    {c.payments(n)}
                    {n > 0 && sum !== undefined && (
                      <span className="block text-small font-normal">
                        <Cash amount={sum} currency={x.currency} />
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {why.length > 0 && (
              <details className="text-small">
                <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {c.whyOut}
                </summary>
                <ul className="leading-7">
                  {why.map((k) => (
                    <li key={k}>
                      {codes.hold[k]}: {c.payments(x.out_by_code?.[k] ?? 0)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {ledger.length > 0 && (
              <div className="text-small leading-7 text-muted-foreground" data-coverage-ledger>
                <p>{c.inLedger}</p>
                <ul>
                  {ledger.map((k) => (
                    <li key={k}>
                      {c.coverage[k]}: {c.payments(x[k]!.count)} ·{" "}
                      <Cash amount={x[k]!.sum} currency={x.currency} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <RefusalNote refused={refused} />
            {doing ? (
              <Button
                variant="outline"
                className="h-auto min-h-11 whitespace-normal"
                onClick={() => onOpen({ id: doing.id })}
              >
                {c.openBatch(doing.batch_no)}
              </Button>
            ) : x.ready === 0 ? (
              x.out > 0 && (
                <p className="text-small text-muted-foreground">
                  {org.can_import ? c.nothingReady : c.nothingReadyTeam}
                </p>
              )
            ) : org.can_prepare ? (
              <div className="flex flex-wrap items-end gap-3">
                {months.length > 1 && (
                  <Field label={c.upTo} className="w-full sm:w-56">
                    {(p) => (
                      <select
                        {...p}
                        className={SELECT}
                        value={month}
                        onChange={(e) => setMonth(e.target.value)}
                      >
                        {months.map((m) => (
                          <option key={m} value={m}>
                            {monthLabel(m, locale)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                )}
                <Button
                  size="lg"
                  disabled={busy}
                  className="w-full sm:w-auto"
                  data-prepare
                  onClick={() =>
                    void send(() =>
                      prepareTransfer({
                        data: { country, org: org.org_id, currency: x.currency, month },
                      }),
                    ).then(
                      (done) =>
                        done &&
                        onOpen({ id: done.batch, note: c.prepared(isolateNo(done.batch_no)) }),
                    )
                  }
                >
                  {busy ? c.wait : c.prepare}
                </Button>
                <p className="w-full text-caption leading-6 text-muted-foreground">
                  {c.prepareNote(x.ready)}
                </p>
              </div>
            ) : (
              <p className="text-small text-muted-foreground">{c.prepareOther}</p>
            )}
          </div>
        );
      })}
    </li>
  );
}
const isolateNo = (no: string) => `\u2066${no}\u2069`;

function Batches({ rows, onOpen }: { rows: BatchSummary[]; onOpen: (o: Opened) => void }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <section className="space-y-3">
      <h3 className="text-title font-bold">{c.batchesTitle}</h3>
      {rows.length === 0 && <p className="text-small text-muted-foreground">{c.noBatches}</p>}
      <ul className="divide-y divide-border">
        {shown.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              data-open-batch={b.batch_no}
              onClick={() => onOpen({ id: b.id })}
              className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl py-3 text-start text-small hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="min-w-0">
                <span className="block text-body font-semibold">
                  {c.batchOf(monthLabel(b.month, locale), b.org)}
                </span>
                <span className="block text-caption leading-6 text-muted-foreground">
                  <bdi dir="ltr">{b.batch_no}</bdi> · {c.lines(b.lines)}
                  {b.status === "recorded" &&
                    !b.closed &&
                    ` · ${c.confirmedOf(b.delivered, b.lines)}`}
                  {b.days !== null && !b.closed && ` · ${c.dayCount(b.days)}`}
                </span>
                {(b.back.length > 0 || b.arrived_short) && (
                  <span className="block text-small leading-7" data-batch-back>
                    {[
                      ...b.back.map((x) =>
                        (x.kind === "return" ? c.rowBack : c.rowLost)(
                          formatMoneyExact(x.sum, x.currency, locale),
                        ),
                      ),
                      ...(b.arrived_short ? [c.rowShort] : []),
                    ].join(locale === "ar" ? "، " : ", ")}
                  </span>
                )}
                {b.waiting_family > 0 && (
                  <span className="block text-small leading-7" data-waiting-family>
                    {c.waitingFamily(b.waiting_family)}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-3">
                <StateChip className="text-caption" tone={b.closed ? "success" : TONE[b.status]}>
                  {b.closed ? c.closed : c.status[b.status]}
                </StateChip>
                {b.total !== null && (
                  <Cash amount={b.total} currency={b.currency} className="font-bold" />
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!all && rows.length > shown.length && (
        <Button variant="outline" onClick={() => setAll(true)}>
          {c.showAll(formatCount(rows.length, locale))}
        </Button>
      )}
    </section>
  );
}

function Board({
  board,
  setup,
  held,
  onHeld,
  onOpen,
  onChanged,
}: {
  board: TransferBoard;
  setup: SetupState;
  held: boolean;
  onHeld: () => void;
  onOpen: (o: Opened) => void;
  onChanged: () => void | Promise<void>;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const [panel, setPanel] = useState<Partial<Record<Panel, boolean>>>({});
  const [exporting, setExporting] = useState(false);
  const refs = {
    import: useRef<HTMLElement>(null),
    settings: useRef<HTMLElement>(null),
    holds: useRef<HTMLElement>(null),
  };
  const need = setupNeeds(board, setup);
  const moved = movedCount(board);
  const canImport = board.admin || board.orgs.some((o) => o.can_import);
  const show = (p: Panel) => {
    setPanel((v) => ({ ...v, [p]: true }));
    focusSoon(() => refs[p].current, "start");
  };
  useEffect(() => {
    if (!held) return;
    show("holds");
    onHeld();
  }, [held]);
  const fold = (p: Panel) => ({
    open: panel[p] === true,
    onOpen: (v: boolean) => setPanel((x) => ({ ...x, [p]: v })),
    summaryRef: refs[p],
    hook: p,
  });
  return (
    <div className="space-y-8" data-transfer-board={board.country}>
      {need && <Setup need={need} admin={board.admin} onPanel={show} />}
      {board.orgs.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-title font-bold">{c.orgsTitle}</h3>
          <ul className="grid gap-4 lg:grid-cols-2">
            {board.orgs.map((o) => (
              <OrgCard
                key={o.org_id}
                org={o}
                country={board.country}
                coverage={board.coverage.filter((x) => x.org_id === o.org_id)}
                open={board.batches.filter(
                  (b) =>
                    b.org_id === o.org_id &&
                    ["draft", "submitted", "authorised"].includes(b.status),
                )}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      )}
      {board.no_setting !== null && board.no_setting > 0 && (
        <p className="rounded-2xl border border-warning/50 bg-warning/10 p-4 text-small leading-7">
          {c.noSetting(board.no_setting)}
        </p>
      )}
      {board.admin && moved > 0 && (
        <div className="space-y-3 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-small leading-7">
          <p>{c.movedAsk(moved)}</p>
          <Button
            variant="outline"
            className="h-auto min-h-11 whitespace-normal"
            data-moved-ask
            onClick={() => show("holds")}
          >
            {c.movedOpen}
          </Button>
        </div>
      )}
      {(board.orgs.length > 0 || board.batches.length > 0) && (
        <Batches rows={board.batches} onOpen={onOpen} />
      )}
      <div className="space-y-3">
        {canImport && (
          <Fold title={c.importTitle} {...fold("import")}>
            {() => (
              <Later>
                <SettlementImport admin={board.admin} onSaved={onChanged} />
              </Later>
            )}
          </Fold>
        )}
        {board.admin && (
          <>
            <Fold title={c.settingsTitle} {...fold("settings")}>
              {() => (
                <Later>
                  <TransferSettings country={board.country} />
                </Later>
              )}
            </Fold>
            <Fold title={c.exportTitle} open={exporting} onOpen={setExporting} hook="export">
              {() => (
                <Later>
                  <TransferExport country={board.country} />
                </Later>
              )}
            </Fold>
            <Fold title={c.holdsTitle} {...fold("holds")}>
              {() => (
                <Later>
                  <TransferHolds country={board.country} orgs={board.orgs} />
                </Later>
              )}
            </Fold>
          </>
        )}
      </div>
    </div>
  );
}

function Screen({ team }: { team?: Team | undefined }) {
  const c = useCopy(TRANSFERS_COPY);
  const head = useCopy(TEAM_TRANSFERS_COPY);
  const locale = useLocale();
  const client = useQueryClient();
  const [opened, setOpened] = useState<Opened | null>(null);
  // رابطٌ من صندوق القرارات يسمّي دولةً: تُفتح هي وقسمُ «المحجوز» فيها، مرّةً واحدة.
  const [asked, setAsked] = useState(() =>
    team || typeof window === "undefined" ? "" : heldCountry(window.location.hash),
  );
  const [picked, setPicked] = useState(asked);
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const focus = useQuery({
    queryKey: ["focus-countries"],
    queryFn: () => getFocusCountries(),
    enabled: !team,
    staleTime: 3_600_000,
  });
  const codes = team ? team.map((t) => t.code) : (focus.data ?? []);
  const turns = useQuery({ queryKey: ["transfers", "turns"], queryFn: () => getTransferTurns() });
  const waiting = turns.data?.ok ? turns.data.data : [];
  // تُفتح أوّلاً الدولة التي فيها خطوةٌ تنتظر القارئ.
  const country =
    picked || waiting.find((t) => codes.includes(t.country))?.country || codes[0] || "";
  const board = useQuery({
    queryKey: ["transfers", "board", country],
    queryFn: () => getTransferBoard({ data: { country } }),
    enabled: country !== "" && !turns.isPending && opened === null,
  });
  const wasOpen = useRef(false);
  useEffect(() => {
    if (opened) box.current?.scrollIntoView({ block: "start" });
    else if (wasOpen.current) title.current?.focus();
    wasOpen.current = opened !== null;
  }, [opened]);

  // «لا خطوة تنتظرك» لا تُقال ومعها دفعاتٌ جاهزة ليجهّزها القارئ، أو إعدادٌ لم يكتمل.
  const now = board.data?.ok ? board.data.data : null;
  const idle =
    now !== null &&
    !setupNeeds(now.board, now.setup) &&
    !now.board.orgs.some(
      (o) => o.can_prepare && now.board.coverage.some((x) => x.org_id === o.org_id && x.ready > 0),
    );

  const weak = [turns.data, board.data].find((r) => r && !r.ok);
  const reload = () => client.invalidateQueries({ queryKey: ["transfers"] }).then(() => {});
  return (
    <section
      ref={box}
      className="scroll-mt-24 space-y-6"
      data-transfer-batches
      aria-labelledby="transfers-title"
    >
      {opened ? (
        <>
          <h2 id="transfers-title" className="sr-only">
            {head.title}
          </h2>
          <Later>
            <BatchDetail
              key={opened.id}
              id={opened.id}
              first={opened.note}
              onBack={() => setOpened(null)}
              onOpen={(id, note) => setOpened({ id, note })}
            />
          </Later>
        </>
      ) : (
        <>
          <header>
            <h2
              id="transfers-title"
              ref={title}
              tabIndex={-1}
              className="text-h2 font-bold focus-visible:outline-none"
            >
              {head.title}
            </h2>
            <p className="mt-2 max-w-3xl text-small leading-7 text-muted-foreground">{c.lead}</p>
          </header>
          {weak && !weak.ok ? (
            <div className="space-y-3">
              {weak.missing ? (
                <p role="alert" className="text-small leading-7">
                  {c.notReady}
                </p>
              ) : (
                <RefusalNote refused={refusedBy(weak)} />
              )}
              <Button variant="outline" onClick={() => void reload()}>
                {c.retry}
              </Button>
            </div>
          ) : turns.isError || board.isError || (!team && focus.isError) ? (
            <div className="space-y-3">
              <p role="alert" className="text-small">
                {c.loadFailed}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  void focus.refetch();
                  void reload();
                }}
              >
                {c.retry}
              </Button>
            </div>
          ) : (
            <>
              {turns.isPending ? (
                <PanelSkeleton count={1} />
              ) : waiting.length > 0 ? (
                <Turns
                  turns={waiting}
                  onOpen={(t) => {
                    if (t.turn !== "moved") return setOpened({ id: t.id });
                    // قولُ المدير في «المحجوز» لا في تحويل: تُفتح دولتُه وقسمُه.
                    setPicked(t.country);
                    setAsked(t.country);
                  }}
                />
              ) : (
                idle && <p className="text-small text-muted-foreground">{c.turnsNone}</p>
              )}
              {codes.length > 1 && (
                <Field label={c.country} className="max-w-xs">
                  {(p) => (
                    <select
                      {...p}
                      className={SELECT}
                      value={country}
                      onChange={(e) => setPicked(e.target.value)}
                    >
                      {codes.map((x) => (
                        <option key={x} value={x}>
                          {countryName(x, locale)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {codes.length === 0 && !focus.isLoading ? (
                <DoneNote>{c.noCountry}</DoneNote>
              ) : board.data?.ok ? (
                <Board
                  key={country}
                  board={board.data.data.board}
                  setup={board.data.data.setup}
                  held={asked === country}
                  onHeld={() => setAsked("")}
                  onOpen={setOpened}
                  onChanged={reload}
                />
              ) : (
                <PanelSkeleton shape="cards" />
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

export default function TransferBatches({ team }: { team?: Team }) {
  // التجربة لا تعرض خطوةً من مالٍ حقيقي.
  const demo = useDemo();
  return demo ? null : <Screen team={team} />;
}
