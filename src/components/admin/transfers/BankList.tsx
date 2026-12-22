import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { OwnerLogoPlate } from "@/components/brand/OwnerLockup";
import { formatCount } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { bankMoney, type BatchScreen } from "@/lib/transfers";

/**
 * ورقة البنك: المستفيد والمبلغ، ثم سطرٌ لكلّ طفلٍ برمز ملفّه وحده. لا اسم طفلٍ ولا كافلٍ ولا شهر دفعة:
 * ورقةٌ تخرج من المكتب لا تعرّف بأحد. المبلغ برمز العملة لا بعلامتها.
 */
export function BankList({ screen, authorisedBy }: { screen: BatchScreen; authorisedBy: string }) {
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
      <p className="border-y-2 border-foreground py-3 text-title font-bold">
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
          {p.authorised}: <bdi>{authorisedBy}</bdi>
        </p>
        {[p.made, p.ref, p.day, p.sign].map((x) => (
          <p key={x} className="border-b border-foreground pb-1">
            {x}:
          </p>
        ))}
      </section>
    </article>
  );
}
