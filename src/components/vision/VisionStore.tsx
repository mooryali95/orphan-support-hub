/**
 * حالة المنظومة الحيّة لصفحات منصّة الرؤية والتوجهات: محرّكٌ واحد (`vision-engine`) تقرأه
 * المنصّات الثلاث وتكتب فيه. تُحفظ في متصفّح الزائر وتتزامن بين تبويباته،
 * فتبرّعٌ في «رحلة المال» يظهر فوراً في لوحة القرار المفتوحة في تبويبٍ آخر.
 * بيئةٌ تجريبية: لا يُرسل شيءٌ منها إلى خادمٍ أو قاعدة.
 */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { toast } from "sonner";

import { ALBANIA } from "@/data/vision-demo";
import { childrenOf } from "@/lib/vision-children";
import { currencyName } from "@/lib/currency";
import { formatMoney } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import {
  type Action,
  OFFICE_CURRENCY,
  isFunded,
  type Method,
  reduce,
  revive,
  seed,
  totals,
  VISION_CURRENCY,
  type VisionEvent,
  type VisionState,
} from "@/lib/vision-engine";

export const KEY = "vision-engine:v1";
/** حدثٌ في الصفحة نفسها: كاتبٌ من خارج React (الجولة) كتب في التخزين. */
export const SYNC_EVENT = "vision-sync";

type Store = {
  state: VisionState;
  ready: boolean;
  dispatch: (a: DistributiveOmit<Action, "at">) => void;
  persona: Persona | null;
  setPersona: (p: Persona | null) => void;
};

/** من يتصفّح البيئة التجريبية: داعمٌ، أو مشرفٌ في التشغيل، أو صاحب القرار — بلا حساب. */
export type Role = "supporter" | "supervisor" | "decider";
export type Persona = { role: Role; name: string };
export const PERSONA_KEY = "vision-persona:v1";

function readPersona(): Persona | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(PERSONA_KEY) ?? "null") as Persona | null;
    if (
      x &&
      ["supporter", "supervisor", "decider"].includes(x.role) &&
      typeof x.name === "string"
    ) {
      return { role: x.role, name: x.name.slice(0, 40) };
    }
  } catch {
    /* تجاهل */
  }
  return null;
}
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const Ctx = createContext<Store | null>(null);

export function VisionStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<VisionState>(seed);
  const [ready, setReady] = useState(false);
  const [persona, setPersonaState] = useState<Persona | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) setState(revive(JSON.parse(raw)));
    } catch {
      /* تخزينٌ محجوب: نبدأ من البذرة */
    }
    setPersonaState(readPersona());
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === PERSONA_KEY) return setPersonaState(readPersona());
      if (e.key !== KEY) return;
      try {
        setState(e.newValue ? revive(JSON.parse(e.newValue)) : seed());
      } catch {
        /* تجاهل */
      }
    };
    const onSync = () => {
      setPersonaState(readPersona());
      try {
        const raw = sessionStorage.getItem(KEY);
        setState(raw ? revive(JSON.parse(raw)) : seed());
      } catch {
        /* تجاهل */
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SYNC_EVENT, onSync);
    };
  }, []);

  const dispatch = useCallback((a: DistributiveOmit<Action, "at">) => {
    setState((prev) => {
      const next = reduce(prev, { ...a, at: Date.now() } as Action);
      if (next !== prev) {
        try {
          sessionStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          /* تجاهل */
        }
      }
      return next;
    });
  }, []);

  const setPersona = useCallback((p: Persona | null) => {
    setPersonaState(p);
    try {
      if (p) sessionStorage.setItem(PERSONA_KEY, JSON.stringify(p));
      else sessionStorage.removeItem(PERSONA_KEY);
    } catch {
      /* تجاهل */
    }
  }, []);

  const value = useMemo(
    () => ({ state, ready, dispatch, persona, setPersona }),
    [state, ready, dispatch, persona, setPersona],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVision() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useVision outside VisionStoreProvider");
  return s;
}

