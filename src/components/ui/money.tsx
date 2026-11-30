import type { HTMLAttributes } from "react";

import { formatMoneyWith, type DigitsPolicy, type MoneyOptions } from "@/lib/format";
import { useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

export type { DigitsPolicy, MoneyOptions };

/** نصّ المبلغ بعملة سجلّه، معزولاً (FSI…PDI) فلا يتفكّك وسط سطرٍ عربي. */
export const moneyText = formatMoneyWith;

/** مبلغٌ واحد بعملته ولغة الواجهة، بأرقامٍ مصطفّة. العملة إلزامية: لا افتراض يكتب اليورو دولاراً. */
export function Money({
  amount,
  currency,
  locale,
  exact,
  digits,
  className,
  ...rest
}: {
  amount: number | string | null | undefined;
  currency: string;
  locale?: string;
} & MoneyOptions &
  Omit<HTMLAttributes<HTMLSpanElement>, "children">) {
  const current = useLocale();
  return (
    <span {...rest} data-money={currency} className={cn("tabular-nums", className)}>
      {moneyText(amount, currency, locale ?? current, {
        ...(exact !== undefined && { exact }),
        ...(digits && { digits }),
      })}
    </span>
  );
}
