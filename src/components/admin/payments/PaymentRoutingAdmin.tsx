import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip } from "@/components/ui/state-chip";
import { Textarea } from "@/components/ui/textarea";
import { parseCountryList } from "@/lib/admin-ops";
import { countryName } from "@/lib/countries";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import {
  copyPaymentRoutes,
  discardPaymentDraft,
  getPaymentAdmin,
  openPaymentDraft,
  publishPaymentDraft,
  returnPaymentDraft,
  savePaymentRoutes,
  stopPaymentProvider,
  submitPaymentDraft,
  type AdminProvider,
  type AdminRouteSet,
  type PaymentAdminOverview,
} from "@/lib/payment-routing.functions";
import {
  normalizeCountry,
  resolveCheckoutOptions,
  routesDirty,
  routeWarnings,
  type ExclusionReason,
  type RouteRow,
} from "@/lib/payment-routes";

/**
 * لوحة توجيه الدفع: المزوّدون وجاهزية أسرارهم بالاسم، ومحرّر طرق كل دولة بأولويةٍ
 * يرتّبها المشرف، ومعاينةٌ كأنك كافلٌ من دولةٍ تختارها، ثم إرسالٌ للاعتماد ونشرٌ بيد
 * مشرفٍ آخر بملاحظة، وكلّه في سجلّ إضافةٍ فقط. (docs/design/payment-routing.ar.md)
 */
