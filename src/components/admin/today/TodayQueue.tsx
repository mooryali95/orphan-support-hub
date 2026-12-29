import { PanelSkeleton } from "@/components/admin/PanelState";
// the panel states themselves, not the overview's wrappers, so «اليوم» skips the overview parts
import { PanelEmpty as Quiet, PanelFailed as Failed } from "@/components/ui/panel-state";
import { Clock, Keyboard, SlidersHorizontal, Users } from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { toast } from "sonner";

import { LoadMore } from "@/components/admin/data/keyset";
import { Button } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { useDemo } from "@/lib/demo-mode";
import { matchesQuery, type CountryAccess } from "@/lib/golden-record";
import { dirOf, useCopy, useLocale } from "@/lib/locale";

import { CountryTodayStrip } from "./CountryTodayStrip";
import { TODAY_COPY } from "./copy";
import { TodayTiles } from "./TodayTiles";
import { TODAY_ROWS } from "@/lib/golden-record";

import { cn } from "@/lib/utils";
import {
  applyFilters,
  GROUP_COLLAPSED,
  groupRows,
  GROUPS,
  hiddenGroupOf,
  KIND_GROUPS,
  NO_FILTERS,
  type Filters,
  type Group,
  type QueueItem,
} from "./queue";
import { useToday } from "./useToday";
import { FILTER_KEYS } from "./useUrlFilters";
import { useSettle } from "./settle";
import { directSettle, Row, Select } from "./TodayRow";

// اللوح الجانبي وملف الطفل يُحمَّلان حين يُفتحان، لا مع الطابور (ميزانية الصفحات). والملخّص فوق الصفوف
// معها لا بعدها: وصولُه متأخّراً كان يُنزل الصفوف من تحت الإصبع.
const Detail = lazy(() => import("./TodayDetail").then((m) => ({ default: m.Detail })));
const DetailSheet = lazy(() => import("./TodayDetail").then((m) => ({ default: m.DetailSheet })));
const ChildFileSheet = lazy(() =>
  import("@/components/admin/data/WorkTools").then((m) => ({ default: m.ChildFileSheet })),
);

export type WorkTab = "alerts" | "conflicts" | "links" | "updates";
export type FullScreen = "orphan" | "access" | "integrity";

/**
 * ما فوق الصفوف كُتب بخطّ المنصّة: سطرٌ يلتفّ حين يصل الخطّ يُهبط ما تحته. ومن تأخّر خطّه ثانيتين لا
 * ينتظره عملُه.
 */
function useTypeSettled(known: boolean): boolean {
  const [settled, setSettled] = useState(typeof document === "undefined");
  useLayoutEffect(() => {
    if (!known || settled) return;
    let live = true;
    const go = () => {
      if (live) setSettled(true);
    };
    const late = setTimeout(go, 2000);
    void document.fonts.ready.then(go);
    return () => {
      live = false;
      clearTimeout(late);
    };
  }, [known, settled]);
  return known && settled;
}

/**
 * طابور «اليوم»: قائمةٌ واحدة لكل ما ينتظر قراراً، ولوحٌ جانبي للقرار. الإدارة ترى
 * الصندوق وطوابير الدول كلّها؛ فريق الدولة يرى بنود دوله وحدها (`scope="country"`).
 * لوحة المفاتيح: j/k للتنقّل، Enter للفتح، a للحسم، r للرفض، / للبحث، ? للمساعدة.
 */
