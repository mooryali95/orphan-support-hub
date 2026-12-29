import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Signature } from "@/components/admin/transfers/parts";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { DESK_CARD, DutyNote, DutyRead, NoteForm } from "@/components/staff/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip } from "@/components/ui/state-chip";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import type { Duty, DutyHolder, DutyRequest } from "@/lib/staff-duties";
import { askStaffDuty, decideStaffDuty, getStaffDuties } from "@/lib/staff-duties.functions";
import { cn } from "@/lib/utils";

export const STAFF_DUTIES_COPY = defineCopy("components/staff/StaffDuties", {
  ar: {
    title: "حسابات مستقلّة عن الإدارة",
    lead: "دوران لحسابٍ ليس مديراً: كلٌّ منهما يفتح شاشته وحدها. يطلب التكليف مديرٌ ويعتمده مديرٌ آخر.",
    duty: { protection: "مسؤول الحماية", accountant: "المحاسب" } as Record<Duty, string>,
    can: {
      protection:
        "يرى البلاغات وبيانات طفلها الأساسية، ويتابع ويصعّد ويغلق ويجمّد الملفّ. لا يرى مالاً ولا كافلين ولا بقيّة الأطفال.",
      accountant:
        "يرى المدفوعات والتحويلات والاستردادات برقمٍ محاسبيّ، ويطابق ويجهّز ويسجّل. لا يعتمد، ولا يرى اسم طفلٍ ولا بلاغ حماية.",
    } as Record<Duty, string>,
    keepAdmin:
      "أبقِ مديراً واحداً على الأقلّ مسؤولَ حماية من «التواصل»: قرار المال على طفلٍ مجمّد ما زال يحتاجه.",
    holders: "من يحمل الدور",
    none: "لم يُكلَّف أحدٌ بعد.",
    since: (d: string) => `منذ ${d}`,
    paused: "متوقّف: صار للحساب دورٌ آخر",
    revoke: "اسحب التكليف",
    revokeWhy: "سبب السحب",
    revokeNow: "يُغلق باب المحاسب في الحال.",
    revokeTwo: "يحتاج اعتماد مديرٍ آخر، ويبقى الباب مفتوحاً حتى يعتمد.",
    asks: "طلباتٌ تنتظر قراراً",
    wants: (d: string) => `تكليفٌ بدور ${d}`,
    unwants: (d: string) => `سحب دور ${d}`,
    by: "طلبه:",
    why: "سبب القرار",
    approve: "اعتمد",
    reject: "ارفض",
    withdraw: "اسحب الطلب",
    mine: "أنت من طلبه، فيعتمده مديرٌ آخر.",
    ask: "كلّف حساباً",
    email: "بريد الحساب",
    emailHint: "حسابٌ مسجَّل ومؤكَّد، وصاحبه فعّل التحقّق بخطوتين.",
    reason: "سبب التكليف",
    send: "اطلب التكليف",
    asked: "أُرسل الطلب، وينتظر مديراً آخر",
    done: "سُحب التكليف",
    decided: { approved: "اعتُمد", rejected: "رُفض الطلب", withdrawn: "سُحب الطلب" },
  },
  en: {
    title: "Accounts separate from administration",
    lead: "Two roles for an account that is not an admin. Each opens its own screen only. One admin asks and another approves.",
    duty: { protection: "Safeguarding officer", accountant: "Accountant" } as Record<Duty, string>,
    can: {
      protection:
        "Sees reports and the basic details of the child concerned, follows up, escalates, closes and freezes the file. Never sees money, sponsors or other children.",
      accountant:
        "Sees payments, transfers and refunds by accounting number, matches, prepares and records. Never approves, and never sees a child's name or a safeguarding report.",
    } as Record<Duty, string>,
    keepAdmin:
      "Keep at least one admin as safeguarding officer under Contact: money decisions on a frozen child still need one.",
    holders: "Who holds the role",
    none: "Nobody is assigned yet.",
    since: (d: string) => `Since ${d}`,
    paused: "Paused: the account gained another role",
    revoke: "Remove the role",
    revokeWhy: "Reason for removing it",
    revokeNow: "The accountant's door closes at once.",
    revokeTwo: "Another admin has to approve, and the door stays open until then.",
    asks: "Requests waiting for a decision",
    wants: (d: string) => `Assign: ${d}`,
    unwants: (d: string) => `Remove: ${d}`,
    by: "Asked by:",
    why: "Reason for the decision",
    approve: "Approve",
    reject: "Reject",
    withdraw: "Withdraw the request",
    mine: "You asked for this, so another admin approves it.",
    ask: "Assign an account",
    email: "Account email",
    emailHint: "A confirmed account whose owner turned on two-step verification.",
    reason: "Reason for assigning it",
    send: "Ask for the assignment",
    asked: "Request sent, waiting for another admin",
    done: "Role removed",
    decided: { approved: "Approved", rejected: "Request rejected", withdrawn: "Request withdrawn" },
  },
});

