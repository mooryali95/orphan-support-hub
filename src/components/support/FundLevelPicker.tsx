import { useEffect, useState } from "react";

import { COUNTRY_LEVELS, FUND_COPY, type CountryLevel, type FundLevel } from "@/lib/fund-levels";
import { useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

export type FundOffice = { id: string; name: string };
export type LevelChoice = { level: CountryLevel; office: FundOffice | null };

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-small transition-colors",
    on
      ? "border-primary bg-primary/10 font-bold text-foreground"
      : "border-border bg-background hover:border-primary/60",
  );

/**
 * مستوى الدعم في ورقة الدعم (docs/design/fund-levels.ar.md): جملةٌ واحدة تشرح مستوى الهدف
 * المختار قبل الدفع، وفوق هدف «دولة» ثلاثة خيارات: الدولة عامّة، أو مكتب الندوة فيها، أو عامّ
 * بتقدير الندوة. المكاتب تُقرأ حين يُختار «مكتب» وحده (الخادم في الحقيقيّ، وعيّنةٌ في التجربة).
 * يُحمَّل كسولاً من الورقة، فلا يثقل حزمة الصفحات.
 */
export default function FundLevelPicker({
  level,
  country,
  value,
  onChange,
  loadOffices,
  sample = false,
}: {
  /** the level the chosen target already means (child, group, institution, region, country) */
  level: FundLevel;
  country: string;
  value: LevelChoice;
  onChange: (v: LevelChoice) => void;
  /** the active offices of the country: the server in the real sheet, a sample in the trial */
  loadOffices: (country: string) => Promise<FundOffice[]>;
  sample?: boolean;
}) {
  const c = useCopy(FUND_COPY);
  const [offices, setOffices] = useState<FundOffice[] | null>(null);
  const wantOffices = level === "country" && value.level === "office";
  useEffect(() => {
    if (!wantOffices || offices) return;
    let live = true;
    loadOffices(country)
      .then((list) => live && setOffices(Array.isArray(list) ? list : []))
      .catch(() => live && setOffices([]));
    return () => {
      live = false;
    };
  }, [wantOffices, offices, loadOffices, country]);
  useEffect(() => setOffices(null), [country]);

  const shown: FundLevel = level === "country" ? value.level : level;
  return (
    <div className="mt-2 space-y-1.5" data-fund-level={shown}>
      {level === "country" && (
        <div
          role="group"
          aria-label={c.levelTitle}
          className="-mx-1 -mt-1 flex scroll-px-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]"
        >
          {COUNTRY_LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={value.level === l}
              data-level={l}
              className={chip(value.level === l)}
              onClick={() => onChange({ level: l, office: l === "office" ? value.office : null })}
            >
              {c.level[l]}
            </button>
          ))}
        </div>
      )}
      <p className="text-caption leading-5 text-muted-foreground" data-level-explain>
        {sample && (
          <span className="me-1.5 rounded-full border border-bridge/50 px-2 font-bold text-bridge-ink">
            {c.sample}
          </span>
        )}
        {c.explain[shown]}
      </p>
      {wantOffices &&
        (offices === null ? null : offices.length === 0 ? (
          <p className="text-caption text-muted-foreground" role="status">
            {c.noOffice}
          </p>
        ) : (
          <label className="block text-caption text-muted-foreground">
            {c.pickOffice}
            <select
              className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-body text-foreground"
              value={value.office?.id ?? ""}
              onChange={(e) => {
                const office = offices.find((o) => o.id === e.target.value) ?? null;
                onChange({ level: "office", office });
              }}
            >
              <option value="" disabled>
                {c.pickOffice}
              </option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        ))}
    </div>
  );
}
