import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";

export const Route = createFileRoute("/_authenticated/protection")({
  head: () => ({
    meta: [
      { title: pageTitle("بلاغات حماية الطفل", false) },
      { name: "description", content: "بلاغات حماية الطفل ومتابعتها، لمن كلّفته الإدارة بها." },
      { name: "robots", content: "noindex" },
    ],
  }),
});