/* ── الصياغة: أسماء الأماكن وأحداث السجلّ ──────────────────────────── */

const COPY = defineCopy("components/vision/VisionStore", {
  ar: {
    feedH: "سجلّ المنظومة الحيّ",
    feedEmpty: "لا أحداث بعد. جرّب تبرّعاً من «رحلة المال» أو من النموذج.",
    layer: { support: "الدعم", operations: "التشغيل", decision: "القرار" },
    moved: (n: number) => `وتحرّك بعده ${n} في الطبقات`,
    month: (m: string) => `بدأ شهرٌ جديد (${m}) بكفلاءَ شهريين وجلساتٍ وقياس`,
    sponsored: (child: string, m: string) =>
      `كفالةٌ شهرية لـ${child}: ${m}، ووصلت ملفّه في التشغيل`,
    sponsorDelivered: (child: string, n: string) =>
      `سُلِّمت كفالة ${child} للشهر ${n} بإثبات، ارتفع الصمود والدراية`,
    kitsPledged: (n: string, g: string) => `${n} حقيبة تعليمية لـ${g}، بانتظار التسليم`,
    kitsDelivered: (n: string, g: string) =>
      `سُلِّمت ${n} حقيبة لـ${g} بإثبات، ارتفعت الكفايات والهمّة`,
    advance: "تقدّم شهراً",
    now: "الآن",
    donation: (amt: string, donor: string, place: string) =>
      `${donor} تبرّع بـ ${amt} لـ${place} (بطاقة)`,
    pending: (amt: string, donor: string, place: string) =>
      `${donor} أعلن تحويلاً بـ ${amt} لـ${place}، بانتظار المطابقة`,
    settled: (amt: string, net: string, inv: string) =>
      `قُيِّد ${amt} في حساب الندوة · الصافي ${net} · ${inv}`,
    allocGroup: (amt: string, place: string) => `خُصِّص ${amt} لـ${place}`,
    allocFull: (amt: string, place: string) => `خُصِّص ${amt} لـ${place}، واكتمل تمويلها`,
    allocPool: (amt: string, place: string) => `${amt} رصيدٌ حرّ لـ${place} ينتظر قراراً`,
    disbursed: (eur: string, place: string) => `صرفٌ إلى مكتب ألبانيا: ${eur} لـ${place}`,
    session: (place: string, n: number, of: number) => `${place}: جلسة ${n} من ${of}`,
    cycleDone: (place: string) => `${place}: اكتملت الدورة وهي جاهزة للقياس البعدي`,
    measuredOps: (place: string, a: string, b: string) => `${place}: السمة من ${a} إلى ${b}`,
    measuredDec: (n: string) => `في رحلة تأهيلٍ مقيسة الآن: ${n}`,
    decision: {
      newGroup: (place: string) => `قرار: فُتحت مجموعةٌ جديدة في ${place}`,
      campaign: (place: string) => `قرار: أُطلقت حملةٌ لـ${place}`,
      redirect: (place: string, to: string) => `قرار: أُعيد توجيه فائض ${place} إلى ${to}`,
      fundGroup: (place: string) => `قرار: أُولويةٌ لتمويل ${place}`,
      scenario: (place: string) => `قرار: اعتُمد سيناريو ميزانية، أوّل وجهاته ${place}`,
    } as Record<string, (a: string, b: string) => string>,
    // النموذج
    formH: "عطاءٌ تجريبي",
    formLead: "يمرّ بالطبقات الثلاث كما سيمرّ المال الحقيقي، ولا يُحصَّل شيء.",
    donor: "اسم الداعم (مستعار)",
    donorPh: "مثال: داعمٌ من الرياض",
    amount: "المبلغ",
    target: "الوجهة",
    method: "طريقة الدفع",
    card: "بطاقة",
    bank: "تحويل بنكي",
    give: "ادعم الآن",
    done: "وصل: تابِعه في لوحة القرار والتشغيل",
    reset: "إعادة البيئة إلى البداية",
    resetConfirm: "ستُمحى كلّ التبرعات والقرارات التجريبية في هذا المتصفّح. متابعة؟",
    sandbox: "بيئة تجريبية · لا مال حقيقي",
  },
  en: {
    feedH: "Live system log",
    feedEmpty: "No events yet. Try a donation from the money journey or the form.",
    layer: { support: "Support", operations: "Operations", decision: "Decision" },
    moved: (n: number) => `and ${n} more moved across the layers`,
    month: (m: string) =>
      `A new month began: ${m}, with recurring sponsors, sessions and measurement`,
    sponsored: (child: string, m: string) =>
      `Monthly sponsorship for ${child}: ${m}; it reached the file in operations`,
    sponsorDelivered: (child: string, n: string) =>
      `${child}'s sponsorship delivered for month ${n} with proof; resilience and awareness rose`,
    kitsPledged: (n: string, g: string) => `${n} learning kits for ${g}, awaiting delivery`,
    kitsDelivered: (n: string, g: string) =>
      `${n} kits delivered to ${g} with proof; competencies and drive rose`,
    advance: "Advance a month",
    now: "Now",
    donation: (amt: string, donor: string, place: string) =>
      `${donor} gave ${amt} to ${place} (card)`,
    pending: (amt: string, donor: string, place: string) =>
      `${donor} declared a ${amt} transfer to ${place}, awaiting reconciliation`,
    settled: (amt: string, net: string, inv: string) =>
      `${amt} recorded in WAMY's account · net ${net} · ${inv}`,
    allocGroup: (amt: string, place: string) => `${amt} allocated to ${place}`,
    allocFull: (amt: string, place: string) => `${amt} allocated to ${place}; now fully funded`,
    allocPool: (amt: string, place: string) =>
      `${amt} free balance for ${place}, awaiting a decision`,
    disbursed: (eur: string, place: string) =>
      `Disbursed to the Albania office: ${eur} for ${place}`,
    session: (place: string, n: number, of: number) => `${place}: session ${n} of ${of}`,
    cycleDone: (place: string) => `${place}: cycle complete and ready for follow-up measurement`,
    measuredOps: (place: string, a: string, b: string) => `${place}: trait ${a} → ${b}`,
    measuredDec: (n: string) => `Now in a measured journey: ${n}`,
    decision: {
      newGroup: (place: string) => `Decision: a new group opened in ${place}`,
      campaign: (place: string) => `Decision: a campaign launched for ${place}`,
      redirect: (place: string, to: string) => `Decision: ${place}'s surplus redirected to ${to}`,
      fundGroup: (place: string) => `Decision: priority funding for ${place}`,
      scenario: (place: string) =>
        `Decision: a budget scenario approved; first destination ${place}`,
    } as Record<string, (a: string, b: string) => string>,
    formH: "Test donation",
    formLead: "It passes through the three layers as real money will; nothing is collected.",
    donor: "Supporter name (pseudonym)",
    donorPh: "e.g. a supporter from Riyadh",
    amount: "Amount",
    target: "Destination",
    method: "Payment method",
    card: "Card",
    bank: "Bank transfer",
    give: "Donate now",
    done: "Received: follow it on the decision and operations boards",
    reset: "Reset the sandbox",
    resetConfirm: "All test donations and decisions in this browser will be cleared. Continue?",
    sandbox: "Sandbox · no real money",
  },
});

