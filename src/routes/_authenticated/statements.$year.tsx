import { createFileRoute } from "@tanstack/react-router";

import { AnnualStatement } from "@/components/sponsorship/AnnualStatement";
import { pageTitle } from "@/config/brand";
import { riyadhToday } from "@/lib/format";
import { copyOf, defineCopy } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/_authenticated/statements.head", {
  ar: {
    title: (year: string) => `سجلّ التبرّعات ${year}`,
  },
  en: {
    title: (year: string) => `Record of donations ${year}`,
  },
});

const COPY = defineCopy("routes/_authenticated/statements", {
  ar: {
    ...COPY_HEAD.ar,
  },
  en: {
    ...COPY_HEAD.en,
  },
});

/** سنةٌ ميلادية معقولة من الرابط، وإلا السنة الجارية. */
function statementYearOf(raw: string, now = new Date()): number {
  const y = Number(raw);
  const max = Number(riyadhToday(now).slice(0, 4));
  return Number.isInteger(y) && y >= 2000 && y <= max ? y : max;
}

export const Route = createFileRoute("/_authenticated/statements/$year")({
  head: ({ match, params }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).title(params.year), false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: StatementPage,
});

/** سجلّ التبرّعات السنوي للكافل: صفحةٌ للطباعة بتخطيط تقرير الكفالة. */
function StatementPage() {
  const { year } = Route.useParams();
  return (
    <AnnualStatement
      year={statementYearOf(year)}
      backTo="/dashboard"
      yearHref={(y) => `/statements/${y}`}
    />
  );
}
