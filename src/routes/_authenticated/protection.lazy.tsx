import { createLazyFileRoute } from "@tanstack/react-router";

import { ProtectionDesk } from "@/components/staff/ProtectionDesk";

export const Route = createLazyFileRoute("/_authenticated/protection")({
  component: ProtectionDesk,
});
