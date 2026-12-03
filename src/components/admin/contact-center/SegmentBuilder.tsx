import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ATTRIBUTES,
  MAX_CONDITIONS,
  SEGMENT_PURPOSES,
  attributesFor,
  cellText,
  checkRules,
  parseScope,
  segmentError,
  type Condition,
  type Op,
  type SegmentError,
  type SegmentPreview,
  type SegmentPurpose,
  type SegmentRow,
} from "@/lib/contact-center/segments";
import {
  archiveSegment,
  freezeSegment,
  listSegments,
  previewSegment,
  saveSegment,
} from "@/lib/contact-center/segments.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/SegmentBuilder", {
  ar: {
    title: "الشرائح",
    lead: "قواعد على سمات مسموح بها وحدها، بلا أي سمة للطفل. المعاينة أعداد فقط، والأعداد من 1 إلى 4 تُخفى عن فرق الدول. كل عضو يمرّ ببوابة الإرسال، والجهة بلا حساب لا تدخل شريحة تسويق إلا بموافقة صريحة.",
    none: "لا شرائح بعد.",
    add: "شريحة جديدة",
    nameAr: "الاسم العربي",
    nameEn: "الاسم الإنجليزي (اختياري)",
    purpose: "الغرض",
    match: "تطابق",
    all: "كل الشروط",
    any: "أي شرط",
    scope: "الدول (رموز مثل LK PK، فارغ للكل وللمدير وحده)",
    addCond: "أضف شرطاً",
    remove: "احذف",
    value: "القيمة (للقائمة افصل بفاصلة)",
    save: "احفظ",
    cancel: "إلغاء",
    edit: "عدّل",
    preview: "عاين",
    freeze: "جمّد لقطة",
    archive: "أرشف",
    saved: "حُفظ.",
    frozen: "جُمّدت اللقطة.",
    hidden: "أقل من 5",
    matched: "يطابق القواعد",
    eligible: "تسمح له البوابة",
    excluded: "مستبعد بسبب",
    byCountry: "حسب الدولة",
    sample: "عينة مقنّعة",
    lastSnapshot: "آخر لقطة",
    version: "نسخة",
    level: "أدنى مستوى إفصاح",
    purposes: {
      service: "الخدمة",
      impact: "الأثر",
      fundraising: "دعوات الدعم",
      survey: "الاستبيانات",
      partner: "الشركاء",
    } as Record<SegmentPurpose, string>,
    attrs: {
      country: "بلد الجهة",
      payer_country: "بلد الدافع",
      kind: "النوع",
      lifecycle: "مرحلة العلاقة",
      locale: "اللغة",
      active_sponsorships: "عدد الكفالات النشطة",
      claimed: "رُبط دعمه بحساب",
      has_refund: "له استرداد",
      days_since_gift: "أيام منذ آخر عطاء",
    } as Record<string, string>,
    ops: { eq: "يساوي", neq: "لا يساوي", in: "ضمن", gte: "على الأقل", lte: "على الأكثر" } as Record<
      Op,
      string
    >,
    yes: "نعم",
    no: "لا",
    errors: {
      bad_purpose: "الغرض غير مسموح.",
      bad_rules: "شكل القواعد غير صحيح.",
      unknown_attribute: "سمة خارج الكتالوج.",
      attribute_purpose: "هذه السمة غير مسموحة لهذا الغرض.",
      bad_operator: "العملية غير مسموحة لهذه السمة.",
      bad_value: "راجع القيمة.",
      bad_scope: "راجع رموز الدول.",
      not_found: "غير موجودة.",
      forbidden: "دورك لا يسمح بهذا لهذه الدول.",
      email_on_hold: "البريد معلّق على المنصّة، فلا تُجمَّد لقطة الآن.",
      failed: "تعذّر الطلب.",
    } as Record<SegmentError, string>,
  },
  en: {
    title: "Segments",
    lead: "Rules on allowlisted attributes only, with no child attribute. Preview shows counts only, and counts from 1 to 4 are hidden from country teams. Every member passes the send gate, and a contact with no account joins a marketing segment only with explicit consent.",
    none: "No segments yet.",
    add: "New segment",
    nameAr: "Arabic name",
    nameEn: "English name (optional)",
    purpose: "Purpose",
    match: "Match",
    all: "All conditions",
    any: "Any condition",
    scope: "Countries (codes like LK PK; empty means all, admins only)",
    addCond: "Add a condition",
    remove: "Remove",
    value: "Value (comma separated for a list)",
    save: "Save",
    cancel: "Cancel",
    edit: "Edit",
    preview: "Preview",
    freeze: "Freeze a snapshot",
    archive: "Archive",
    saved: "Saved.",
    frozen: "Snapshot frozen.",
    hidden: "under 5",
    matched: "Match the rules",
    eligible: "Allowed by the gate",
    excluded: "Excluded because",
    byCountry: "By country",
    sample: "Masked sample",
    lastSnapshot: "Last snapshot",
    version: "version",
    level: "Minimum disclosure level",
    purposes: {
      service: "Service",
      impact: "Impact",
      fundraising: "Fundraising",
      survey: "Surveys",
      partner: "Partners",
    } as Record<SegmentPurpose, string>,
    attrs: {
      country: "Contact country",
      payer_country: "Payer country",
      kind: "Kind",
      lifecycle: "Lifecycle stage",
      locale: "Language",
      active_sponsorships: "Active sponsorships",
      claimed: "Support claimed",
      has_refund: "Has a refund",
      days_since_gift: "Days since last gift",
    } as Record<string, string>,
    ops: {
      eq: "equals",
      neq: "is not",
      in: "is one of",
      gte: "at least",
      lte: "at most",
    } as Record<Op, string>,
    yes: "Yes",
    no: "No",
    errors: {
      bad_purpose: "Purpose not allowed.",
      bad_rules: "The rules are malformed.",
      unknown_attribute: "Attribute outside the catalog.",
      attribute_purpose: "This attribute is not allowed for this purpose.",
      bad_operator: "Operator not allowed for this attribute.",
      bad_value: "Check the value.",
      bad_scope: "Check the country codes.",
      not_found: "Not found.",
      forbidden: "Your role cannot do this for these countries.",
      email_on_hold: "Email is on hold on the platform, so no snapshot can be frozen now.",
      failed: "The request failed.",
    } as Record<SegmentError, string>,
  },
});