export function useVisionCopy() {
  return useCopy(COPY);
}

/** اسم مدينةٍ أو مجموعةٍ بلغة الواجهة. */
export function usePlace() {
  const { state } = useVision();
  const locale = useLocale();
  return (id: string) => {
    const kid = /^(.*)-c(\d+)$/.exec(id);
    if (kid) {
      const grp = state.groups.find((x) => x.id === kid[1]);
      const k = grp ? childrenOf(grp)[Number(kid[2]) - 1] : undefined;
      if (k) return locale === "ar" ? k.pseudonym.ar : k.pseudonym.en;
    }
    const g = state.groups.find((x) => x.id === id);
    const c = state.cities.find((x) => x.id === id) ?? ALBANIA.find((x) => x.id === id);
    const n = g?.name ?? c?.name;
    return n ? (locale === "ar" ? n.ar : n.en) : id;
  };
}

/**
 * every amount on the /vision pages, in the engine's one currency (the platform's unified one)
 * through the shared formatter: the same number reads the same here and in the impact hall.
 */
export function useMoney() {
  const locale = useLocale();
  return (n: number) => formatMoney(n, VISION_CURRENCY, locale);
}

/** an amount disbursed to the Albania office, in the office's currency */
export function useOfficeMoney() {
  const locale = useLocale();
  return (n: number) => formatMoney(n, OFFICE_CURRENCY, locale);
}

