import { Link, createFileRoute } from "@tanstack/react-router";

import { AnnualStatement } from "@/components/sponsorship/AnnualStatement";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.statements.head", {
  ar: {
    title: "سجلّ التبرّعات · جرّب المنصّة",
  },
  en: {
    title: "Record of donations · Try the platform",
  },
});

const COPY = defineCopy("routes/try.statements", {
  ar: {
    ...COPY_HEAD.ar,
    choose: "اختر طفلاً في التجربة، فيظهر عطاؤك النموذجي هنا",
  },
  en: {
    ...COPY_HEAD.en,
    choose: "Choose a child in the trial and your sample giving appears here",
  },
});

/**
 * سجلّ التبرّعات في التجربة: الشاشة الحقيقية نفسها على كفالات الجلسة، بفواتير نموذجية
 * (`DEMO-INV-`) وشارة «نموذجي · محاكاة» ظاهرة في الشاشة والمطبوع.
 */
export const Route = createFileRoute("/try/statements/$year")({
  loader: () =>
    import("@/lib/try-sponsor-center").then((m) => {
      m.registerSponsorCenterDemos();
      return null;
    }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TryStatementPage,
});

function TryStatementPage() {
  const { year } = Route.useParams();
  const y = Number(year);
  const now = new Date().getUTCFullYear();
  const c = useCopy(COPY);
  return (
    <AnnualStatement
      year={Number.isInteger(y) && y >= 2000 && y <= now ? y : now}
      sample
      backTo="/try/impact"
      yearHref={(v) => `/try/statements/${v}`}
      emptyAction={
        <Link
          to="/try"
          className="inline-flex min-h-11 items-center px-3 font-bold text-primary underline decoration-primary/30 underline-offset-[6px] hover:decoration-primary"
        >
          {c.choose}
        </Link>
      }
    />
  );
}
