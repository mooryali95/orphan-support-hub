import { formatMoney, isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/org/OrgFileFacts", {
  ar: {
    covered: (funded: string, need: string) => `الكفالات تغطّي ${funded} من ${need} شهرياً`,
  },
  en: {
    covered: (funded: string, need: string) => `Sponsorships cover ${funded} of ${need} a month`,
  },
});

/** سطر الحقائق في بطاقة الملفّ عند جهته: رمزه، ومدينته إن سُجّلت، وما تغطّيه الكفالات من حاجته. */
export function OrgFileFacts({
  file: f,
}: {
  file: {
    code: string;
    city?: string | null;
    funded_monthly: number;
    monthly_need: number;
    currency: string;
  };
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const money = (n: number) => isolate(formatMoney(n, f.currency, locale));
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      <bdi dir="ltr">{f.code}</bdi>
      {f.city?.trim() && (
        <>
          {" · "}
          <bdi>{f.city}</bdi>
        </>
      )}
      {" · "}
      {c.covered(money(f.funded_monthly), money(f.monthly_need))}
    </p>
  );
}