type Row = { attr: string; op: Op; raw: string };
type Draft = {
  id: string | null;
  name_ar: string;
  name_en: string;
  purpose: SegmentPurpose;
  match: "all" | "any";
  rows: Row[];
  scope: string;
};
const EMPTY: Draft = {
  id: null,
  name_ar: "",
  name_en: "",
  purpose: "service",
  match: "all",
  rows: [{ attr: "country", op: "eq", raw: "" }],
  scope: "",
};

function toCondition(r: Row): Condition {
  const a = ATTRIBUTES.find((x) => x.key === r.attr);
  const one = (s: string): string | number | boolean =>
    a?.type === "int"
      ? Number(s)
      : a?.type === "bool"
        ? s === "true"
        : a?.values
          ? s
          : s.toUpperCase();
  if (r.op === "in") {
    const list = r.raw
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => String(one(s)));
    return { attr: r.attr, op: r.op, value: list };
  }
  return { attr: r.attr, op: r.op, value: one(r.raw.trim()) };
}

const fromCondition = (c: Condition): Row => ({
  attr: c.attr,
  op: c.op,
  raw: Array.isArray(c.value) ? c.value.join(", ") : String(c.value),
});

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

/** منشئ الشرائح: حفظ ومعاينة وتجميد، والقاعدة تفحص النطاق والقواعد في كل نداء. */
export default function SegmentBuilder() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listSegments);
  const save = useServerFn(saveSegment);
  const preview = useServerFn(previewSegment);
  const freeze = useServerFn(freezeSegment);
  const archive = useServerFn(archiveSegment);
  const q = useQuery({ queryKey: ["cc-segments"], queryFn: () => list() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [shown, setShown] = useState<SegmentPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const err = (e: string) => t.errors[segmentError(e)];

  const refresh = () => qc.invalidateQueries({ queryKey: ["cc-segments"] });

  async function run<T>(
    fn: () => Promise<{ ok: true; data: T } | { ok: false; error: SegmentError }>,
    done: (d: T) => void,
  ) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(err(r.error));
      done(r.data);
      await refresh();
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  const scope = draft ? parseScope(draft.scope) : null;
  const rules = draft ? { match: draft.match, conditions: draft.rows.map(toCondition) } : null;
  const ruleErr = draft && rules ? checkRules(rules, draft.purpose) : null;
  const valid =
    draft !== null && draft.name_ar.trim().length >= 2 && scope !== "bad" && ruleErr === null;

  const setRow = (i: number, patch: Partial<Row>) =>
    setDraft((d) =>
      d ? { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) } : d,
    );

  return (
    <section
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-segment-builder
    >
      <h3 className="font-bold">{t.title}</h3>
      <p className="mt-1 max-w-prose text-xs leading-5 text-muted-foreground">{t.lead}</p>

      <div className="mt-3" aria-live="polite">
        {q.isLoading || !q.data ? (
          <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
            {null}
          </PanelState>
        ) : !q.data.ok ? (
          <p role="alert" className="text-sm">
            {err(q.data.error)}
          </p>
        ) : q.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.none}</p>
        ) : (
          <ul className="divide-y divide-border">
            {q.data.data.map((s: SegmentRow) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                <span className="font-semibold">{s.name_ar}</span>
                <span className="text-xs text-muted-foreground">
                  {t.purposes[s.purpose]} · {s.country_scope?.join(" ") ?? "*"} · {t.version}{" "}
                  {s.version}
                  {s.last_snapshot
                    ? ` · ${t.lastSnapshot}: ${cellText(s.last_snapshot.count, t.hidden)}`
                    : ""}
                </span>
                <span className="ms-auto flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void run(() => preview({ data: { id: s.id } }), setShown)}
                  >
                    {t.preview}
                  </Button>
                  {s.can_manage && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          setDraft({
                            id: s.id,
                            name_ar: s.name_ar,
                            name_en: s.name_en ?? "",
                            purpose: s.purpose,
                            match: s.rules.match,
                            rows: s.rules.conditions.map(fromCondition),
                            scope: s.country_scope?.join(" ") ?? "",
                          })
                        }
                      >
                        {t.edit}
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => freeze({ data: { id: s.id } }),
                            () => toast.success(t.frozen),
                          )
                        }
                      >
                        {t.freeze}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => archive({ data: { id: s.id } }),
                            () => setShown(null),
                          )
                        }
                      >
                        {t.archive}
                      </Button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {shown && (
        <div className="mt-4 rounded-2xl border border-border p-4 text-sm" data-segment-preview>
          <p>
            {t.matched}: <b>{cellText(shown.matched, t.hidden)}</b> · {t.eligible}:{" "}
            <b>{cellText(shown.eligible, t.hidden)}</b> · {t.level}: {shown.min_level}
          </p>
          {Object.keys(shown.excluded).length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t.excluded}:{" "}
              {Object.entries(shown.excluded)
                .map(([k, v]) => `${k} ${cellText(v, t.hidden)}`)
                .join(" · ")}
            </p>
          )}
          {Object.keys(shown.by_country).length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t.byCountry}:{" "}
              {Object.entries(shown.by_country)
                .map(([k, v]) => `${k} ${cellText(v, t.hidden)}`)
                .join(" · ")}
            </p>
          )}
          {shown.sample.length > 0 && (
            <div className="mt-2">
              <p className="text-xs font-semibold">{t.sample}</p>
              <ul className="mt-1 text-xs" dir="ltr">
                {shown.sample.map((x, i) => (
                  <li key={i}>
                    {x.email_masked ?? "—"} · {x.country ?? "--"} · {x.kind}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {draft ? (
        <div className="mt-4 space-y-3 rounded-2xl border border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs">
              {t.nameAr}
              <Input
                value={draft.name_ar}
                maxLength={120}
                onChange={(e) => setDraft({ ...draft, name_ar: e.target.value })}
              />
            </label>
            <label className="text-xs">
              {t.nameEn}
              <Input
                value={draft.name_en}
                maxLength={120}
                dir="ltr"
                onChange={(e) => setDraft({ ...draft, name_en: e.target.value })}
              />
            </label>
            <label className="text-xs">
              {t.purpose}
              <select
                className={`${sel} block w-full`}
                value={draft.purpose}
                onChange={(e) => setDraft({ ...draft, purpose: e.target.value as SegmentPurpose })}
              >
                {SEGMENT_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {t.purposes[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              {t.match}
              <select
                className={`${sel} block w-full`}
                value={draft.match}
                onChange={(e) => setDraft({ ...draft, match: e.target.value as "all" | "any" })}
              >
                <option value="all">{t.all}</option>
                <option value="any">{t.any}</option>
              </select>
            </label>
          </div>
          <label className="block text-xs">
            {t.scope}
            <Input
              value={draft.scope}
              dir="ltr"
              onChange={(e) => setDraft({ ...draft, scope: e.target.value })}
            />
          </label>
          <ul className="space-y-2">
            {draft.rows.map((r, i) => {
              const a = ATTRIBUTES.find((x) => x.key === r.attr);
              return (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <select
                    className={sel}
                    value={r.attr}
                    aria-label={t.attrs[r.attr] ?? r.attr}
                    onChange={(e) => {
                      const na = ATTRIBUTES.find((x) => x.key === e.target.value);
                      setRow(i, {
                        attr: e.target.value,
                        op: na?.ops[0] ?? "eq",
                        raw: na?.type === "bool" ? "true" : "",
                      });
                    }}
                  >
                    {attributesFor(draft.purpose).map((x) => (
                      <option key={x.key} value={x.key}>
                        {t.attrs[x.key] ?? x.key}
                      </option>
                    ))}
                  </select>
                  <select
                    className={sel}
                    value={r.op}
                    aria-label={t.match}
                    onChange={(e) => setRow(i, { op: e.target.value as Op })}
                  >
                    {(a?.ops ?? []).map((o) => (
                      <option key={o} value={o}>
                        {t.ops[o]}
                      </option>
                    ))}
                  </select>
                  {a?.type === "bool" ? (
                    <select
                      className={sel}
                      value={r.raw}
                      aria-label={t.value}
                      onChange={(e) => setRow(i, { raw: e.target.value })}
                    >
                      <option value="true">{t.yes}</option>
                      <option value="false">{t.no}</option>
                    </select>
                  ) : (
                    <Input
                      className="w-48"
                      value={r.raw}
                      dir="ltr"
                      aria-label={t.value}
                      placeholder={a?.values?.join(", ") ?? (a?.type === "int" ? "0" : "LK")}
                      onChange={(e) => setRow(i, { raw: e.target.value })}
                    />
                  )}
                  {draft.rows.length > 1 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) })
                      }
                    >
                      {t.remove}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {draft.rows.length < MAX_CONDITIONS && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  ...draft,
                  rows: [...draft.rows, { attr: "country", op: "eq", raw: "" }],
                })
              }
            >
              {t.addCond}
            </Button>
          )}
          {ruleErr && <p className="text-xs text-destructive">{t.errors[ruleErr]}</p>}
          {scope === "bad" && <p className="text-xs text-destructive">{t.errors.bad_scope}</p>}
          <div className="flex gap-2">
            <Button
              disabled={!valid || busy}
              onClick={() =>
                rules &&
                scope !== "bad" &&
                void run(
                  () =>
                    save({
                      data: {
                        id: draft.id,
                        name_ar: draft.name_ar,
                        name_en: draft.name_en,
                        purpose: draft.purpose,
                        rules,
                        scope,
                      },
                    }),
                  () => {
                    toast.success(t.saved);
                    setDraft(null);
                  },
                )
              }
            >
              {t.save}
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <Button className="mt-4" size="sm" variant="outline" onClick={() => setDraft(EMPTY)}>
          {t.add}
        </Button>
      )}
    </section>
  );
}
