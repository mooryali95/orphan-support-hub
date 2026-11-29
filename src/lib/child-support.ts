import type { GivingTrack } from "@/config/giving-tracks";
import type { SupportKind } from "@/lib/support-impact";

/**
 * The one support decision for a named child, shared by the real child page (`/orphans/:id`)
 * and the trial child page (`/try/:childId`). The child stays the subject on every track:
 * switching track only changes the panel on the child's own page. It never navigates and
 * never opens the map, so the visitor is not moved to a place they did not choose.
 */
export const CHILD_TRACKS = [
  "monthly",
  "qualification",
  "in_kind",
] as const satisfies readonly GivingTrack[];

export type ChildSupportView =
  | { track: "monthly"; panel: "sponsor"; subject: "child" }
  | { track: SupportKind; panel: "pledge"; subject: "child"; kind: SupportKind };

/** what a track shows on the child's page: the sponsorship form, or a pledge for this child */
export function childSupportView(track: GivingTrack): ChildSupportView {
  return track === "monthly"
    ? { track, panel: "sponsor", subject: "child" }
    : { track, panel: "pledge", subject: "child", kind: track };
}