const KEY = ["staff-duties"];
const DUTIES: readonly Duty[] = ["protection", "accountant"];

/** تكليف الحسابين المستقلّين: من يحمل كلّ دور، وما ينتظر قراراً، وطلبٌ جديد. المنح بمديرين دائماً. */
export default function StaffDuties() {
  const t = useCopy(STAFF_DUTIES_COPY);
  const fetchDuties = useServerFn(getStaffDuties);
  const q = useQuery({ queryKey: KEY, queryFn: () => fetchDuties() });
  // قبل تطبيق الهجرة على القاعدة لا لوحة: لا يُعرض للمدير بابٌ لا يعمل.
  if (q.data && !q.data.ok && q.data.missing) return null;
  return (
    <section
      aria-labelledby="staff-duties"
      className={cn(DESK_CARD, "mt-8 sm:p-6")}
      data-staff-duties
    >
      <h2 id="staff-duties" className="text-lg font-bold">
        {t.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm leading-7 text-muted-foreground">{t.lead}</p>
      <p className="mt-1 max-w-prose text-sm leading-7 text-muted-foreground">{t.keepAdmin}</p>
      <div className="mt-4">
        <DutyRead
          data={q.data}
          failed={q.isError}
          onRetry={() => void q.refetch()}
          children={(d) => (
            <div className="space-y-6">
              {d.requests.length > 0 && (
                <div>
                  <h3 className="font-bold">{t.asks}</h3>
                  <ul className="mt-2 grid gap-3">
                    {d.requests.map((r) => (
                      <Ask key={r.id} r={r} />
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <h3 className="font-bold">{t.holders}</h3>
                {d.holders.length === 0 ? (
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.none}</p>
                ) : (
                  <ul className="mt-1 divide-y divide-border">
                    {d.holders.map((h) => (
                      <Holder key={h.email} h={h} />
                    ))}
                  </ul>
                )}
              </div>
              <New />
            </div>
          )}
        />
      </div>
    </section>
  );
}

function useDuty() {
  const qc = useQueryClient();
  const s = useSend();
  const said = (text: string) => {
    toast.success(text);
    return qc.invalidateQueries({ queryKey: KEY });
  };
  return { ...s, said };
}

function Holder({ h }: { h: DutyHolder }) {
  const t = useCopy(STAFF_DUTIES_COPY);
  const locale = useLocale();
  const ask = useServerFn(askStaffDuty);
  const { busy, refused, setRefused, send, said } = useDuty();
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 leading-7">
          <Signature value={h.who} />
          <span className="block text-muted-foreground">
            {t.duty[h.duty]} · {t.since(formatDate(h.since, locale))}
          </span>
        </span>
        {!h.active && <StateChip tone="warning">{t.paused}</StateChip>}
        {!open && (
          <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
            {t.revoke}
          </Button>
        )}
      </div>
      {open && (
        <NoteForm
          label={t.revokeWhy}
          hint={h.duty === "accountant" ? t.revokeNow : t.revokeTwo}
          submit={t.revoke}
          busy={busy}
          refused={refused}
          onCancel={() => {
            setRefused(null);
            setOpen(false);
          }}
          onSend={(reason) =>
            void send(() =>
              ask({ data: { email: h.email, duty: h.duty, grant: false, reason } }),
            ).then((done) => {
              if (!done) return;
              setOpen(false);
              return said(done.state === "done" ? t.done : t.asked);
            })
          }
        />
      )}
    </li>
  );
}

function Ask({ r }: { r: DutyRequest }) {
  const t = useCopy(STAFF_DUTIES_COPY);
  const decide = useServerFn(decideStaffDuty);
  const { busy, refused, send, said } = useDuty();
  const id = useId();
  const [why, setWhy] = useState("");
  const ready = why.trim().length >= 5 && !busy;
  const go = (approve: boolean) =>
    void send(() => decide({ data: { id: r.id, approve, reason: why.trim() } })).then(
      (done) => done && said(t.decided[done.state]),
    );
  return (
    <li className="space-y-3 rounded-xl border border-border p-4 text-sm leading-7">
      <div>
        <p className="font-bold">{(r.wants ? t.wants : t.unwants)(t.duty[r.duty])}</p>
        <p>
          <Signature value={r.who} />
        </p>
        <p className="break-words">{r.reason}</p>
        {r.by && !r.mine && (
          <p className="text-muted-foreground">
            {t.by} <Signature value={r.by} />
          </p>
        )}
        {r.mine && <p className="text-muted-foreground">{t.mine}</p>}
      </div>
      <div>
        <label htmlFor={id} className="font-bold">
          {t.why}
        </label>
        <Input
          id={id}
          value={why}
          maxLength={500}
          autoComplete="off"
          onChange={(e) => setWhy(e.target.value)}
          className="mt-1 h-11 text-base"
        />
      </div>
      <DutyNote refused={refused} />
      <div className="flex flex-wrap gap-2">
        {!r.mine && (
          <Button className="min-h-11" disabled={!ready} onClick={() => go(true)}>
            {t.approve}
          </Button>
        )}
        <Button variant="outline" className="min-h-11" disabled={!ready} onClick={() => go(false)}>
          {r.mine ? t.withdraw : t.reject}
        </Button>
      </div>
    </li>
  );
}

function New() {
  const t = useCopy(STAFF_DUTIES_COPY);
  const ask = useServerFn(askStaffDuty);
  const { busy, refused, send, said } = useDuty();
  const id = useId();
  const [duty, setDuty] = useState<Duty>("protection");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const ready = email.trim().includes("@") && reason.trim().length >= 5 && !busy;
  return (
    <form
      className="space-y-4 rounded-xl border border-dashed border-border p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        void send(() =>
          ask({ data: { email: email.trim(), duty, grant: true, reason: reason.trim() } }),
        ).then((done) => {
          if (!done) return;
          setEmail("");
          setReason("");
          return said(t.asked);
        });
      }}
    >
      <h3 className="text-base font-bold">{t.ask}</h3>
      <fieldset>
        <legend className="sr-only">{t.ask}</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {DUTIES.map((d) => (
            <label
              key={d}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3 leading-7",
                duty === d ? "border-primary bg-primary/5" : "border-border",
              )}
            >
              <input
                type="radio"
                name={`${id}-duty`}
                checked={duty === d}
                onChange={() => setDuty(d)}
                className="mt-1.5 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-bold">{t.duty[d]}</span>
                <span className="block text-muted-foreground">{t.can[d]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-email`} className="font-bold">
            {t.email}
          </label>
          <Input
            id={`${id}-email`}
            type="email"
            dir="ltr"
            maxLength={254}
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-describedby={`${id}-hint`}
            className="mt-1 h-11 text-start text-base"
          />
          <p id={`${id}-hint`} className="mt-1 leading-6 text-muted-foreground">
            {t.emailHint}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-reason`} className="font-bold">
            {t.reason}
          </label>
          <Input
            id={`${id}-reason`}
            maxLength={500}
            autoComplete="off"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 h-11 text-base"
          />
        </div>
      </div>
      <DutyNote refused={refused} />
      <Button type="submit" className="min-h-11" disabled={!ready}>
        {t.send}
      </Button>
    </form>
  );
}
