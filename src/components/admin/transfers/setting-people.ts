import type { TransferSettingsView } from "@/lib/transfers.functions";

export const GROUPS = ["preparers", "approvers", "confirmers"] as const;
export type Group = (typeof GROUPS)[number];
type Person = Pick<TransferSettingsView["people"][number], "role" | "country">;

/** من يُعرض لكلّ خطوةٍ في إعداد التحويل. القاعدة تحكم بالمثل (`transfer_people_code`). */
export const fits = (g: Group, p: Person, country: string) =>
  p.role === "admin" ||
  // المحاسب يجهّز في أيّ دولة، ولا يعتمد ولا يؤكّد.
  (g === "preparers" && p.role === "accountant") ||
  (g !== "approvers" &&
    p.country === country &&
    (p.role === "supervisor" || (g === "preparers" && p.role === "data_entry")));
