import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { PanelState } from "@/components/ui/panel-state";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import {
  allErrors,
  clearDeskDraft,
  DESK_ORDER,
  deskKey,
  duplicateHints,
  EMPTY_ENTRY,
  groupDesk,
  loadDeskDraft,
  nextEntry,
  saveDeskDraft,
  type DeskItem,
  type DeskState,
  type DuplicateHint,
  type FastEntry,
  type FastEntryErrors,
  type FastEntryField,
  type KnownRecord,
} from "@/lib/desk/fast-entry";
import { mergeHints } from "@/lib/desk/desk-server";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/desk/data-entry-desk", {
  ar: {
    title: "أعمالي",
    lead: "ما أدخلته وأين وصل. لا تعتمد ما رفعته بنفسك: يحسمه مراجعٌ آخر.",
    states: {
      draft: "مسودّة",
      awaiting: "بانتظار مراجع آخر",
      approved: "معتمد",
      returned: "معاد",
    } as Record<DeskState, string>,
    emptyTitle: "لا أعمال بعد",
    emptyNext: "ابدأ بالإدخال السريع أدناه.",
    noteLabel: "ملاحظة المراجع",
    fixField: "عُد إلى الحقل",
    entryTitle: "إدخال سريع",
    entryLead: "Enter ينقلك للحقل التالي، وCtrl مع Enter يحفظ وينتقل للسجل التالي.",
    fields: {
      displayName: "اسم العرض",
      gender: "الجنس",
      birthYear: "سنة الميلاد",
      region: "المنطقة",
      wamyRef: "رقم سجل الندوة",
      nationalId: "رقم الهوية",
    } as Record<FastEntryField, string>,
    male: "ذكر",
    female: "أنثى",
    choose: "اختر",
    errors: {
      name: "اكتب اسماً من حرفين على الأقل.",
      nameLong: "الاسم أطول من 80 حرفاً.",
      gender: "اختر الجنس.",
      year: "سنة من أربعة أرقام، من 2000 حتى هذا العام.",
      region: "اكتب المنطقة.",
      ref: "حروف لاتينية وأرقام وشرطة قصيرة، من 3 إلى 32.",
      id: "رقم الهوية أطول من 32.",
    } as Record<string, string>,
    same: "يطابق السجل بعد التوحيد",
    near: "قريبٌ من سجل قائم",
    hintNote: "تلميحٌ لا دمج: الربط تقرّه الإدارة في طابور الربط.",
    saveNext: "احفظ وانتقل للتالي",
    clear: "امسح المسودّة",
    secretNote: "رقم الهوية لا يُحفظ في المسودّة؛ يُعاد إدخاله إن أُغلقت الصفحة.",
    expires: (d: string) => `تنتهي المسودّة في ${d}`,
    saved: "حُفظت المسودّة على الخادم في أعمالي",
    saveFailed: "لم تُحفظ المسودّة على الخادم؛ بقيت في هذه الصفحة. أعد المحاولة.",
    resume: "أكمل",
    discard: "احذف",
    editing: "تعدّل مسودّةً محفوظة",
  },
  en: {
    title: "My work",
    lead: "What you entered and where it stands. You never approve your own upload: another reviewer settles it.",
    states: {
      draft: "Draft",
      awaiting: "Awaiting another reviewer",
      approved: "Approved",
      returned: "Returned",
    } as Record<DeskState, string>,
    emptyTitle: "No work yet",
    emptyNext: "Start with fast entry below.",
    noteLabel: "Reviewer note",
    fixField: "Back to the field",
    entryTitle: "Fast entry",
    entryLead: "Enter moves to the next field; Ctrl with Enter saves and moves to the next record.",
    fields: {
      displayName: "Display name",
      gender: "Gender",
      birthYear: "Birth year",
      region: "Region",
      wamyRef: "WAMY record number",
      nationalId: "National ID",
    } as Record<FastEntryField, string>,
    male: "Male",
    female: "Female",
    choose: "Choose",
    errors: {
      name: "Enter a name of at least two letters.",
      nameLong: "The name is longer than 80 letters.",
      gender: "Choose a gender.",
      year: "A four digit year, from 2000 to this year.",
      region: "Enter the region.",
      ref: "Latin letters, digits and hyphens, 3 to 32.",
      id: "The national ID is longer than 32.",
    } as Record<string, string>,
    same: "Matches the record after normalising",
    near: "Close to an existing record",
    hintNote: "A hint, not a merge: linking is approved by the admin team in the link queue.",
    saveNext: "Save and next",
    clear: "Clear draft",
    secretNote: "The national ID is not kept in the draft; enter it again if the page closes.",
    expires: (d: string) => `Draft expires ${d}`,
    saved: "Draft saved to the server in My work",
    saveFailed: "The draft was not saved to the server; it stays on this page. Try again.",
    resume: "Continue",
    discard: "Delete",
    editing: "Editing a saved draft",
  },
});

