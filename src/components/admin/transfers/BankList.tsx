import type { ReactNode } from "react";

import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Signature } from "@/components/admin/transfers/parts";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { OwnerLogoPlate } from "@/components/brand/OwnerLockup";
import { formatCount, formatDate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { bankMoney, type BatchScreen } from "@/lib/transfers";

/**
 * ورقة البنك: المستفيد والمبلغ، ثم سطرٌ لكلّ طفلٍ برمز ملفّه وحده. لا اسم طفلٍ ولا كافلٍ ولا شهر دفعة:
 * ورقةٌ تخرج من المكتب لا تعرّف بأحد. المبلغ برمز العملة لا بعلامتها.
 */
export function BankList({ screen }: { screen: BatchScreen }) {
  const c = useCopy(TRANSFERS_COPY);
  const p = c.print;
  const locale = useLocale();
  const { batch: b, lines, refs } = screen;
  const cell = "border border-border px-3 py-2 text-start";
  const facts: [string, string][] = [
    [p.batch, b.batch_no],
    [p.to, b.org],
    ...(b.bank_account_ref ? [[p.account, b.bank_account_ref] as [string, string]] : []),
    [p.month, monthLabel(b.month, locale)],
    [p.count, formatCount(lines.length, locale)],
  ];
  const by = (step: "authorised" | "recorded") => {
    const s = screen.steps.find((x) => x.step === step);
    return s?.who ? <Signature value={s.who} /> : s ? c.by.staff : null;
  };
  // بعد التسجيل تُطبع بما في إشعار البنك، وقبله بمكانٍ يُكتب باليد.
  const signed: [string, ReactNode][] = [
    [p.made, by("recorded")],
    [p.ref, b.bank_ref ? <bdi dir="ltr">{b.bank_ref}</bdi> : null],
    [p.day, b.transferred_on ? formatDate(b.transferred_on, locale) : null],
    [p.sign, null],
  ];
  return (
    <article className="space-y-5 bg-background p-2 text-small text-foreground" data-bank-list>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-h3 font-bold">{p.title}</h1>
          <p className="mt-1">{p.note}</p>
        </div>
        <OwnerLogoPlate />
      </header>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
        {facts.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-semibold">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <p className="border-y border-foreground py-3 text-title font-bold">
        {p.total}: <bdi dir="ltr">{bankMoney(b.total ?? 0, b.currency)}</bdi>
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={cell}>{p.no}</th>
            <th className={cell}>{p.code}</th>
            <th className={cell}>{p.amount}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td className={cell}>{formatCount(l.line_no, locale)}</td>
              <td className={cell}>
                <bdi dir="ltr">{refs[l.id]?.code ?? ""}</bdi>
              </td>
              <td className={cell}>
                <bdi dir="ltr">{bankMoney(l.sent, b.currency)}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="grid grid-cols-2 gap-6 pt-4">
        <p>
          {p.authorised}: {by("authorised")}
        </p>
        {signed.map(([x, v]) => (
          <p key={x} className="border-b border-foreground pb-1">
            {x}: {v}
          </p>
        ))}
      </section>
    </article>
  );
}
