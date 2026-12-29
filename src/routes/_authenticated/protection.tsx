import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";

export const Route = createFileRoute("/_authenticated/protection")({
  head: () => ({
    meta: [
      { title: pageTitle("بلاغات حماية الطفل", false) },
      { name: "robots", content: "noindex" },
    ],
  }),
});