const COPY = defineCopy("components/admin/payments/PaymentRoutingAdmin", {
  ar: {
    title: "توجيه الدفع حسب دولة الكافل",
    lead: "لكل دولةٍ طرق دفعٍ مرتّبة تظهر للكافل أوّلاً بعملة تحصيلٍ صريحة. الدولة بلا قاعدة ترث القاعدة العامّة. التغيير مسودةٌ يعتمدها مشرفٌ آخر.",
    providers: "المزوّدون",
    secretsNote: "الأسرار في متغيّرات الخادم وحدها. تظهر هنا بأسمائها وحالها، لا بقيمها.",
    set: "مضبوط",
    missing: "ناقص",
    noCode: "بلا محوّل في الكود",
    readyLive: "جاهز للمال الحقيقي",
    readyTest: "جاهز للاختبار",
    notReady: "غير مهيّأ",
    testOnly: "للاختبار وحده",
    stopped: "موقوف طارئاً",
    stop: "إيقاف طارئ",
    resume: "إعادة التشغيل",
    stopNote: "سبب الإيقاف أو الإعادة",
    routes: "الطرق حسب الدولة",
    published: (v: number) => `المنشور الآن: النسخة ${v}`,
    noPublished: "لا نسخة منشورة.",
    openDraft: "ابدأ مسودة من المنشور",
    draft: (v: number) => `المسودة: النسخة ${v}`,
    pending: (v: number) => `بانتظار الاعتماد: النسخة ${v}`,
    scope: "النطاق",
    defaultScope: "القاعدة العامّة لكل الدول",
    addCountry: "أضف دولة برمزها",
    add: "أضف",
    inherits: "لا قاعدة لهذه الدولة: ترث القاعدة العامّة.",
    provider: "المزوّد",
    method: "رمز الطريقة",
    labelAr: "الاسم بالعربية",
    labelEn: "الاسم بالإنجليزية",
    currency: "عملة التحصيل",
    min: "الحدّ الأدنى",
    max: "الحدّ الأعلى",
    recurring: "يدعم الشهري",
    enabled: "مفعّلة",
    env: "الوضع",
    live: "حقيقي",
    test: "اختبار",
    up: "أعلى",
    down: "أدنى",
    remove: "احذف الطريقة",
    addMethod: "أضف طريقة",
    save: "احفظ طرق هذا النطاق",
    unsaved: "في هذا النطاق تعديلاتٌ لم تُحفظ.",
    discardEdits: "في هذا النطاق تعديلاتٌ لم تُحفظ. أتتركها وتنتقل؟",
    saveFirst: "احفظ تعديلات هذا النطاق أولاً، ثم أرسل للاعتماد.",
    remoteChanged:
      "تغيّرت المسودة على الخادم بعد تعديلك. احفظ لتعتمد تعديلك، أو انتقل لنطاقٍ آخر لتتركه.",
    saved: "حُفظت المسودة",
    failed: "تعذّر الحفظ",
    warnings: "تنبيهات",
    warn: {
      no_default: "لا طريقة مفعّلة في القاعدة العامّة.",
      no_recurring: (s: string) => `${s}: لا طريقة شهرية، فالكفالة الشهرية ترث القاعدة العامّة.`,
      not_ready_live: (s: string, p: string) =>
        `${s}: المزوّد ${p} غير مهيّأ للمال الحقيقي فلن يظهر.`,
    },
    copyTo: "انسخ طرق هذا النطاق إلى دول",
    copyHint:
      "رموز الدول مفصولةً بفاصلة، مثل LK, PK, TH. تُستبدل طرق كل دولةٍ منها في المسودة، ويعتمد النسخة مشرفٌ آخر.",
    copy: "انسخ",
    copyBad: (codes: string) => `رموزٌ غير صالحة أو هي النطاق نفسه: ${codes}`,
    copyConfirm: (n: number) => `ستُستبدل طرق ${n} من الدول في المسودة. أتابع؟`,
    audience: "من يدفع",
    asGuest: "ضيف بلا حساب",
    asAccount: "كافل مسجّل",
    guestNote: "الضيف لا يرى التحويل اليدوي أبداً، ويدفع مرّةً واحدة إلا في الكفالة الشهرية لطفل.",
    preview: "معاينة كأنك كافل",
    previewCountry: "دولة الكافل",
    amount: "المبلغ",
    monthly: "شهري",
    previewOf: (which: string) => `تُعاين ${which}`,
    ofDraft: "المسودة",
    ofPublished: "المنشور",
    best: "الأنسب لبلدك",
    others: "طرق أخرى",
    excluded: "مستبعدة",
    nothing: "لا طريقة تظهر بهذه المدخلات.",
    reason: {
      disabled: "غير مفعّلة",
      provider_stopped: "المزوّد موقوف",
      provider_not_ready: "المزوّد غير مهيّأ",
      wrong_env: "طريقة اختبار",
      currency: "عملة تحصيلٍ أخرى",
      below_min: "دون الحدّ الأدنى",
      above_max: "فوق الحدّ الأعلى",
      not_recurring: "لا تدعم الشهري",
      manual_needs_account: "تحويلٌ يدوي يحتاج حساباً",
    } satisfies Record<ExclusionReason, string>,
    scopeUsed: (s: string) => `النطاق المطبّق: ${s}`,
    submit: "أرسل للاعتماد",
    discard: "تخلَّ عن المسودة",
    returnDraft: "أعدها مسودة",
    publishNote: "ملاحظة النشر (إلزامية)",
    publish: "اعتمد وانشر",
    ownDraft: "شاركتَ في هذه النسخة (إنشاءً أو تعديلاً أو إرسالاً)، فيعتمدها مشرفٌ لم يشارك.",
    done: "تمّ",
    audit: "سجلّ الإعدادات",
    action: {
      draft_open: "فُتحت مسودة",
      routes_save: "عُدّلت طرق",
      draft_submit: "أُرسلت للاعتماد",
      draft_return: "أُعيدت مسودة",
      draft_discard: "أُلغيت مسودة",
      publish: "نُشرت نسخة",
      provider_stop: "أُوقف مزوّد",
      provider_resume: "أُعيد مزوّد",
    } as Record<string, string>,
    error: {
      same_approver: "من أنشأ النسخة أو عدّلها أو أرسلها لا يعتمدها.",
      note_required: "اكتب ملاحظة.",
      default_required: "القاعدة العامّة تحتاج طريقة مفعّلة.",
      test_provider_in_live: "المزوّد التجريبي لا يكون في الوضع الحقيقي.",
      sample_read_only: "العرض للقراءة وحدها.",
      bad_routes: "في الطرق خانةٌ ناقصة أو غير صالحة: راجع المزوّد والطريقة والعملة.",
      bad_scope: "رمز الدولة غير صالح: حرفان كبيران أو القاعدة العامّة.",
      bad_targets: "قائمة الدول غير صالحة: رموزٌ من حرفين غير النطاق نفسه.",
      empty_source: "لا طرق محفوظة في هذا النطاق لتُنسخ. احفظه أولاً.",
      not_draft: "هذه النسخة لم تعد مسودة، حدّث الصفحة.",
      not_open: "هذه النسخة ليست مفتوحة للتعديل.",
      not_pending: "هذه النسخة لا تنتظر الاعتماد.",
    } as Record<string, string>,
  },
  en: {
    title: "Payment routing by supporter country",
    lead: "Each country gets ordered payment methods shown first, with an explicit charge currency. Countries without a rule inherit the default. Changes are drafts approved by another admin.",
    providers: "Providers",
    secretsNote:
      "Secrets live only in server environment variables. They show here by name and state, never by value.",
    set: "Set",
    missing: "Missing",
    noCode: "No adapter in code",
    readyLive: "Ready for live money",
    readyTest: "Ready for testing",
    notReady: "Not configured",
    testOnly: "Test only",
    stopped: "Emergency stopped",
    stop: "Emergency stop",
    resume: "Resume",
    stopNote: "Reason for stopping or resuming",
    routes: "Methods by country",
    published: (v: number) => `Published now: version ${v}`,
    noPublished: "No published version.",
    openDraft: "Start a draft from the published version",
    draft: (v: number) => `Draft: version ${v}`,
    pending: (v: number) => `Awaiting approval: version ${v}`,
    scope: "Scope",
    defaultScope: "Default for every country",
    addCountry: "Add a country by code",
    add: "Add",
    inherits: "No rule for this country: it inherits the default.",
    provider: "Provider",
    method: "Method code",
    labelAr: "Arabic name",
    labelEn: "English name",
    currency: "Charge currency",
    min: "Minimum",
    max: "Maximum",
    recurring: "Supports monthly",
    enabled: "Enabled",
    env: "Mode",
    live: "Live",
    test: "Test",
    up: "Up",
    down: "Down",
    remove: "Remove method",
    addMethod: "Add method",
    save: "Save this scope",
    unsaved: "This scope has unsaved changes.",
    discardEdits: "This scope has unsaved changes. Leave them and switch?",
    saveFirst: "Save this scope's changes first, then submit for approval.",
    remoteChanged:
      "The draft changed on the server after your edit. Save to keep your edit, or switch scope to drop it.",
    saved: "Draft saved",
    failed: "Could not save",
    warnings: "Warnings",
    warn: {
      no_default: "The default has no enabled method.",
      no_recurring: (s: string) =>
        `${s}: no monthly method, so monthly support inherits the default.`,
      not_ready_live: (s: string, p: string) =>
        `${s}: provider ${p} is not configured for live money and will not show.`,
    },
    copyTo: "Copy this scope's methods to countries",
    copyHint:
      "Country codes separated by commas, like LK, PK, TH. Each one's methods are replaced in the draft, and another admin approves the version.",
    copy: "Copy",
    copyBad: (codes: string) => `Invalid codes, or the same scope: ${codes}`,
    copyConfirm: (n: number) =>
      `This replaces the methods of ${n} countries in the draft. Continue?`,
    audience: "Who pays",
    asGuest: "Guest without an account",
    asAccount: "Signed in supporter",
    guestNote:
      "A guest never sees manual transfer, and pays one time except for a monthly child sponsorship.",
    preview: "Preview as a supporter",
    previewCountry: "Supporter country",
    amount: "Amount",
    monthly: "Monthly",
    previewOf: (which: string) => `Previewing the ${which}`,
    ofDraft: "draft",
    ofPublished: "published version",
    best: "Best for your country",
    others: "Other methods",
    excluded: "Excluded",
    nothing: "No method shows for these inputs.",
    reason: {
      disabled: "Disabled",
      provider_stopped: "Provider stopped",
      provider_not_ready: "Provider not configured",
      wrong_env: "Test method",
      currency: "Different charge currency",
      below_min: "Below minimum",
      above_max: "Above maximum",
      not_recurring: "No monthly support",
      manual_needs_account: "Manual transfer needs an account",
    } satisfies Record<ExclusionReason, string>,
    scopeUsed: (s: string) => `Scope applied: ${s}`,
    submit: "Submit for approval",
    discard: "Discard draft",
    returnDraft: "Return to draft",
    publishNote: "Publish note (required)",
    publish: "Approve and publish",
    ownDraft:
      "You took part in this version (created, edited or submitted it), so an admin who did not approves it.",
    done: "Done",
    audit: "Settings log",
    action: {
      draft_open: "Draft opened",
      routes_save: "Methods changed",
      draft_submit: "Submitted for approval",
      draft_return: "Returned to draft",
      draft_discard: "Draft discarded",
      publish: "Version published",
      provider_stop: "Provider stopped",
      provider_resume: "Provider resumed",
    } as Record<string, string>,
    error: {
      same_approver: "Whoever created, edited or submitted a version cannot approve it.",
      note_required: "Write a note.",
      default_required: "The default needs an enabled method.",
      test_provider_in_live: "The sandbox provider cannot be live.",
      sample_read_only: "The demo is read only.",
      bad_routes: "A route has a missing or invalid field: check provider, method and currency.",
      bad_scope: "Invalid country code: two capital letters or the default.",
      bad_targets: "Invalid country list: two letter codes other than this scope.",
      empty_source: "This scope has no saved methods to copy. Save it first.",
      not_draft: "This version is no longer a draft. Refresh the page.",
      not_open: "This version is not open for editing.",
      not_pending: "This version is not awaiting approval.",
    } as Record<string, string>,
  },
});