/** the engine currency's name in the interface language, for the label of an amount field */
export function useCurrencyName() {
  const locale = useLocale();
  return currencyName(VISION_CURRENCY, locale);
}

export function useEventText() {
  const c = useCopy(COPY);
  const place = usePlace();
  const money = useMoney();
  const officeMoney = useOfficeMoney();
  const locale = useLocale();
  const num = (n: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en").format(n);
  return (e: VisionEvent) => {
    const a = e.args;
    const s = (k: string) => String(a[k] ?? "");
    const n = (k: string) => Number(a[k] ?? 0);
    switch (e.kind) {
      case "donation":
        return c.donation(money(n("amount")), s("donor"), place(s("target")));
      case "pending":
        return c.pending(money(n("amount")), s("donor"), place(s("target")));
      case "settled":
        return c.settled(money(n("amount")), money(n("net")), s("invoice"));
      case "allocated":
        return a["pool"]
          ? c.allocPool(money(n("amount")), place(s("city")))
          : (n("full") === 1 ? c.allocFull : c.allocGroup)(money(n("amount")), place(s("group")));
      case "disbursed":
        return c.disbursed(officeMoney(n("eur")), place(s("city")));
      case "session":
        return c.session(place(s("group")), n("n"), n("of"));
      case "cycleDone":
        return c.cycleDone(place(s("group")));
      case "measured":
        return e.layer === "operations"
          ? c.measuredOps(place(s("group")), num(n("before")), num(n("after")))
          : c.measuredDec(num(n("measured")));
      case "month":
        return c.month(monthLabel(n("month"), locale));
      case "sponsored":
        return c.sponsored(place(s("child")), money(n("monthly")));
      case "kitsPledged":
        return c.kitsPledged(num(n("count")), place(s("group")));
      case "delivered":
        return s("kind") === "inkind"
          ? c.kitsDelivered(num(n("count")), place(s("group")))
          : c.sponsorDelivered(place(s("child")), num(n("month")));
      case "decision":
        return (c.decision[s("kind")] ?? c.decision["campaign"]!)(
          place(s("city")),
          place(s("group")),
        );
    }
  };
}

const LAYER_DOT: Record<VisionEvent["layer"], string> = {
  support: "bg-gold",
  operations: "bg-wine",
  decision: "bg-wine-deep",
};

/** سجلّ الأحداث كما تكتبه المنظومة — الأحدث أوّلاً. */
/**
 * «زخم المنظومة»: كلّ فعلٍ — هنا أو في تبويبٍ آخر — يظهر إشعاراً واحداً
 * بالحدث الذي أطلقه، ومعه عدد ما تحرّك بعده في الطبقات.
 */
export function LiveToasts() {
  const { state, ready } = useVision();
  const c = useCopy(COPY);
  const text = useEventText();
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const top = state.events[0]?.id ?? null;
    if (!ready) return;
    if (seen.current === null) {
      seen.current = top ?? "";
      return;
    }
    if (!top || top === seen.current) return;
    const i = state.events.findIndex((e) => e.id === seen.current);
    // لم يكن قبلها حدث: الدفعة كلّها جديدة؛ وإن غاب المرئيّ عن السجلّ (قُصّ) نكتفي بالأحدث.
    const batch = state.events.slice(0, seen.current === "" ? undefined : i < 0 ? 1 : i);
    seen.current = top;
    // شهرٌ جديد يُعنون الدفعة كلّها؛ وإلا فالحدث الذي أطلقها.
    const first = batch.find((e) => e.kind === "month") ?? batch[batch.length - 1];
    if (!first) return;
    toast(c.layer[first.layer], {
      // أسفل الشاشة: أعلاها شريط المنصّة بأدواته (الزمن والجرس) فلا يُغطّى.
      position: "bottom-center",
      duration: 3500,
      description: batch.length > 1 ? `${text(first)} · ${c.moved(batch.length - 1)}` : text(first),
    });
  }, [state.events, ready, c, text]);
  return null;
}

