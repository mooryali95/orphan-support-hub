import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Field, RefusalNote, Said, Signature, Who } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { refusedBy, SELECT, useSaid, useSend } from "@/components/admin/transfers/use-transfer";
import { TRANSFER_WAYS_COPY } from "@/components/admin/transfers/ways.copy";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { StateChip } from "@/components/ui/state-chip";
import { formatDate, isolate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { recentMonths, riyadhToday, type FeePolicy } from "@/lib/transfers";
import {
  decideTransferSetting,
  getTransferSettings,
  proposeTransferSetting,
  type SettingPerson,
  type TransferSetting,
  type TransferSettingsView,
} from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

/**
 * إعداد التحويل لدولة: الجهة، ومن يتحمّل الرسوم، والأشخاص بأدوارهم الثلاثة. يقترحه مشرف ويفعّله آخر.
 * من اختير في خطوةٍ لا يُختار في أخرى، ومن لا تحقّق بخطوتين له يُقال ذلك قبل الاقتراح لا بعده.
 */
const GROUPS = ["preparers", "approvers", "confirmers"] as const;
type Group = (typeof GROUPS)[number];
type Person = TransferSettingsView["people"][number];

const fits = (g: Group, p: Person, country: string) =>
  p.role === "admin" ||
  (g !== "approvers" &&
    p.country === country &&
    (p.role === "supervisor" || (g === "preparers" && p.role === "data_entry")));

type Names = TransferSettingsView["names"];

function People({ people, names }: { people: SettingPerson[] | null; names: Names }) {
  const c = useCopy(TRANSFERS_COPY);
  return (
    <ul>
      {(people ?? []).map((p) => (
        <li key={p.id}>
          <Who name={names[p.id]} mail={p.email} />
          {!p.factor && <b className="text-destructive"> · {c.noFactor}</b>}
        </li>
      ))}
    </ul>
  );
}

function Form({
  view,
  country,
  onDone,
  onCancel,
}: {
  view: TransferSettingsView;
  country: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const ways = useCopy(TRANSFER_WAYS_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const first = useRef<HTMLSelectElement>(null);
  const orgs = view.orgs.filter((o) => o.country === country);
  const months = recentMonths(riyadhToday(), 12);
  const [org, setOrg] = useState(orgs.length === 1 ? (orgs[0]?.id ?? "") : "");
  const [fee, setFee] = useState<FeePolicy>("wamy_bears");
  const [account, setAccount] = useState("");
  const [start, setStart] = useState(months[0] ?? "");
  const [days, setDays] = useState("35");
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<Record<string, Group | undefined>>({});
  const ids = (g: Group) => Object.keys(picked).filter((k) => picked[k] === g);
  useEffect(() => first.current?.focus(), []);
  if (orgs.length === 0) return <p className="leading-7">{c.noOrgs}</p>;
  return (
    <form
      className="space-y-5 rounded-2xl border border-border bg-muted/40 p-4"
      data-setting-form
      onSubmit={(e) => {
        e.preventDefault();
        void send(() =>
          proposeTransferSetting({
            data: {
              country,
              org,
              feePolicy: fee,
              accountRef: account,
              startMonth: start,
              preparers: ids("preparers"),
              approvers: ids("approvers"),
              confirmers: ids("confirmers"),
              days: Number(days) || 0,
              reason,
            },
          }),
        ).then((done) => done && onDone());
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={c.org}>
          {(p) => (
            <select
              {...p}
              ref={first}
              required
              className={SELECT}
              value={org}
              onChange={(e) => setOrg(e.target.value)}
            >
              <option value="">{c.choose}</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={c.accountRef} hint={c.accountHint}>
          {(p) => (
            <Input
              {...p}
              className="mt-1"
              autoComplete="off"
              maxLength={80}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            />
          )}
        </Field>
      </div>
      <fieldset className="space-y-1">
        <legend className="font-semibold">{c.feePolicy}</legend>
        {(["wamy_bears", "deducted"] as const).map((x) => (
          <label key={x} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name="fee"
              className="size-5 shrink-0 accent-primary"
              checked={fee === x}
              onChange={() => setFee(x)}
            />
            {x === "wamy_bears" ? c.fee_wamy : c.fee_deducted}
          </label>
        ))}
      </fieldset>
      {GROUPS.map((g) => {
        const list = view.people.filter((p) => fits(g, p, country));
        return (
          <fieldset key={g} className="space-y-1" data-group={g}>
            <legend className="font-semibold">
              {c.who[g].title}{" "}
              <span className="font-normal text-muted-foreground">({c.who[g].hint})</span>
            </legend>
            {g === "approvers" && (
              <p className="max-w-3xl leading-7" data-two-approvers>
                {ways.twoApprovers}
              </p>
            )}
            {list.length === 0 && <p className="text-muted-foreground">{c.noPeople}</p>}
            {list.map((p) => {
              const elsewhere = picked[p.id] !== undefined && picked[p.id] !== g;
              return (
                <label
                  key={p.id}
                  className={cn(
                    "flex min-h-11 items-center gap-3",
                    elsewhere ? "cursor-default text-muted-foreground" : "cursor-pointer",
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    checked={picked[p.id] === g}
                    disabled={elsewhere}
                    onChange={(e) =>
                      setPicked((v) => ({ ...v, [p.id]: e.target.checked ? g : undefined }))
                    }
                  />
                  <span className="min-w-0">
                    <Who name={view.names[p.id]} mail={p.email} />{" "}
                    <span className="text-muted-foreground">
                      {" · "}
                      {c.role[p.role]}
                      {elsewhere && ` · ${c.takenIn}`}
                    </span>
                    {!p.factor && <b className="text-destructive"> · {c.noFactor}</b>}
                  </span>
                </label>
              );
            })}
          </fieldset>
        );
      })}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={c.startMonth}>
          {(p) => (
            <select
              {...p}
              className={SELECT}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m, locale)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={`${c.days} (${c.daysUnit})`}>
          {(p) => (
            <Input
              {...p}
              type="number"
              min={7}
              max={90}
              className="mt-1"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label={c.reason} hint={c.reasonHint}>
        {(p) => (
          <Input
            {...p}
            className="mt-1"
            maxLength={500}
            autoComplete="off"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </Field>
      <RefusalNote refused={refused} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? c.wait : c.propose}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {c.cancelForm}
        </Button>
      </div>
    </form>
  );
}

function Setting({
  s,
  view,
  onDone,
}: {
  s: TransferSetting;
  view: TransferSettingsView;
  onDone: (note: string) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const ways = useCopy(TRANSFER_WAYS_COPY);
  const locale = useLocale();
  const yes = useSend();
  const no = useSend();
  const [known, setKnown] = useState(false);
  const decider = view.deciders?.[s.id];
  const decide = (activate: boolean, x: typeof yes) => async (reason: string) => {
    const done = await x.send(() =>
      decideTransferSetting({ data: { id: s.id, activate, reason, known } }),
    );
    if (done) onDone(activate ? c.activated : c.refused);
    return done !== null;
  };
  return (
    <li className="space-y-3 rounded-2xl border border-border p-4" data-setting={s.status}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-body font-bold">
          <bdi>{s.org}</bdi>
        </p>
        <StateChip
          className="text-caption"
          tone={s.status === "active" ? "success" : s.status === "proposed" ? "warning" : "neutral"}
        >
          {c.settingStatus[s.status]}
        </StateChip>
      </div>
      <p className="leading-7 text-muted-foreground">
        {s.fee_policy === "wamy_bears" ? c.fee_wamy : c.fee_deducted} ·{" "}
        <bdi>{s.bank_account_ref}</bdi> · {monthLabel(s.start_month.slice(0, 7), locale)} ·{" "}
        {c.alertAfter(s.unbatched_days)}
      </p>
      {["proposed", "active"].includes(s.status) && s.approvers?.length === 1 && (
        <p
          className="rounded-2xl border border-warning/50 bg-warning/10 p-4 leading-7"
          data-one-approver
        >
          {ways.oneApprover}
        </p>
      )}
      <dl className="grid gap-3 sm:grid-cols-3">
        {GROUPS.map((g) => (
          <div key={g}>
            <dt className="font-semibold">{c.who[g].title}</dt>
            <dd>
              <People people={s[g]} names={view.names} />
            </dd>
          </div>
        ))}
      </dl>
      {s.status === "active" && s.decided_at && decider && (
        <p className="text-muted-foreground" data-activated-by>
          {c.activatedBy(formatDate(s.decided_at, locale))} <Signature value={decider} />
        </p>
      )}
      {s.status === "proposed" && (
        <>
          <p className="text-muted-foreground">
            {s.mine
              ? c.proposedMine
              : c.proposedBy(
                  [view.proposers[s.id] && isolate(view.proposers[s.id]), s.proposed_by]
                    .filter(Boolean)
                    .join(" ") || c.role.admin,
                  formatDate(s.proposed_at, locale),
                )}{" "}
            <bdi>{s.reason}</bdi>
          </p>
          {!s.mine && (
            <div className="flex flex-wrap gap-2">
              <ReasonStep
                button={c.activate}
                yes={c.activate}
                busy={yes.busy}
                refused={yes.refused}
                hook="activate"
                onSend={decide(true, yes)}
              >
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    data-people-known
                    checked={known}
                    onChange={(e) => setKnown(e.target.checked)}
                  />
                  {c.peopleKnown}
                </label>
              </ReasonStep>
              <ReasonStep
                button={c.refuse}
                yes={c.refuse}
                busy={no.busy}
                refused={no.refused}
                hook="refuse"
                onSend={decide(false, no)}
              />
            </div>
          )}
        </>
      )}
    </li>
  );
}

export function TransferSettings({ country }: { country: string }) {
  const c = useCopy(TRANSFERS_COPY);
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["transfers", "settings"],
    queryFn: () => getTransferSettings(),
  });
  const [form, setForm] = useState(false);
  const { note, box, say } = useSaid();
  const locale = useLocale();
  const res = q.data;
  const done = (text: string) => {
    setForm(false);
    void client.invalidateQueries({ queryKey: ["transfers"] });
    say(text);
  };
  if (q.isPending) return <PanelSkeleton />;
  if (!res?.ok)
    return (
      <div className="space-y-3">
        <RefusalNote refused={res ? refusedBy(res) : { code: "failed", more: {} }} />
        <Button variant="outline" onClick={() => void q.refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  const mine = res.data.settings.filter((s) => s.country === country);
  const live = mine.filter((s) => s.status === "active" || s.status === "proposed");
  const old = mine.filter((s) => !live.includes(s));
  return (
    <div className="space-y-4 text-small" data-transfer-settings>
      <p className="max-w-3xl leading-7">{c.settingsLead}</p>
      <Said box={box}>{note}</Said>
      {live.length === 0 && !form && <p className="font-semibold">{c.noSettings}</p>}
      <ul className="space-y-3">
        {live.map((s) => (
          <Setting key={s.id} s={s} view={res.data} onDone={done} />
        ))}
      </ul>
      {form ? (
        <Form
          view={res.data}
          country={country}
          onDone={() => done(c.proposed)}
          onCancel={() => setForm(false)}
        />
      ) : (
        <Button type="button" variant="outline" onClick={() => setForm(true)} data-new-setting>
          {live.some((s) => s.status === "active") ? c.replaceSetting : c.newSetting}
        </Button>
      )}
      {old.length > 0 && (
        <ul className="divide-y divide-border text-caption leading-6 text-muted-foreground">
          {old.map((s) => (
            <li key={s.id} className="py-2">
              <bdi>{s.org}</bdi> · {c.settingStatus[s.status]}
              {s.decided_at && res.data.deciders?.[s.id] && (
                <>
                  {" · "}
                  {c.settingSince(formatDate(s.decided_at, locale))}{" "}
                  <Signature value={res.data.deciders[s.id] ?? ""} />
                </>
              )}
              {s.decide_reason && (
                <>
                  {" · "}
                  <bdi>{s.decide_reason}</bdi>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
