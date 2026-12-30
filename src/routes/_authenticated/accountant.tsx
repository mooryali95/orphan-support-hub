import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";

export const Route = createFileRoute("/_authenticated/accountant")({
  head: () => ({
    meta: [{ title: pageTitle("حسابات الكفالات", false) }, { name: "robots", content: "noindex" }],
  }),
});