export function TodayQueue({
  access,
  scope,
  filters,
  setFilters,
  onOpenCountry,
  onOpenFull,
  onOpenTrust,
  queueFirstOnPhone = false,
  tilesInHeader = false,
  aboveWaiting = false,
  onSettled,
}: {
  access: CountryAccess;
  scope: "admin" | "country";
  filters: Filters;
  setFilters: (patch: Partial<Filters>) => void;
  onOpenCountry: (code: string, tab: WorkTab) => void;
  onOpenFull?: (screen: FullScreen) => void;
  /** يعرض مؤشّرات «اليوم» الأربعة (للإدارة: `getTrustOverview` لها وحدها). */
  onOpenTrust?: () => void;
  /** على الهاتف يأتي طابور القرار قبل المؤشّرات (العرض التفاعلي يطلبه). */
  queueFirstOnPhone?: boolean;
  /** المؤشّرات الأربعة في رأس اللوحة (`todayBandFigures`): لا تُكرَّر فوق الطابور. */
  tilesInHeader?: boolean;
  /** ما فوق الطابور في صفحته لم يُعرف بعد (باب التحويلات): تُمسك الصفوف كي لا يهبط عليها. */
  aboveWaiting?: boolean;
  /** يُنادى مرّةً حين تصل الطوابير أو يتعذّر طلبها، فيعرف المضيف أنّ ما تحتها أُزيح. */
  onSettled?: () => void;
}) {
  const t = useCopy(TODAY_COPY);
  const locale = useLocale();
  const demo = useDemo();
  const Heading = scope === "country" ? "h2" : "h3";
  const GroupHeading = scope === "country" ? "h3" : "h4";
  const {
    items,
    total,
    queueTotal,
    hasMore: serverMore,
    loadMore: serverLoad,
    loadingMore,
    pending,
    arriving,
    failed,
    refetch,
  } = useToday(access);
  const holding = !useTypeSettled(!arriving && !aboveWaiting);
  useEffect(() => {
    if (!pending) onSettled?.();
  }, [pending, onSettled]);
  // عشرون صفاً في كلّ دفعة، مجموعةً عبر الطوابير؛ «عرض المزيد» يكشف ما وصل ثمّ يطلب ما بعده.
  const [rows, setRows] = useState(TODAY_ROWS);
  const [now] = useState(() => Date.now());
  const shown = useMemo(
    () => applyFilters(items, filters, matchesQuery, now),
    [items, filters, now],
  );
  // one count for the tile and the heading: the heading counts the whole group, not the rows shown
  const { grouped, totals } = useMemo(() => groupRows(shown, now, rows), [shown, now, rows]);
  const ordered = useMemo(() => GROUPS.flatMap((g) => grouped[g]), [grouped]);
  const hasMore = shown.length > ordered.length || serverMore;
  const loadMore = () => {
    if (shown.length <= rows + TODAY_ROWS && serverMore) serverLoad();
    setRows((r) => r + TODAY_ROWS);
  };

  const [active, setActive] = useState(0);
  const [open, setOpen] = useState<{ item: QueueItem; reject: boolean; idx: number } | null>(null);
  // the side panel loads the first time an item opens, then stays mounted to close with its motion
  const [openEver, setOpenEver] = useState(false);
  if (open !== null && !openEver) setOpenEver(true);
  const [fileId, setFileId] = useState<string | null>(null);
  // ملف الطفل يُحمَّل أوّل مرّةٍ يُفتح، ثم يبقى مركّباً كي يُغلق بحركته.
  const [fileEver, setFileEver] = useState(false);
  if (fileId !== null && !fileEver) setFileEver(true);
  const [help, setHelp] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [live, setLive] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // البند الذي يعود إليه التركيز بعد اللوح. `idx` موضعُه حين فُتح: بعد القرار قد لا يكون في القائمة.
  const back = useRef<{ key: string; idx: number; settled: boolean; now: boolean } | null>(null);
  const [backs, setBacks] = useState(0);

  const settle = useSettle();

  // كلّ مجموعةٍ مطويّةٌ على خمسة صفوف حتى يطلب المستخدم بقيّتها.
  const [expanded, setExpanded] = useState<Partial<Record<Group, boolean>>>({});
  const sizes = {
    overdue: grouped.overdue.length,
    today: grouped.today.length,
    waiting: grouped.waiting.length,
  };

  const focusRow = (i: number) => {
    const at = Math.min(Math.max(i, 0), ordered.length - 1);
    const find = () => {
      const el = listRef.current?.querySelector<HTMLElement>(`[data-row][data-idx="${at}"]`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest" });
    };
    // صفٌّ مطويّ: تُفتح مجموعته ثمّ يُركَّز بعد الرسم.
    const g = hiddenGroupOf(at, sizes, expanded);
    if (g) {
      setExpanded((x) => ({ ...x, [g]: true }));
      requestAnimationFrame(find);
    } else find();
  };

  // بعد اللوح يعود التركيز إلى بنده ما دام في القائمة. فإن حُسم وسقط منها فإلى ما حلّ محلّه، وإن لم يبق
  // شيء فإلى العنوان. القائمة قد تتجدّد قبل أن يُغلق اللوح أو بعده، فيُسأل في الحالين.
  useEffect(() => {
    const to = back.current;
    if (!to) return;
    const at = ordered.findIndex((x) => x.key === to.key);
    const gone = at < 0;
    // تجدّدت القائمة بعد أن انتقل القارئ بنفسه إلى غير الصفّ الذي سقط: لا يُؤخذ من مكانه.
    const lost = to.now || document.activeElement === document.body;
    to.now = false;
    if (gone || !to.settled) back.current = null;
    if (gone && to.settled) setLive(to.idx < ordered.length ? t.settled : t.settledLast);
    if (!lost) return;
    const i = gone ? Math.min(to.idx, ordered.length - 1) : at;
    setActive(Math.max(i, 0));
    requestAnimationFrame(() => (i < 0 ? titleRef.current?.focus() : focusRow(i)));
  }, [ordered, backs]);

  // نجحت إعادة المحاولة فسقط زرُّها: يعود التركيز إلى عنوان القائمة التي وصلت.
  const hadFailed = useRef(false);
  useEffect(() => {
    if (hadFailed.current && !failed && document.activeElement === document.body)
      titleRef.current?.focus();
    hadFailed.current = failed;
  }, [failed]);

  const leave = (item: QueueItem, idx: number, settled: boolean) => {
    back.current = { key: item.key, idx, settled, now: true };
    setBacks((n) => n + 1);
    setOpen(null);
  };

  const trySettle = (it: QueueItem, idx: number) => {
    if (!it.can_settle) {
      toast.info(it.settle_block_reason === "own_upload" ? t.ownHint : t.scopeHint);
      return;
    }
    if (!directSettle(it)) return setOpen({ item: it, reject: false, idx });
    settle.mutate(
      it.source === "alert"
        ? { kind: "alert", id: it.id, status: "reviewed" }
        : { kind: "conflict", id: it.id, choice: "accept" },
      { onSuccess: (res) => void (res.ok && leave(it, idx, true)) },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "/") {
      e.preventDefault();
      searchRef.current?.focus();
      return;
    }
    if (e.key === "?") {
      e.preventDefault();
      setHelp((h) => !h);
      return;
    }
    const row = target.closest<HTMLElement>("[data-row]");
    if (!row || row !== target) return;
    const idx = Number(row.dataset["idx"]);
    const it = ordered[idx];
    if (!it) return;
    if (e.key === "j" || e.key === "ArrowDown" || e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = idx + (e.key === "j" || e.key === "ArrowDown" ? 1 : -1);
      const i = Math.min(Math.max(next, 0), ordered.length - 1);
      setActive(i);
      focusRow(i);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const i = e.key === "Home" ? 0 : ordered.length - 1;
      setActive(i);
      focusRow(i);
    } else if (e.key === "Enter") {
      e.preventDefault();
      setOpen({ item: it, reject: false, idx });
    } else if (e.key === "a") {
      e.preventDefault();
      trySettle(it, idx);
    } else if (e.key === "r") {
      e.preventDefault();
      if (!it.can_settle) trySettle(it, idx);
      else setOpen({ item: it, reject: true, idx });
    }
  };

  const countries = useMemo(
    () => [...new Set(items.map((i) => i.country_code).filter((c): c is string => !!c))].sort(),
    [items],
  );
  const kinds = useMemo(() => [...new Set(items.map((i) => i.kind))], [items]);
  const filtered = FILTER_KEYS.some((k) => filters[k] !== NO_FILTERS[k]);
  // a fine filter is on: anything but the search box and a queue chip
  const fine =
    Boolean(filters.country || filters.sev || filters.age || filters.settle) ||
    (filters.kind !== "" && !(filters.kind in KIND_GROUPS));
  let idx = 0;

  return (
    <section
      aria-labelledby="today-title"
      onKeyDown={onKeyDown}
      data-queue-first={queueFirstOnPhone || undefined}
      className={cn(queueFirstOnPhone && "flex flex-col sm:block")}
    >
      {scope === "admin" && onOpenTrust && !tilesInHeader && (
        <div className={cn(queueFirstOnPhone && "order-last mt-8 sm:order-none sm:mt-0")}>
          <TodayTiles
            items={items}
            unread={failed ? "failed" : pending ? "pending" : null}
            onFilter={setFilters}
            onOpenTrust={onOpenTrust}
          />
        </div>
      )}
      {scope === "country" && (
        <CountryTodayStrip items={items} access={access} now={now} onFilter={setFilters} />
      )}
      <div>
        {/* العنوان وزرّ الاختصارات في سطرٍ واحد: على الهاتف الزرّ أيقونةٌ باسمها، فلا يأخذ سطراً فوق الصفوف */}
        <div className="flex items-center justify-between gap-2">
          <Heading
            id="today-title"
            ref={titleRef}
            tabIndex={-1}
            className="font-display text-xl font-bold focus:outline-none"
          >
            {t.title}
            {/* ما لم يُقرأ لا يُقال عنه «لا بنود» */}
            {(total > 0 || (!pending && !failed)) && (
              <span className="text-muted-foreground ms-2 text-sm font-semibold tabular-nums">
                {t.items(total)}
              </span>
            )}
          </Heading>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 min-w-11 shrink-0"
            aria-expanded={help}
            title={t.help}
            onClick={() => setHelp((h) => !h)}
          >
            <Keyboard className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t.help}</span>
          </Button>
        </div>
        <p className="text-muted-foreground max-w-2xl text-sm leading-7 text-pretty">
          {scope === "admin" ? t.lead : t.leadCountry}
        </p>
      </div>
      {help && (
        <ul className="bg-secondary/60 mt-3 grid gap-1 rounded-xl p-3 text-xs sm:grid-cols-2">
          {Object.values(t.keys).map((k) => (
            <li key={k}>
              <bdi>{k}</bdi>
            </li>
          ))}
        </ul>
      )}

      {/* الطوابير: القائمة الواحدة مقسومةً بما تعالجه (مال، تحقق، سلامة، تحديثات)، بضغطةٍ واحدة.
          سطرٌ واحد يُمرَّر أفقياً ومكانه محجوزٌ قبل وصول البنود: طابورٌ يصل متأخراً يُضاف إلى السطر
          ولا يزيح الصفوف. */}
      <div
        role="group"
        aria-label={t.queues}
        className="-mx-1 mt-4 flex h-13 [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 [&::-webkit-scrollbar]:hidden"
      >
        {!pending &&
          items.length > 0 &&
          [
            { key: "", label: t.allQueue, n: null as number | null },
            ...Object.keys(KIND_GROUPS).map((g) => ({
              key: g,
              label: t.kindGroups[g as keyof typeof t.kindGroups],
              n: items.filter((i) => KIND_GROUPS[g]!.includes(i.kind)).length,
            })),
          ]
            .filter((q) => q.n === null || q.n > 0 || filters.kind === q.key)
            .map((q) => {
              const on = filters.kind === q.key;
              return (
                <button
                  key={q.key || "all"}
                  type="button"
                  data-queue-chip={q.key || "all"}
                  aria-pressed={on}
                  onClick={() => setFilters({ kind: q.key })}
                  className={cn(
                    "focus-visible:ring-ring inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,scale] focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97]",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:border-primary/50",
                  )}
                >
                  {q.label}
                  {q.n !== null && (
                    <bdi
                      dir="ltr"
                      className={cn(
                        "rounded-full px-2 py-0.5 text-caption font-bold tabular-nums",
                        on ? "bg-primary-foreground/20" : "bg-secondary",
                      )}
                    >
                      {q.n}
                      {serverMore ? "+" : ""}
                    </bdi>
                  )}
                </button>
              );
            })}
      </div>

      <div
        role="group"
        aria-label={t.filters}
        className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2"
      >
        <label className="min-w-0 flex-1 basis-40 sm:basis-56">
          <span className="sr-only">{t.search}</span>
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            placeholder={t.search}
            onChange={(e) => setFilters({ q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape" || (e.key === "Enter" && ordered.length)) {
                e.preventDefault();
                focusRow(0);
              }
            }}
            className="border-border bg-background focus-visible:ring-ring min-h-11 w-full rounded-xl border px-3 text-base focus-visible:ring-2 focus-visible:outline-none md:text-sm"
          />
        </label>
        {/* على الهاتف تُطوى المرشّحات الدقيقة خلف زرٍّ واحد، وتبقى مفتوحةً ما دام أحدها مفعَّلاً */}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 sm:hidden"
          aria-expanded={filtersOpen || fine}
          onClick={() => setFiltersOpen((o) => !o)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {t.filters}
        </Button>
        <div className={filtersOpen || fine ? "contents" : "hidden sm:contents"}>
          <Select
            label={t.kind}
            value={filters.kind}
            onChange={(v) => setFilters({ kind: v })}
            all={t.allKinds}
            options={[
              ...kinds.map((k) => ({ value: k, label: t.kinds[k] })),
              ...Object.keys(KIND_GROUPS)
                .filter((g) => KIND_GROUPS[g]!.some((k) => kinds.includes(k)) || filters.kind === g)
                .map((g) => ({ value: g, label: t.kindGroups[g as keyof typeof t.kindGroups] })),
            ]}
          />
          {countries.length > 1 && (
            <Select
              label={t.country}
              value={filters.country}
              onChange={(v) => setFilters({ country: v })}
              all={t.allCountries}
              options={countries.map((c) => ({ value: c, label: countryName(c, locale) }))}
            />
          )}
          <Select
            label={t.severity}
            value={filters.sev}
            onChange={(v) => setFilters({ sev: v })}
            all={t.allSeverities}
            options={[
              { value: "critical", label: t.critical },
              { value: "normal", label: t.normal },
            ]}
          />
          <Select
            label={t.age}
            value={filters.age}
            onChange={(v) => setFilters({ age: v })}
            all={t.allAges}
            options={(["overdue", "lt1", "d1_3", "d3_7", "gt7"] as const).map((a) => ({
              value: a,
              label: t.ages[a],
            }))}
          />
          <label className="border-border bg-background inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm">
            <input
              type="checkbox"
              checked={filters.settle}
              onChange={(e) => setFilters({ settle: e.target.checked })}
              className="size-4"
              style={{ accentColor: "var(--primary)" }}
            />
            {t.settleable}
          </label>
        </div>
        {filtered && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => setFilters(NO_FILTERS)}
          >
            {t.clear}
          </Button>
        )}
      </div>

      {failed && (
        <div className="mt-3">
          <Failed
            title={scope === "country" ? t.failedCountry : t.failed}
            retry={t.retry}
            onRetry={refetch}
          />
        </div>
      )}

      <p className="text-muted-foreground mt-4 text-xs tabular-nums" aria-live="polite">
        {pending || holding
          ? scope === "country"
            ? t.loadingCountry
            : t.loading
          : failed && items.length === 0
            ? null
            : t.shown.replace("{0}", String(shown.length)).replace("{1}", String(items.length))}
      </p>

      <div ref={listRef} className="mt-2 space-y-6">
        {(holding || (pending && items.length === 0)) && <PanelSkeleton shape="rows" count={4} />}
        {!holding && !pending && !failed && shown.length === 0 && (
          <Quiet
            title={filtered ? t.emptyFiltered : scope === "country" ? t.emptyCountry : t.empty}
            text={
              filtered
                ? t.emptyFilteredNext
                : scope !== "country"
                  ? t.emptyNext
                  : access.countries.some((k) => k.role !== "viewer")
                    ? t.emptyCountryNext
                    : t.emptyViewer
            }
          />
        )}
        {GROUPS.map((g) =>
          holding || grouped[g].length === 0 ? null : (
            <section key={g} aria-labelledby={`today-g-${g}`}>
              <GroupHeading
                id={`today-g-${g}`}
                className="flex flex-wrap items-baseline gap-x-2 text-sm font-bold"
              >
                {g === "overdue" && (
                  <Clock className="text-destructive size-4 self-center" aria-hidden="true" />
                )}
                {g === "waiting" && (
                  <Users className="text-muted-foreground size-4 self-center" aria-hidden="true" />
                )}
                {t.groups[g]}
                <span className="text-muted-foreground font-semibold tabular-nums">
                  {totals[g]}
                </span>
              </GroupHeading>
              <p className="text-muted-foreground mt-0.5 text-xs leading-6">{t.groupHint[g]}</p>
              <ul id={`today-list-${g}`} aria-label={t.groups[g]} className="mt-2 space-y-2">
                {grouped[g].map((it, n) => {
                  const i = idx++;
                  if (!expanded[g] && n >= GROUP_COLLAPSED) return null;
                  return (
                    <Row
                      key={it.key}
                      it={it}
                      idx={i}
                      active={i === active}
                      now={now}
                      busy={settle.isPending}
                      onFocus={() => setActive(i)}
                      onOpen={() => setOpen({ item: it, reject: false, idx: i })}
                      onSettle={() => trySettle(it, i)}
                    />
                  );
                })}
              </ul>
              {grouped[g].length > GROUP_COLLAPSED && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-2 min-h-11"
                  aria-expanded={!!expanded[g]}
                  aria-controls={`today-list-${g}`}
                  onClick={() => setExpanded((x) => ({ ...x, [g]: !x[g] }))}
                >
                  {expanded[g] ? (
                    t.showLess
                  ) : (
                    <>
                      {t.showMore}{" "}
                      <span className="text-muted-foreground tabular-nums">
                        {t.showMoreCount(grouped[g].length - GROUP_COLLAPSED)}
                      </span>
                    </>
                  )}
                </Button>
              )}
            </section>
          ),
        )}
      </div>
      <LoadMore
        hasMore={hasMore}
        loadingMore={loadingMore}
        loadMore={loadMore}
        shown={ordered.length}
        total={total}
      />
      <p className="sr-only" aria-live="polite">
        {live}
      </p>

      {openEver && (
        <Suspense fallback={null}>
          <DetailSheet
            open={open !== null}
            onClose={() => open && leave(open.item, open.idx, false)}
            side={dirOf(locale) === "rtl" ? "left" : "right"}
          >
            {open && (
              <Suspense fallback={<PanelSkeleton />}>
                <Detail
                  item={open.item}
                  reject={open.reject}
                  demo={demo}
                  busy={settle.isPending}
                  onSettle={(v) =>
                    settle.mutate(v, {
                      onSuccess: (res) => void (res.ok && leave(open.item, open.idx, true)),
                    })
                  }
                  onInboxDone={() => leave(open.item, open.idx, true)}
                  onOpenFile={(id) => setFileId(id)}
                  onOpenCountry={(tab) => {
                    const code = open.item.country_code;
                    setOpen(null);
                    if (code) onOpenCountry(code, tab);
                  }}
                  onOpenFull={
                    onOpenFull
                      ? (s) => {
                          setOpen(null);
                          onOpenFull(s);
                        }
                      : undefined
                  }
                />
              </Suspense>
            )}
          </DetailSheet>
        </Suspense>
      )}
      {fileEver && (
        <Suspense fallback={null}>
          <ChildFileSheet id={fileId} onClose={() => setFileId(null)} />
        </Suspense>
      )}
    </section>
  );
}
