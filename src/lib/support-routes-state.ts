/**
 * Is payment collection open for this supporter? Read from the published
 * checkout routes (getCheckoutOptions). «سيُفتح قريباً» and «سنُعلمك حين يُفتح
 * التحصيل» are said only when no published route exists; an unknown answer
 * (loading or a failed read) promises nothing either way.
 */
export type RoutesState = "open" | "closed" | "unknown";

export function routesStateOf(
  opts:
    | {
        featured?: readonly unknown[] | null;
        others?: readonly unknown[] | null;
        currencies?: readonly unknown[] | null;
      }
    | null
    | undefined,
  failed = false,
): RoutesState {
  if (failed) return "unknown";
  if (!opts) return "unknown";
  const n =
    (opts.featured?.length ?? 0) + (opts.others?.length ?? 0) + (opts.currencies?.length ?? 0);
  return n > 0 ? "open" : "closed";
}
