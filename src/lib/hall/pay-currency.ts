import { localPresets } from "@/lib/local-presets";

/**
 * The hall's support panel currency, by the platform's own rule (AGENTS «Payment routing»): it
 * follows the payer's country (`usePayerCurrency`), never the child's and never a fixed default.
 * The payer's currency comes first (as `withPayerFirst` on the trial sheet); the rest stay as
 * explicit choices. With no known payer currency the list stays as it is: the file's currency
 * first, recorded as typed with no conversion, so no «≈» figure is shown (a figure in another
 * currency appears only beside a known, current rate, `@/lib/fx-display`).
 */
export function hallPayCurrencies(
  list: readonly string[],
  payer: string | null | undefined,
): string[] {
  const cur = (payer ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) return [...list];
  return [cur, ...list.filter((c) => c !== cur)];
}

/** the presets in that currency: its local round figures (`localPresets`), else the general ones */
export function hallPresets(currency: string, base: readonly number[]): number[] {
  return [...(localPresets(currency) ?? base)];
}

/**
 * the currency the panel shows: one the visitor picked (or typed an amount under) while it is
 * still offered, else the first, so a payer country arriving late never changes a typed pledge.
 */
export function hallPanelCurrency(list: readonly string[], pinned: string | null): string {
  return pinned && list.includes(pinned) ? pinned : list[0]!;
}
