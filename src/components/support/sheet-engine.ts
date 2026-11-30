import { useEffect, useRef, useState } from "react";

import type { GivingTrack } from "@/config/giving-tracks";
import type { SupportKind } from "@/lib/support-impact";

/**
 * محرّك واحد لورقة الدعم: الورقة الحقيقية وورقة التجربة تأخذان منه المسار والعملة والمبلغ
 * والمستفيد المختار، فلا يتغيّر تعهّدٌ بصمت حين يُعاد رسم المكان نفسه أو يتجدّد الكتالوج
 * أو يسجّل الداعم دخوله. بطاقةٌ جديدة لمكانٍ آخر وحدها تبدأ ورقةً جديدة (مفتاح المكان).
 */

/** the recipient the visitor chose, kept while it is still offered; else the first offer */
export function keepTarget<T>(
  targets: readonly T[],
  picked: string | null,
  keyOf: (t: T) => string,
): T | undefined {
  return targets.find((x) => keyOf(x) === picked) ?? targets[0];
}

/** the chosen currency while it is still payable here; else the first payable one */
export function keepCurrency(list: readonly { currency: string }[], chosen: string | null): string {
  return list.find((o) => o.currency === chosen)?.currency ?? list[0]!.currency;
}

/** a suggested amount only fills an untouched field: the visitor's own figure always wins */
export function nextAmount(current: number, suggested: number, edited: boolean): number {
  return edited ? current : suggested;
}

export function useSheetEngine({
  presetKind,
  suggestedAmount,
  followPreset = false,
}: {
  presetKind?: SupportKind | undefined;
  suggestedAmount: number;
  /** the trial sheet follows a preset kind given after mounting (its child page tabs) */
  followPreset?: boolean;
}) {
  const [kind, setKind] = useState<SupportKind>(presetKind ?? "qualification");
  useEffect(() => {
    if (followPreset && presetKind) setKind(presetKind);
  }, [followPreset, presetKind]);
  // الكفالة المادية لطفلٍ بعينه دائماً: تقود إلى صفحة الطفل، ولا تُسجَّل تعهّداً من الورقة.
  const [monthly, setMonthly] = useState(false);
  const track: GivingTrack = monthly ? "monthly" : kind;
  function chooseTrack(next: GivingTrack) {
    setMonthly(next === "monthly");
    if (next !== "monthly") setKind(next);
  }
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  const [amount, setAmount] = useState(suggestedAmount);
  const edited = useRef(false);
  useEffect(() => {
    setAmount((a) => nextAmount(a, suggestedAmount, edited.current));
  }, [suggestedAmount]);
  function chooseAmount(value: number) {
    edited.current = true;
    setAmount(value);
  }
  return {
    kind,
    setKind,
    track,
    chooseTrack,
    chosenCurrency,
    setChosenCurrency,
    amount,
    chooseAmount,
  };
}
