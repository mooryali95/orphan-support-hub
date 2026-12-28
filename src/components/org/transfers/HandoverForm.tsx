import { Link } from "@tanstack/react-router";
import { Camera, CircleAlert, CircleCheck, ImageUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Field, RefusalNote } from "@/components/admin/transfers/parts";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { ORG_TRANSFERS_COPY } from "@/components/org/transfers/copy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCopy } from "@/lib/locale";
import { shrinkPhoto } from "@/lib/shrink-photo";
import {
  checkSlip,
  HANDOVER_PROBLEMS,
  lastHanded,
  photoState,
  readMoney,
  riyadhToday,
  SLIP_TYPES,
  type HandoverProblem,
  type OrgRow,
} from "@/lib/transfers";
import { createSlipUpload, markHandover, type TransferResult } from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

/**
 * تسجيل طفلٍ واحد من الهاتف: صورة الإيصال من الكاميرا أوّلاً، ثم يومٌ ومبلغٌ معبّآن. لا يُحفظ شيء قبل
 * الصورة، وما ينقص يُقال في مكانه. المرفوض يُبقي الصورة والحقول، والصورة التي رُفعت لا تُرفع ثانية.
 */
type Shot = { blob: Blob; type: string; url: string | null };

export function HandoverForm({
  row,
  add = false,
  currency,
  sentOn,
  day,
  onSaved,
}: {
  row: OrgRow;
  /** تسليمٌ آخر لأسرةٍ سُلّم لها: يُكتب وحده بيومه وإيصاله. */
  add?: boolean;
  currency: string;
  /** قد تسبق الجهةُ المالَ من عندها: يُقبل كلّ يومٍ من يوم إرساله. */
  sentOn: string;
  /** آخر يومٍ كُتب: عشرون أسرةً في يومٍ واحد لا تُكتب عشرين مرّة. */
  day: string;
  onSaved: (done: {
    day?: string;
    short?: boolean;
    problem?: HandoverProblem;
    rest?: boolean;
  }) => Promise<void>;
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const { busy, refused, send, setRefused } = useSend();
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLButtonElement>(null);
  const why = useRef<HTMLFieldSetElement>(null);
  const uploaded = useRef<{ blob: Blob; path: string } | null>(null);
  const [shot, setShot] = useState<Shot | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [asked, setAsked] = useState(false);
  const [on, setOn] = useState(day);
  // ما لا يُعرف لا يُملأ: قبل أن يُقبل ما وصل لا نصيب يُقترح.
  const [sum, setSum] = useState(() =>
    String(
      (add
        ? row.more
        : row.handed_on != null
          ? lastHanded(row.handed_amount, row.parts)
          : row.due) || "",
    ),
  );
  const [cannot, setCannot] = useState(false);
  const [problem, setProblem] = useState<HandoverProblem | null>(null);
  // أخذت بعض نصيبها ثم غابت: ما سُلّم يبقى كما كُتب، ويُقال إن الباقي وحده تعذّر.
  const rest = add && (row.more ?? 0) > 0 && !row.slip_refused;
  const today = riyadhToday();
  const photo = photoState({ shot: shot !== null, preparing, asked });
  const missing = photo === "missing";

  useEffect(() => () => void (shot?.url && URL.revokeObjectURL(shot.url)), [shot]);
  useEffect(() => {
    if (cannot) why.current?.querySelector("input")?.focus();
  }, [cannot]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setRefused(null);
    setAsked(false);
    setPreparing(true);
    const blob = await shrinkPhoto(file).finally(() => setPreparing(false));
    const type = blob.type || file.type;
    const check = checkSlip(type, blob.size);
    if (!check.ok) return setRefused({ code: check.code, more: {} });
    setShot({ blob, type, url: type.startsWith("image/") ? URL.createObjectURL(blob) : null });
  }

  async function upload(s: Shot): Promise<TransferResult<string>> {
    if (uploaded.current?.blob === s.blob) return { ok: true, data: uploaded.current.path };
    const signed = await createSlipUpload({
      data: { row: row.id, type: s.type, size: s.blob.size },
    });
    if (!signed.ok) return signed;
    const put = await fetch(signed.data.signedUrl, {
      method: "PUT",
      headers: { "content-type": s.type },
      body: s.blob,
    }).catch(() => null);
    if (!put?.ok) return { ok: false, missing: false, error: "upload_failed", more: {} };
    uploaded.current = { blob: s.blob, path: signed.data.path };
    return { ok: true, data: signed.data.path };
  }

  async function save() {
    // من ضغط «إدخال» في حقلٍ والصورة تُجهَّز: الزرّ نفسه يقول ماذا يُنتظر.
    if (preparing) return;
    if (!shot) {
      setAsked(true);
      shoot.current?.focus();
      return;
    }
    const amount = readMoney(sum, currency);
    if (!amount) return setRefused({ code: "bad_amount", more: {} });
    const done = await send(async () => {
      const path = await upload(shot);
      if (!path.ok) return path;
      return markHandover({
        data: { row: row.id, on, amount, currency, path: path.data, ...(add && { again: true }) },
      });
    });
    if (done) await onSaved({ day: on, short: done.short === true });
  }

  async function saveProblem() {
    if (!problem) return why.current?.querySelector("input")?.focus();
    const done = await send(() =>
      markHandover({ data: { row: row.id, problem, ...(rest && { rest }) } }),
    );
    if (done) await onSaved({ problem, rest });
  }

  if (cannot)
    return (
      <form
        className="space-y-3 text-small"
        data-problem-form
        onSubmit={(e) => {
          e.preventDefault();
          void saveProblem();
        }}
      >
        <fieldset ref={why}>
          <legend className="text-body font-bold">{c.cannotTitle}</legend>
          {HANDOVER_PROBLEMS.map((p) => (
            <label key={p} className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
              <input
                type="radio"
                name={`why-${row.id}`}
                className="size-6 shrink-0 accent-primary"
                checked={problem === p}
                onChange={() => setProblem(p)}
              />
              {c.problems[p]}
            </label>
          ))}
        </fieldset>
        {problem && <p className="leading-7">{c.problemLead[problem]}</p>}
        <p>
          <Link
            to="/safeguarding"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
          >
            {c.safeguarding}
          </Link>
        </p>
        <RefusalNote refused={refused} />
        <div className="grid gap-2 sm:flex">
          <Button type="submit" disabled={busy || !problem}>
            {busy ? c.wait : c.saveProblem}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setCannot(false);
              setRefused(null);
            }}
          >
            {c.cancel}
          </Button>
        </div>
      </form>
    );

  return (
    <form
      className="space-y-4 text-small"
      data-handover-form={row.line_no}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-camera
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={files}
        type="file"
        accept={Object.keys(SLIP_TYPES).join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-files
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div
        className={cn(
          "space-y-3 rounded-2xl border-2 border-dashed p-3",
          shot ? "border-primary/50" : missing ? "border-destructive" : "border-border",
        )}
      >
        <p className="flex items-center gap-2 text-body font-bold">
          {shot && <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />}
          {shot ? (shot.url ? c.photoReady : c.pdfReady) : c.photo}
        </p>
        <p role="status" className="empty:hidden">
          {photo === "preparing" && c.preparing}
        </p>
        {shot?.url && (
          <img
            src={shot.url}
            alt={c.photoAlt}
            className="max-h-40 w-auto max-w-full rounded-xl border border-border"
          />
        )}
        {missing && (
          <p
            id={`need-${row.id}`}
            role="alert"
            className="flex items-start gap-2 font-semibold text-destructive"
          >
            <CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
            {c.photoMissing}
          </p>
        )}
        <div className="grid gap-2 sm:flex">
          <Button
            ref={shoot}
            type="button"
            size="lg"
            variant={shot ? "outline" : "default"}
            aria-describedby={missing ? `need-${row.id}` : undefined}
            onClick={() => camera.current?.click()}
          >
            <Camera aria-hidden="true" />
            {shot ? c.again : c.shoot}
          </Button>
          {!shot && (
            <Button type="button" variant="ghost" onClick={() => files.current?.click()}>
              <ImageUp aria-hidden="true" />
              {c.pick}
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={c.handedOn}>
          {(p) => (
            <Input
              {...p}
              type="date"
              className="mt-1"
              min={sentOn}
              max={today}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          )}
        </Field>
        <Field label={c.handedAmount(currency)}>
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
      </div>
      <RefusalNote refused={refused} />
      <div role="status" className="empty:hidden">
        {busy && c.saving}
      </div>
      <div className="grid gap-2 sm:flex">
        <Button
          type="submit"
          size="lg"
          variant={shot ? "default" : "outline"}
          disabled={busy || preparing}
          data-save-handover
        >
          {preparing ? c.preparing : busy ? c.wait : c.save}
        </Button>
        {(row.handed_on === null || rest) && (
          <Button type="button" variant="ghost" data-cannot onClick={() => setCannot(true)}>
            {rest ? c.cannotRest : c.cannot}
          </Button>
        )}
      </div>
    </form>
  );
}
