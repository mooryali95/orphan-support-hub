import { useEffect, useId, useState } from "react";

import { BOARD_LINKS_COPY } from "@/components/board/board-links.copy";
import { usePayerCurrency } from "@/components/sponsorship/PayCurrency";
import { GIVING_TRACKS, type GivingTrack } from "@/config/giving-tracks";
import { countryName } from "@/lib/countries";
import { localPresets } from "@/lib/local-presets";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const FIELD =
  "min-h-11 rounded-lg border border-input bg-background px-2 text-body font-semibold focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none";

/**
 * الجملة الشخصية (`docs/design/waiting-board.ar.md` 8): «أدفع من [الدولة] وأستطيع [المبلغ] شهرياً»
 * و«أريد أن أدعم [النوع]». الدولة من آلة «أدفع من» نفسها (`usePayerCurrency`، ثم
 * `storePayerCountry` وحدثها فتتبعها ورقة الدعم)، والمبالغ المقترحة من `localPresets` بعملة بلد
 * الكافل. لا حالة جديدة للدولة، ولا تحويل: المبلغ يقابل المربّعات بعملته وحدها.
 */
export function BoardSentence({
  kind,
  kinds,
  onKind,
  onAmount,
}: {
  kind: GivingTrack | "all";
  kinds: Record<GivingTrack, string>;
  onKind: (k: GivingTrack | "all") => void;
  onAmount: (amount: number | null, currency: string | null) => void;
}) {
  const t = useCopy(BOARD_LINKS_COPY);
  const locale = useLocale();
  const id = useId();
  const payer = usePayerCurrency();
  const [editing, setEditing] = useState(false);
  const [countries, setCountries] = useState<readonly string[] | null>(null);
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!editing || countries) return;
    let live = true;
    void import("@/lib/local-currency").then((m) => live && setCountries(m.PAYER_COUNTRIES));
    return () => {
      live = false;
    };
  }, [editing, countries]);

  const value = Number(amount);
  const typed = amount.trim() !== "" && Number.isFinite(value) && value > 0 ? value : null;
  useEffect(() => onAmount(typed, payer.currency), [typed, payer.currency, onAmount]);

  const pick = async (code: string) => {
    const pc = await import("@/lib/payer-country");
    const next = pc.choosePayerCountry(
      { explicit: null, stored: pc.readStoredPayerCountry() },
      code || null,
    );
    // the same store and event as «أدفع من»: the support sheet follows this choice
    pc.storePayerCountry(next.explicit);
    setEditing(false);
  };

  const presets = payer.currency ? localPresets(payer.currency) : null;
  const country = payer.country;
  const sorted = (countries ?? (country ? [country] : []))
    .map((c) => ({ c, n: countryName(c, locale) }))
    .sort((a, b) => a.n.localeCompare(b.n, locale));

  return (
    <section
      aria-label={t.sentenceLabel}
      data-board-sentence
      className="rounded-2xl border border-border bg-card p-4 text-body"
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span>{t.payFrom}</span>
        {editing ? (
          <select
            aria-label={t.payFrom}
            className={FIELD}
            value={country ?? ""}
            onChange={(e) => void pick(e.target.value)}
            onBlur={() => setEditing(false)}
            autoFocus
          >
            <option value="">{t.anywhere}</option>
            {sorted.map(({ c, n }) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
        ) : (
          <>
            <b>{country ? countryName(country, locale) : t.anywhere}</b>
            {country && (payer.source === "edge" || payer.source === "account") && (
              <span className="text-small text-muted-foreground" data-payer-source={payer.source}>
                ({payer.source === "edge" ? t.fromEdge : t.fromAccount})
              </span>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-small font-bold text-primary underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
            >
              {t.change}
            </button>
          </>
        )}
        <span>{t.canGive}</span>
        <span className="inline-flex items-center gap-1">
          <input
            id={`${id}-amount`}
            type="number"
            inputMode="decimal"
            min={1}
            aria-label={t.amountLabel}
            value={amount}
            placeholder={presets ? String(presets[1]) : ""}
            onChange={(e) => setAmount(e.target.value)}
            className={cn(FIELD, "w-24 tabular-nums")}
          />
          {payer.currency && (
            <span dir="ltr" className="text-small font-bold">
              {payer.currency}
            </span>
          )}
        </span>
        <span>{t.monthly}</span>
      </p>
      {presets && (
        <div className="mt-2 flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={typed === p}
              onClick={() => setAmount(String(p))}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-3 text-small font-bold tabular-nums focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none",
                typed === p ? "border-foreground bg-foreground text-background" : "border-input",
              )}
            >
              <span dir="ltr">
                {p.toLocaleString(locale, { numberingSystem: "latn" })} {payer.currency}
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-kind`}>{t.want}</label>
        <select
          id={`${id}-kind`}
          className={FIELD}
          value={kind}
          onChange={(e) => onKind(e.target.value as GivingTrack | "all")}
        >
          <option value="all">{t.wantAll}</option>
          {GIVING_TRACKS.map((k) => (
            <option key={k} value={k}>
              {kinds[k]}
            </option>
          ))}
        </select>
      </p>
    </section>
  );
}
