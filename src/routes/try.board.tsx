import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { TryWaitingBoard } from "@/components/try/board/TryWaitingBoard";
import { pageTitle } from "@/config/brand";
import { parseBoardSearch, type BoardSearch } from "@/lib/board/link-state";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.board.head", {
  ar: { pageTitle: "لوحة الانتظار · جرّب المنصّة" },
  en: { pageTitle: "Waiting board · Try the platform" },
});

const COPY = defineCopy("routes/try.board", {
  ar: { title: "لوحة الانتظار", back: "العودة إلى التجربة" },
  en: { title: "Waiting board", back: "Back to the trial" },
});

export const Route = createFileRoute("/try/board")({
  // the shared state in the link (`docs/design/waiting-board.ar.md` 4.1); `sel` in the trial only
  validateSearch: (raw: Record<string, unknown>): BoardSearch =>
    parseBoardSearch(raw, { sel: true }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TryBoard,
});

function TryBoard() {
  const c = useCopy(COPY);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/try/board" });
  return (
    <div className="min-w-0">
      <Link
        to="/try"
        className="inline-flex min-h-11 items-center gap-2 text-small font-bold text-primary underline-offset-4 hover:underline"
      >
        <ArrowRight aria-hidden="true" className="size-4 ltr:-scale-x-100" />
        {c.back}
      </Link>
      <h1 className="mt-4 mb-5 text-h1 font-bold">{c.title}</h1>
      <TryWaitingBoard
        search={search}
        onSearch={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
      />
    </div>
  );
}
