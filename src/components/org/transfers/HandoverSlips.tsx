import { OwnerLogoPlate } from "@/components/brand/OwnerLockup";
import { ORG_TRANSFERS_COPY } from "@/components/org/transfers/copy";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { formatCount, formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import type { OrgBatch, OrgRow } from "@/lib/transfers";

/**
 * ورقةٌ لكلّ طفل تُطبع وتوقّع: رقم التحويل والسطر والشهر، وما يُكتب باليد. لا اسم طفلٍ ولا رمز ملفّه:
 * الشاشة وحدها تقول من صاحب السطر، فورقةٌ تضيع لا تعرّف بأحد.
 */
export function HandoverSlips({ batch, rows }: { batch: OrgBatch; rows: OrgRow[] }) {
  const t = useCopy(ORG_TRANSFERS_COPY).slip;
  const locale = useLocale();
  return (
    <div data-handover-slips>
      {rows.map((r, i) => {
        // المستحقّ يُعرف بعد أن يُسجَّل ما وصل: يُطبع، فلا يوقّع أحدٌ على مكانٍ فارغ.
        // ومن سُلّم له من قبل يوقّع على ما بقي له وحده.
        const sum = r.handed_on ? r.more : r.due;
        const due =
          sum && batch.received_currency
            ? formatMoneyExact(sum, batch.received_currency, locale)
            : null;
        return (
          <section
            key={r.id}
            className="space-y-8 p-4 text-body text-foreground"
            style={{ breakAfter: i < rows.length - 1 ? "page" : "auto" }}
          >
            <header className="flex items-start justify-between gap-4 border-b-2 border-foreground pb-4">
              <h1 className="text-h2 font-bold">{t.title}</h1>
              <OwnerLogoPlate />
            </header>
            <dl className="grid grid-cols-3 gap-4">
              {(
                [
                  [t.batch, <bdi dir="ltr">{batch.batch_no}</bdi>],
                  [t.line, formatCount(r.line_no, locale)],
                  [t.month, monthLabel(r.month, locale)],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-small">{k}</dt>
                  <dd className="text-title font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-title font-bold" data-slip-amount>
              {due ? t.got(due) : t.gotBlank}
            </p>
            {[...(due ? [] : [t.amount]), t.who, t.day, t.sign].map((x) => (
              <p key={x} className="flex items-end gap-3 pt-6">
                <span className="shrink-0">{x}:</span>
                <span className="h-px flex-1 border-b border-foreground" />
              </p>
            ))}
            <p className="text-small">{t.note}</p>
          </section>
        );
      })}
    </div>
  );
}