const TONE: Record<DeskState, ChipTone> = {
  draft: "neutral",
  awaiting: "info",
  approved: "success",
  returned: "warning",
};

const ORDER: readonly FastEntryField[] = [
  "displayName",
  "gender",
  "birthYear",
  "region",
  "wamyRef",
  "nationalId",
];

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * مكتب مدخل البيانات: «أعمالي» بحالاتها الأربع ثم الإدخال السريع بلوحة المفاتيح. كثافةٌ
 * مضغوطة (`data-density="compact"`). لا زرّ اعتماد هنا: من رفع لا يحسم ما رفعه.
 */
export function DataEntryDesk({
  userId,
  country,
  items,
  known,
  pending = false,
  failed = false,
  onRetry,
  onSave,
  onCheckName,
  onResume,
  onDiscard,
}: {
  userId: string;
  country: string;
  items: readonly DeskItem[];
  /** سجلات الدولة القائمة لتلميح التكرار؛ أسماء العرض وحدها */
  known: readonly KnownRecord[];
  pending?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  /** يحفظ المسودّة على الخادم؛ `id` للمسودّة المفتوحة. يعيد false إن لم تُحفظ. */
  onSave: (entry: FastEntry, id: string | null) => boolean | Promise<boolean> | void;
  /** تلميح الخادم على `golden_canon` لسجلات الدولة القائمة. */
  onCheckName?: (name: string) => Promise<DuplicateHint[]>;
  /** يفتح مسودّةً محفوظة في النموذج. */
  onResume?: (id: string) => FastEntry | null;
  onDiscard?: (id: string) => void;
}) {
  const c = useCopy(COPY);
  const key = deskKey(userId, country);
  const [entry, setEntry] = useState<FastEntry>(EMPTY_ENTRY);
  const [touched, setTouched] = useState<Partial<Record<FastEntryField, boolean>>>({});
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [serverHints, setServerHints] = useState<DuplicateHint[]>([]);
  const checked = useRef("");
  const refs = useRef<Partial<Record<FastEntryField, HTMLInputElement | HTMLSelectElement | null>>>(
    {},
  );

  useEffect(() => {
    const s = storage();
    const d = s && loadDeskDraft(s, key);
    if (d) {
      setEntry(d.entry);
      setExpiresAt(d.expiresAt);
    }
  }, [key]);

  useEffect(() => {
    const s = storage();
    if (!s || entry === EMPTY_ENTRY) return;
    const id = window.setTimeout(() => {
      const now = Date.now();
      saveDeskDraft(s, key, entry, now);
      setExpiresAt(now + 3 * 24 * 60 * 60 * 1000);
    }, 400);
    return () => window.clearTimeout(id);
  }, [entry, key]);

  const errors: FastEntryErrors = useMemo(() => allErrors(entry), [entry]);
  const hints = useMemo(
    () =>
      touched.displayName ? mergeHints(serverHints, duplicateHints(entry.displayName, known)) : [],
    [touched.displayName, entry.displayName, known, serverHints],
  );
  const groups = groupDesk(items);

  const set = (f: FastEntryField, v: string) => {
    setEntry((e) => ({ ...e, [f]: v }));
    setNote(null);
  };
  const blur = (f: FastEntryField) => {
    setTouched((t) => ({ ...t, [f]: true }));
    if (f !== "displayName" || !onCheckName) return;
    const name = entry.displayName.trim();
    if (name === checked.current) return;
    checked.current = name;
    if (name.length < 3) return setServerHints([]);
    void onCheckName(name).then(
      (h) => checked.current === name && setServerHints(h),
      () => checked.current === name && setServerHints([]),
    );
  };

  const submit = async () => {
    const all = Object.fromEntries(ORDER.map((f) => [f, true]));
    setTouched(all);
    const first = ORDER.find((f) => errors[f]);
    if (first) {
      refs.current[first]?.focus();
      return;
    }
    const ok = await onSave(entry, editingId);
    if (ok === false) {
      setNote(c.saveFailed);
      return;
    }
    setEditingId(null);
    setServerHints([]);
    checked.current = "";
    const next = nextEntry(entry);
    setEntry(next);
    setTouched({});
    setNote(c.saved);
    const s = storage();
    if (s) clearDeskDraft(s, key);
    setExpiresAt(null);
    refs.current.displayName?.focus();
  };

  const onKey = (f: FastEntryField) => (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) return void submit();
    blur(f);
    const next = ORDER[ORDER.indexOf(f) + 1];
    if (next) refs.current[next]?.focus();
    else void submit();
  };

  const field = (f: FastEntryField, input: (props: object) => React.ReactNode) => {
    const err = touched[f] ? errors[f] : undefined;
    const id = `desk-${f}`;
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="text-sm font-bold">
          {c.fields[f]}
        </label>
        {input({
          id,
          ref: (el: HTMLInputElement | HTMLSelectElement | null) => {
            refs.current[f] = el;
          },
          value: entry[f],
          onBlur: () => blur(f),
          onKeyDown: onKey(f),
          "aria-invalid": err ? true : undefined,
          "aria-describedby": err ? `${id}-err` : undefined,
          className:
            "h-[var(--density-row)] w-full rounded-lg border border-input bg-background px-3 text-sm aria-[invalid=true]:border-destructive",
        })}
        {err && (
          <p id={`${id}-err`} className="text-xs text-destructive">
            {c.errors[err] ?? err}
          </p>
        )}
      </div>
    );
  };

  return (
    <div data-density="compact" className="space-y-8">
      <section aria-labelledby="desk-title" className="space-y-3">
        <h2 id="desk-title" className="text-lg font-bold">
          {c.title}
        </h2>
        <p className="text-sm leading-7 text-muted-foreground">{c.lead}</p>
        <PanelState
          pending={pending}
          failed={failed}
          {...(onRetry ? { onRetry } : {})}
          empty={items.length === 0}
          emptyTitle={c.emptyTitle}
          emptyNext={c.emptyNext}
          shape="rows"
        >
          <div className="space-y-4">
            {DESK_ORDER.filter((s) => groups[s].length > 0).map((s) => (
              <div key={s} data-desk-state={s}>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold">
                  <StateChip tone={TONE[s]}>{c.states[s]}</StateChip>
                  <span className="text-muted-foreground tabular-nums">{groups[s].length}</span>
                </h3>
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {groups[s].map((i) => (
                    <li
                      key={i.id}
                      className="flex min-h-[var(--density-row)] flex-wrap items-center gap-2 px-3 py-1 text-sm"
                    >
                      <span className="font-semibold">{i.label}</span>
                      {s === "returned" && i.note && (
                        <span className="text-muted-foreground">
                          {c.noteLabel}: {i.note}
                        </span>
                      )}
                      {s === "draft" && (onResume || onDiscard) && (
                        <span className="ms-auto flex gap-2">
                          {onResume && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const d = onResume(i.id);
                                if (!d) return;
                                setEntry(d);
                                setEditingId(i.id);
                                setTouched({});
                                setNote(c.editing);
                                refs.current.displayName?.focus();
                              }}
                            >
                              {c.resume}
                            </Button>
                          )}
                          {onDiscard && (
                            <Button size="sm" variant="ghost" onClick={() => onDiscard(i.id)}>
                              {c.discard}
                            </Button>
                          )}
                        </span>
                      )}
                      {s === "returned" && i.field && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="ms-auto"
                          onClick={() => refs.current[i.field as FastEntryField]?.focus()}
                        >
                          {c.fixField}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </PanelState>
      </section>

      <section aria-labelledby="desk-entry" className="space-y-3">
        <h2 id="desk-entry" className="text-lg font-bold">
          {c.entryTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{c.entryLead}</p>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <div className="space-y-2 sm:col-span-2">
            {field("displayName", (p) => (
              <input
                {...p}
                autoComplete="off"
                onChange={(e) => set("displayName", e.target.value)}
              />
            ))}
            {hints.length > 0 && (
              <div role="status" className="rounded-lg border border-warning/50 p-2 text-sm">
                <ul className="space-y-1">
                  {hints.map((h) => (
                    <li key={h.id} className="flex items-center gap-2">
                      <StateChip tone={h.kind === "same" ? "warning" : "info"}>
                        {h.kind === "same" ? c.same : c.near}
                      </StateChip>
                      <span>{h.name}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">{c.hintNote}</p>
              </div>
            )}
          </div>
          {field("gender", (p) => (
            <select {...p} onChange={(e) => set("gender", e.target.value)}>
              <option value="">{c.choose}</option>
              <option value="male">{c.male}</option>
              <option value="female">{c.female}</option>
            </select>
          ))}
          {field("birthYear", (p) => (
            <input
              {...p}
              inputMode="numeric"
              dir="ltr"
              onChange={(e) => set("birthYear", e.target.value)}
            />
          ))}
          {field("region", (p) => (
            <input {...p} onChange={(e) => set("region", e.target.value)} />
          ))}
          {field("wamyRef", (p) => (
            <input {...p} dir="ltr" onChange={(e) => set("wamyRef", e.target.value)} />
          ))}
          {field("nationalId", (p) => (
            <input
              {...p}
              dir="ltr"
              autoComplete="off"
              onChange={(e) => set("nationalId", e.target.value)}
            />
          ))}
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs text-muted-foreground">{c.secretNote}</p>
            {expiresAt && (
              <p className="text-xs text-muted-foreground">
                {c.expires(new Date(expiresAt).toLocaleString())}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit">{c.saveNext}</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  const s = storage();
                  if (s) clearDeskDraft(s, key);
                  setEntry(EMPTY_ENTRY);
                  setEditingId(null);
                  setServerHints([]);
                  checked.current = "";
                  setTouched({});
                  setExpiresAt(null);
                }}
              >
                {c.clear}
              </Button>
              {note && (
                <span role="status" className="text-sm text-primary">
                  {note}
                </span>
              )}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
