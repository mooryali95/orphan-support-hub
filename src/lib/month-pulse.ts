import { monthNow, type EvidenceMonth } from "@/lib/impact-evidence";

/** how the newest recorded month of one sponsorship stands, in the sponsor's words */
export type PulseState = "delivered" | "sent" | "paid" | "issue" | "refunded" | "starting";

export type Pulse = {
  sponsorshipId: string;
  state: PulseState;
  /** YYYY-MM of the month spoken about; none before a first recorded month */
  month?: string;
  /** when it was delivered (delivered) or paid (paid, sent), if the ledger carries it */
  at?: string | null;
  /** false: the platform says nothing about this child's transfers, so «paid» promises no more */
  told: boolean;
};

/**
 * the answer to «did my giving arrive?» for one sponsorship, from the same month the child's
 * card speaks about (`monthNow`): nothing here that the ledger does not carry.
 */
export function pulseOf(rows: readonly EvidenceMonth[], sponsorshipId: string): Pulse {
  const mine = monthNow(rows, sponsorshipId);
  const told = mine?.told !== false;
  const base = { sponsorshipId, told, ...(mine ? { month: mine.month } : {}) };
  if (!mine) return { ...base, state: "starting" };
  if (mine.refunded) return { ...base, state: "refunded" };
  if (mine.issue) return { ...base, state: "issue" };
  if (mine.reached === 0) return { ...base, state: "starting" };
  // an untold transfer is never read as «sent» or «delivered»
  if (!told || mine.reached === 1) return { ...base, state: "paid", at: mine.paidAt ?? null };
  return mine.reached === 3
    ? { ...base, state: "delivered", at: mine.deliveredAt ?? null }
    : { ...base, state: "sent", at: mine.paidAt ?? null };
}

/** the band's one tone: a problem outranks everything, then what is still on its way */
export type PulseTone = "delivered" | "moving" | "issue" | "quiet";

export function pulseTone(items: readonly Pulse[]): PulseTone {
  if (items.length === 0) return "quiet";
  if (items.some((p) => p.state === "issue")) return "issue";
  if (items.every((p) => p.state === "delivered")) return "delivered";
  if (items.some((p) => p.state === "sent" || p.state === "paid" || p.state === "delivered"))
    return "moving";
  return "quiet";
}
