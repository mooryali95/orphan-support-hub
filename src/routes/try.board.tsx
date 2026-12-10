import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { TryWaitingBoard } from "@/components/try/board/TryWaitingBoard";
import { pageTitle } from "@/config/brand";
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
      <TryWaitingBoard />
    </div>
  );
}