type T = typeof COPY.ar;
type Result<D> = { ok: true; data: D } | { ok: false; error: string; missing?: boolean };

const blank = (provider: string): RouteRow => ({
  scope: "DEFAULT",
  priority: 0,
  provider,
  method: "card",
  label_ar: "بطاقة",
  label_en: "Card",
  currency: "USD",
  min: null,
  max: null,
  recurring: false,
  enabled: true,
  env: "live",
});

/** أسعار الصرف لعملة العرض: تُحمَّل عند فتح التبويب وحده. */
const FxRatesAdmin = lazy(() => import("@/components/admin/payments/FxRatesAdmin"));
/** مبلغ الكفالة الشهرية لكلّ دولةٍ أساسية: يُحمَّل عند فتح التبويب وحده. */
const SponsorshipAmountsAdmin = lazy(
  () => import("@/components/admin/payments/SponsorshipAmountsAdmin"),
);

export function PaymentRoutingAdmin() {
  const t = useCopy(COPY);
  const fetchAdmin = useDataFn("payments.admin", getPaymentAdmin);
  const key = useDataKey(["payment-admin"]);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => fetchAdmin() as Promise<Result<PaymentAdminOverview>>,
  });
  const overview = data && data.ok ? data.data : null;

  return (
    <section className="space-y-8" data-payment-routing>
      <header>
        <h2 className="text-lg font-bold">{t.title}</h2>
        <p className="text-muted-foreground mt-1 max-w-prose text-sm leading-6">{t.lead}</p>
      </header>
      <PanelState
        pending={isPending}
        failed={isError || (data ? !data.ok : false)}
        onRetry={() => void refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {overview && (
        <>
          <Providers t={t} providers={overview.providers} />
          <Routes t={t} overview={overview} />
          <Suspense fallback={null}>
            <FxRatesAdmin />
          </Suspense>
          <Suspense fallback={null}>
            <SponsorshipAmountsAdmin />
          </Suspense>
          <Audit t={t} rows={overview.audit} />
        </>
      )}
    </section>
  );
}