export function Feed({
  limit = 8,
  layer,
  className,
  dark,
}: {
  limit?: number;
  layer?: VisionEvent["layer"];
  className?: string;
  dark?: boolean;
}) {
  const { state } = useVision();
  const c = useCopy(COPY);
  const text = useEventText();
  const locale = useLocale();
  const items = state.events.filter((e) => !layer || e.layer === layer).slice(0, limit);
  const time = (t: number) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(t);
  return (
    <section
      className={cn(
        "rounded-2xl p-4",
        dark ? "bg-white/5" : "border border-border bg-card",
        className,
      )}
      aria-live="polite"
    >
      <h3 className={cn("text-sm font-bold", dark ? "text-gold-soft" : "text-primary")}>
        {c.feedH}
      </h3>
      {items.length === 0 ? (
        <p className={cn("mt-3 text-sm", dark ? "text-ivory/70" : "text-muted-foreground")}>
          {c.feedEmpty}
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          {items.map((e) => (
            <li key={e.id} className="vision-rise flex items-start gap-2 text-sm leading-6">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-2 size-2 shrink-0 rounded-full",
                  LAYER_DOT[e.layer],
                  dark && e.layer === "decision" && "bg-gold-soft",
                )}
              />
              <span className="flex-1">
                <span
                  className={cn(
                    "me-1.5 text-xs font-semibold",
                    dark ? "text-gold-soft" : "text-bridge-ink",
                  )}
                >
                  {c.layer[e.layer]}
                </span>
                {text(e)}
              </span>
              <time
                className={cn(
                  "shrink-0 text-xs tabular-nums",
                  dark ? "text-ivory/60" : "text-muted-foreground",
                )}
              >
                {time(e.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** نموذج التبرّع التجريبي: يكتب في المحرّك فتتحرّك الطبقات الثلاث. */
export function DonateForm({
  className,
  defaultTarget = "tirana",
  fixedDonor,
}: {
  className?: string;
  defaultTarget?: string;
  /** الداعم الحاليّ: يُكتب التبرّع باسمه ولا يُسأل عنه. */
  fixedDonor?: string;
}) {
  const { state, dispatch } = useVision();
  const c = useCopy(COPY);
  const currency = useCurrencyName();
  const place = usePlace();
  const [donor, setDonor] = useState("");
  const [amount, setAmount] = useState(5000);
  const [target, setTarget] = useState(defaultTarget);
  const [method, setMethod] = useState<Method>("card");
  const [done, setDone] = useState(false);
  const waiting = state.groups.filter((g) => !isFunded(g));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const isGroup = target.startsWith("demo-g-");
    dispatch({
      type: "donate",
      donor: fixedDonor || donor || c.donorPh.replace(/^.*?: /, ""),
      amount,
      method,
      target: { kind: isGroup ? "group" : "city", id: target },
    });
    setDone(true);
    window.setTimeout(() => setDone(false), 3500);
  };
  const field = "mt-1 min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base";
  return (
    <form
      onSubmit={submit}
      className={cn(
        "rounded-3xl border border-gold/40 bg-card p-5 shadow-[0_18px_40px_-28px_rgb(43_11_20/0.5)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-primary">{c.formH}</h3>
        <span className="rounded-full bg-gold-soft px-3 py-1 text-xs font-semibold text-wine-ink">
          {c.sandbox}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{c.formLead}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {!fixedDonor && (
          <label className="text-sm font-semibold text-foreground">
            {c.donor}
            <input
              className={field}
              value={donor}
              maxLength={40}
              placeholder={c.donorPh}
              onChange={(e) => setDonor(e.target.value)}
            />
          </label>
        )}
        <label className="text-sm font-semibold text-foreground">
          {c.amount} ({currency})
          <input
            className={cn(field, "tabular-nums")}
            type="number"
            inputMode="numeric"
            min={10}
            max={1000000}
            step={10}
            required
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            dir="ltr"
          />
        </label>
        <label className="text-sm font-semibold text-foreground">
          {c.target}
          <select className={field} value={target} onChange={(e) => setTarget(e.target.value)}>
            <optgroup label="—">
              {state.cities.map((x) => (
                <option key={x.id} value={x.id}>
                  {place(x.id)}
                </option>
              ))}
            </optgroup>
            {waiting.length > 0 && (
              <optgroup label="✦">
                {waiting.map((g) => (
                  <option key={g.id} value={g.id}>
                    {place(g.id)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <fieldset className="text-sm font-semibold text-foreground">
          <legend>{c.method}</legend>
          <div className="mt-1 flex gap-2">
            {(["card", "bank"] as const).map((m) => (
              <label
                key={m}
                className={cn(
                  "flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 font-normal",
                  method === m ? "border-wine bg-wine text-ivory" : "border-border bg-card",
                )}
              >
                <input
                  type="radio"
                  name="vision-method"
                  className="sr-only"
                  checked={method === m}
                  onChange={() => setMethod(m)}
                />
                {c[m]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="transition-transform active:scale-[0.97] min-h-11 rounded-full bg-wine px-6 font-semibold text-ivory"
        >
          {c.give}
        </button>
        <p role="status" className="text-sm font-semibold text-primary">
          {done ? c.done : ""}
        </p>
      </div>
    </form>
  );
}

/** اسم الشهر في البيئة: الشهر 0 هو نوفمبر 2026. */
export function monthLabel(m: number, locale: string) {
  const d = new Date(Date.UTC(2026, 10 + m, 1));
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/** «تقدّم شهراً»: الزمن في البيئة — يحرّك الدعم الشهري والجلسات والقياس دفعةً واحدة. */
export function TimeControl() {
  const { state, dispatch, ready } = useVision();
  const c = useCopy(COPY);
  const locale = useLocale();
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="hidden text-xs text-muted-foreground sm:inline" aria-live="polite">
        {ready ? monthLabel(state.month, locale) : ""}
      </span>
      <button
        type="button"
        onClick={() => dispatch({ type: "advanceMonth" })}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-primary transition-[background-color,scale] hover:bg-primary/5 active:scale-[0.96]"
      >
        {c.advance}
        <span aria-hidden="true" className="ltr:hidden">
          ‹
        </span>
        <span aria-hidden="true" className="rtl:hidden">
          ›
        </span>
      </button>
    </div>
  );
}

export function ResetSandbox() {
  const { dispatch } = useVision();
  const c = useCopy(COPY);
  return (
    <button
      type="button"
      onClick={() => {
        if (window.confirm(c.resetConfirm)) dispatch({ type: "reset" });
      }}
      className="min-h-11 text-sm text-muted-foreground underline underline-offset-4 hover:text-primary"
    >
      {c.reset}
    </button>
  );
}

export { totals };
