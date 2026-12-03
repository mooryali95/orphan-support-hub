import type { Payable } from "@/lib/currency";

/**
 * The trial sheet's currencies with the payer's own first (marked «عملة بلدك»), so a switch
 * between tracks never drops the supporter's currency for the trial's default. A pledge in the
 * trial is recorded in the currency it was typed in, with no conversion.
 */
export function withPayerFirst(
  list: readonly Payable[],
  payer: string | null | undefined,
): Payable[] {
  const cur = (payer ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(cur)) return [...list];
  return [{ currency: cur, kind: "payer" }, ...list.filter((p) => p.currency !== cur)];
}
