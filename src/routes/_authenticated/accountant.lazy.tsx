import { createLazyFileRoute } from "@tanstack/react-router";

import { AccountDesk } from "@/components/staff/AccountDesk";

export const Route = createLazyFileRoute("/_authenticated/accountant")({ component: AccountDesk });