function useMutate() {
  const qc = useQueryClient();
  const key = useDataKey(["payment-admin"]);
  return async (run: () => Promise<Result<unknown>>, t: T) => {
    try {
      const res = await run();
      if (!res.ok) {
        toast.error(t.error[res.error] ?? `${t.failed} (${res.error})`);
        return false;
      }
      toast.success(t.done);
      await qc.invalidateQueries({ queryKey: key });
      return true;
    } catch {
      toast.error(t.failed);
      return false;
    }
  };
}

function Providers({ t, providers }: { t: T; providers: AdminProvider[] }) {
  const locale = useLocale();
  const stop = useDataFn("payments.admin.stop", stopPaymentProvider);
  const mutate = useMutate();
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  return (
    <div>
      <h3 className="font-bold">{t.providers}</h3>
      <p className="text-muted-foreground mt-1 text-xs">{t.secretsNote}</p>
      <ul className="mt-3 space-y-3">
        {providers.map((p) => (
          <li key={p.id} className="border-border bg-card rounded-2xl border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{locale === "ar" ? p.label_ar : p.label_en}</span>
              <code className="text-muted-foreground text-xs">{p.id}</code>
              {!p.registered && <StateChip tone="danger">{t.noCode}</StateChip>}
              {p.test_only && <StateChip tone="info">{t.testOnly}</StateChip>}
              {p.stopped && <StateChip tone="danger">{t.stopped}</StateChip>}
              {p.ready.live ? (
                <StateChip tone="success">{t.readyLive}</StateChip>
              ) : p.ready.test ? (
                <StateChip tone="info">{t.readyTest}</StateChip>
              ) : (
                <StateChip tone="warning">{t.notReady}</StateChip>
              )}
              <Button
                size="sm"
                variant="outline"
                className="ms-auto"
                aria-expanded={noteFor === p.id}
                onClick={() => {
                  setNoteFor(noteFor === p.id ? null : p.id);
                  setNote("");
                }}
              >
                {p.stopped ? t.resume : t.stop}
              </Button>
            </div>
            {p.secrets.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                {p.secrets.map((s) => (
                  <li key={s.name} className="flex items-center gap-1">
                    <code dir="ltr">{s.name}</code>
                    <StateChip tone={s.set ? "success" : "warning"}>
                      {s.set ? t.set : t.missing}
                    </StateChip>
                  </li>
                ))}
              </ul>
            )}
            {noteFor === p.id && (
              <div className="mt-3 space-y-2">
                <Textarea
                  rows={2}
                  aria-label={t.stopNote}
                  placeholder={t.stopNote}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  size="sm"
                  variant={p.stopped ? "default" : "destructive"}
                  disabled={note.trim().length < 3}
                  onClick={async () => {
                    const ok = await mutate(
                      () => stop({ data: { provider: p.id, stopped: !p.stopped, note } }),
                      t,
                    );
                    if (ok) setNoteFor(null);
                  }}
                >
                  {p.stopped ? t.resume : t.stop}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function scopeLabel(scope: string, t: T, locale: string) {
  return scope === "DEFAULT" ? t.defaultScope : `${countryName(scope, locale)} (${scope})`;
}

function Routes({ t, overview }: { t: T; overview: PaymentAdminOverview }) {
  const locale = useLocale();
  const open = useDataFn("payments.admin.open", openPaymentDraft);
  const save = useDataFn("payments.admin.save", savePaymentRoutes);
  const submit = useDataFn("payments.admin.submit", submitPaymentDraft);
  const discard = useDataFn("payments.admin.discard", discardPaymentDraft);
  const back = useDataFn("payments.admin.return", returnPaymentDraft);
  const publish = useDataFn("payments.admin.publish", publishPaymentDraft);
  const copyRoutes = useDataFn("payments.admin.copy", copyPaymentRoutes);
  const mutate = useMutate();
  const [copyText, setCopyText] = useState("");

  const { draft, published } = overview;
  const source = draft ?? published;
  const routes = useMemo(() => source?.routes ?? [], [source]);
  const editable = draft?.status === "draft";
  const scopes = useMemo(
    () => [
      "DEFAULT",
      ...[...new Set(routes.map((r) => r.scope))].filter((s) => s !== "DEFAULT").sort(),
    ],
    [routes],
  );
  const [scope, setScope] = useState("DEFAULT");
  const [extra, setExtra] = useState<string[]>([]);
  const [newCode, setNewCode] = useState("");
  const baseline = useMemo(
    () => routes.filter((r) => r.scope === scope).sort((a, b) => a.priority - b.priority),
    [routes, scope],
  );
  const [rows, setRows] = useState<RouteRow[]>(baseline);
  // ما حُمّل في المحرّر ولأيّ نطاق: إعادة الجلب لا تمسح تعديلاً لم يُحفظ.
  const [loaded, setLoaded] = useState<{ scope: string; rows: RouteRow[] }>({
    scope,
    rows: baseline,
  });
  const dirty = editable && loaded.scope === scope && routesDirty(rows, loaded.rows);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [remoteChanged, setRemoteChanged] = useState(false);
  useEffect(() => {
    // المحفوظ صار ما في المحرّر (بعد الحفظ): لا تعديل معلّق.
    if (dirtyRef.current && loaded.scope === scope && routesDirty(rowsRef.current, baseline)) {
      setRemoteChanged(routesDirty(baseline, loaded.rows));
      return;
    }
    setRows(baseline);
    setLoaded({ scope, rows: baseline });
    setRemoteChanged(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- يُعاد التحميل بتغيّر المحفوظ وحده
  }, [baseline, scope]);
  /** تغيير النطاق يسأل قبل أن يترك تعديلاً لم يُحفظ. */
  const changeScope = (next: string) => {
    if (next === scope) return;
    if (dirty && !window.confirm(t.discardEdits)) return;
    dirtyRef.current = false;
    setScope(next);
  };
  const ready = (id: string) => overview.providers.find((p) => p.id === id)?.ready.live ?? false;
  const warnings = routeWarnings(routes, ready);
  const [note, setNote] = useState("");

  const update = (i: number, patch: Partial<RouteRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  return (
    <div className="space-y-4">
      <h3 className="font-bold">{t.routes}</h3>
      <p className="text-sm">
        {published ? t.published(published.version) : t.noPublished}
        {draft && (
          <span className="ms-2">
            <StateChip tone={draft.status === "pending" ? "warning" : "info"}>
              {draft.status === "pending" ? t.pending(draft.version) : t.draft(draft.version)}
            </StateChip>
          </span>
        )}
      </p>
      {!draft && (
        <Button size="sm" onClick={() => void mutate(() => open(), t)}>
          {t.openDraft}
        </Button>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="text-muted-foreground block text-xs">{t.scope}</span>
          <select
            className="border-border bg-background min-h-11 rounded-lg border px-2"
            value={scope}
            onChange={(e) => changeScope(e.target.value)}
          >
            {[...scopes, ...extra.filter((c) => !scopes.includes(c))].map((s) => (
              <option key={s} value={s}>
                {scopeLabel(s, t, locale)}
              </option>
            ))}
          </select>
        </label>
        {editable && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const code = normalizeCountry(newCode);
              if (!code) return;
              if (dirty && !window.confirm(t.discardEdits)) return;
              dirtyRef.current = false;
              setExtra((x) => [...new Set([...x, code])]);
              setScope(code);
              setNewCode("");
            }}
          >
            <label className="text-sm">
              <span className="text-muted-foreground block text-xs">{t.addCountry}</span>
              <Input
                dir="ltr"
                className="w-20 uppercase"
                maxLength={2}
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
              />
            </label>
            <Button type="submit" size="sm" variant="outline">
              {t.add}
            </Button>
          </form>
        )}
      </div>

      {dirty && (
        <p
          role="status"
          className="border-warning/50 bg-warning/10 rounded-2xl border p-3 text-sm font-bold"
          data-routes-dirty
        >
          {remoteChanged ? t.remoteChanged : t.unsaved}
        </p>
      )}
      {rows.length === 0 && scope !== "DEFAULT" && (
        <p className="text-muted-foreground text-sm">{t.inherits}</p>
      )}
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <li
            key={`${r.provider}:${r.method}:${i}`}
            className="border-border rounded-2xl border p-3"
          >
            <fieldset disabled={!editable} className="grid gap-2 sm:grid-cols-4">
              <legend className="sr-only">{`${i + 1}`}</legend>
              <span className="text-primary text-sm font-bold sm:col-span-4">{i + 1}</span>
              <Field label={t.provider}>
                <select
                  className="border-border bg-background min-h-11 w-full rounded-lg border px-2"
                  value={r.provider}
                  onChange={(e) => update(i, { provider: e.target.value })}
                >
                  {overview.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t.method}>
                <Input
                  dir="ltr"
                  value={r.method}
                  onChange={(e) => update(i, { method: e.target.value })}
                />
              </Field>
              <Field label={t.labelAr}>
                <Input
                  value={r.label_ar}
                  onChange={(e) => update(i, { label_ar: e.target.value })}
                />
              </Field>
              <Field label={t.labelEn}>
                <Input
                  dir="ltr"
                  value={r.label_en}
                  onChange={(e) => update(i, { label_en: e.target.value })}
                />
              </Field>
              <Field label={t.currency}>
                <Input
                  dir="ltr"
                  maxLength={3}
                  value={r.currency}
                  onChange={(e) => update(i, { currency: e.target.value.toUpperCase() })}
                />
              </Field>
              <Field label={t.min}>
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  value={r.min ?? ""}
                  onChange={(e) =>
                    update(i, { min: e.target.value === "" ? null : Number(e.target.value) })
                  }
                />
              </Field>
              <Field label={t.max}>
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  value={r.max ?? ""}
                  onChange={(e) =>
                    update(i, { max: e.target.value === "" ? null : Number(e.target.value) })
                  }
                />
              </Field>
              <Field label={t.env}>
                <select
                  className="border-border bg-background min-h-11 w-full rounded-lg border px-2"
                  value={r.env ?? "live"}
                  onChange={(e) => update(i, { env: e.target.value === "test" ? "test" : "live" })}
                >
                  <option value="live">{t.live}</option>
                  <option value="test">{t.test}</option>
                </select>
              </Field>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={r.recurring}
                  onChange={(e) => update(i, { recurring: e.target.checked })}
                />
                {t.recurring}
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={r.enabled !== false}
                  onChange={(e) => update(i, { enabled: e.target.checked })}
                />
                {t.enabled}
              </label>
              <div className="flex items-center gap-1 sm:col-span-2">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t.up}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t.down}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t.remove}
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      {editable && draft && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRows((rs) => [...rs, { ...blank("creem"), scope }])}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t.addMethod}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              void mutate(
                () =>
                  save({
                    data: {
                      set: draft.id,
                      scope,
                      routes: rows.map((r) => ({
                        provider: r.provider,
                        method: r.method,
                        label_ar: r.label_ar,
                        label_en: r.label_en,
                        currency: r.currency,
                        min: r.min,
                        max: r.max,
                        recurring: r.recurring,
                        enabled: r.enabled !== false,
                        env: r.env ?? "live",
                      })),
                    },
                  }),
                t,
              )
            }
          >
            {t.save}
          </Button>
        </div>
      )}

      {editable && draft && rows.length > 0 && (
        <form
          className="border-border space-y-2 rounded-2xl border p-3"
          data-routes-copy
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty) return void toast.error(t.saveFirst);
            const { codes, bad } = parseCountryList(copyText, scope);
            if (bad.length > 0) return void toast.error(t.copyBad(bad.join(", ")));
            if (codes.length === 0 || !window.confirm(t.copyConfirm(codes.length))) return;
            void mutate(
              () => copyRoutes({ data: { set: draft.id, from: scope, to: codes } }),
              t,
            ).then((ok) => ok && setCopyText(""));
          }}
        >
          <label className="block text-sm">
            <span className="font-bold">{t.copyTo}</span>
            <span className="text-muted-foreground block text-xs leading-5">{t.copyHint}</span>
            <Input
              dir="ltr"
              className="mt-1 uppercase"
              value={copyText}
              onChange={(e) => setCopyText(e.target.value)}
            />
          </label>
          <Button type="submit" size="sm" variant="outline" disabled={!copyText.trim()}>
            {t.copy}
          </Button>
        </form>
      )}

      {warnings.length > 0 && (
        <div
          role="status"
          className="border-warning/50 bg-warning/10 rounded-2xl border p-3 text-sm"
        >
          <p className="font-bold">{t.warnings}</p>
          <ul className="mt-1 list-inside list-disc">
            {warnings.map((w, i) => (
              <li key={i}>
                {w.kind === "no_default"
                  ? t.warn.no_default
                  : w.kind === "no_recurring"
                    ? t.warn.no_recurring(scopeLabel(w.scope, t, locale))
                    : t.warn.not_ready_live(scopeLabel(w.scope, t, locale), w.provider)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Preview t={t} routes={routes} ready={ready} isDraft={Boolean(draft)} />

      {draft && (
        <div className="border-border space-y-2 rounded-2xl border p-4">
          {draft.status === "draft" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  // لا يُرسل للاعتماد غير ما حُفظ: تعديلٌ معلّق يُرفض الإرسال معه.
                  if (dirty) return void toast.error(t.saveFirst);
                  void mutate(() => submit({ data: { set: draft.id } }), t);
                }}
              >
                {t.submit}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void mutate(() => discard({ data: { set: draft.id } }), t)}
              >
                {t.discard}
              </Button>
            </div>
          ) : (
            <>
              {tookPart(draft, overview.me) && (
                <p className="text-muted-foreground text-sm">{t.ownDraft}</p>
              )}
              <Textarea
                rows={2}
                aria-label={t.publishNote}
                placeholder={t.publishNote}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={tookPart(draft, overview.me) || note.trim().length < 3}
                  onClick={() => void mutate(() => publish({ data: { set: draft.id, note } }), t)}
                >
                  {t.publish}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void mutate(() => back({ data: { set: draft.id, note } }), t)}
                >
                  {t.returnDraft}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="text-sm">
      <span className="text-muted-foreground block text-xs">{label}</span>
      {children}
    </label>
  );
}

function Preview({
  t,
  routes,
  ready,
  isDraft,
}: {
  t: T;
  routes: RouteRow[];
  ready: (id: string) => boolean;
  isDraft: boolean;
}) {
  const locale = useLocale();
  const [country, setCountry] = useState("EG");
  const [amount, setAmount] = useState("50");
  const [currency, setCurrency] = useState("USD");
  const [monthly, setMonthly] = useState(false);
  const [audience, setAudience] = useState<"guest" | "account">("account");
  const out = resolveCheckoutOptions({
    routes,
    country,
    amount: Number(amount) || 0,
    currency,
    recurring: monthly,
    ready,
    audience,
  });
  const name = (r: { label_ar: string; label_en: string; provider: string }) =>
    `${locale === "ar" ? r.label_ar : r.label_en} (${r.provider})`;
  return (
    <div className="border-border bg-card space-y-3 rounded-2xl border p-4" data-payment-preview>
      <h4 className="font-bold">{t.preview}</h4>
      <p className="text-muted-foreground text-xs">
        {t.previewOf(isDraft ? t.ofDraft : t.ofPublished)}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t.previewCountry}>
          <Input
            dir="ltr"
            className="w-20 uppercase"
            maxLength={2}
            value={country}
            onChange={(e) => setCountry(e.target.value.toUpperCase())}
          />
        </Field>
        <Field label={t.amount}>
          <Input
            dir="ltr"
            className="w-28"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label={t.currency}>
          <Input
            dir="ltr"
            className="w-20"
            maxLength={3}
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} />
          {t.monthly}
        </label>
        <Field label={t.audience}>
          <select
            className="border-border bg-background min-h-11 rounded-lg border px-2"
            value={audience}
            onChange={(e) => setAudience(e.target.value === "guest" ? "guest" : "account")}
            data-preview-audience
          >
            <option value="account">{t.asAccount}</option>
            <option value="guest">{t.asGuest}</option>
          </select>
        </Field>
      </div>
      {audience === "guest" && <p className="text-muted-foreground text-xs">{t.guestNote}</p>}
      <p className="text-sm">{t.scopeUsed(scopeLabel(out.scope, t, locale))}</p>
      {out.featured.length === 0 && <p className="text-muted-foreground text-sm">{t.nothing}</p>}
      {out.featured.length > 0 && (
        <div>
          <p className="text-muted-foreground text-xs">{t.best}</p>
          <ol className="mt-1 list-inside list-decimal text-sm">
            {out.featured.map((o) => (
              <li key={`${o.provider}:${o.method}`}>{name(o)}</li>
            ))}
          </ol>
        </div>
      )}
      {out.others.length > 0 && (
        <div>
          <p className="text-muted-foreground text-xs">{t.others}</p>
          <ul className="mt-1 text-sm">
            {out.others.map((o) => (
              <li key={`${o.provider}:${o.method}`}>{name(o)}</li>
            ))}
          </ul>
        </div>
      )}
      {out.excluded.length > 0 && (
        <div>
          <p className="text-muted-foreground text-xs">{t.excluded}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {out.excluded.map((e, i) => (
              <li key={i}>
                {name(e.route)} <span className="text-muted-foreground">({e.route.scope})</span>:{" "}
                {t.reason[e.reason]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Audit({ t, rows }: { t: T; rows: PaymentAdminOverview["audit"] }) {
  const locale = useLocale();
  if (rows.length === 0) return null;
  return (
    <div>
      <h3 className="font-bold">{t.audit}</h3>
      <ul className="mt-2 space-y-1 text-sm">
        {rows.map((a, i) => (
          <li key={i} className="flex flex-wrap gap-2">
            <span className="text-muted-foreground">{formatDate(a.at, locale)}</span>
            <span>{t.action[a.action] ?? a.action}</span>
            {a.detail.scope && <code>{a.detail.scope}</code>}
            {a.detail.provider && <code>{a.detail.provider}</code>}
            {a.detail.note && <span className="text-muted-foreground">{a.detail.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default PaymentRoutingAdmin;

/** أربع عيون: المنشئ وكلّ محرّر والمُرسِل لا يعتمدون (القاعدة تفرضها، وهذا للعرض). */
function tookPart(set: AdminRouteSet, me: string | null): boolean {
  if (!me) return true;
  return set.created_by === me || set.submitted_by === me || (set.editors ?? []).includes(me);
}
