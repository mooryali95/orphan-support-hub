import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { brandFor } from "@/config/brand";
import { formatDate } from "@/lib/format";
import { defineCopy, intlOf, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/LegalPage", {
  ar: {
    updated: "آخر تحديث",
    effective: "يسري من",
    version: "الإصدار",
    toc: "محتويات الصفحة",
    binding: "",
    operator: (owner: string) => `مالكة هذه المنصّة: ${owner}.`,
  },
  en: {
    updated: "Last updated",
    effective: "In effect from",
    version: "Version",
    toc: "On this page",
    // ما يُعرض بغير العربية — الإنجليزية الآن، وغيرها حين يُترجم النصّ نفسه.
    binding:
      "This version is provided for convenience. If it differs from the Arabic, the Arabic version prevails.",
    operator: (owner: string) => `This platform is owned by the ${owner}.`,
  },
});

type Item = { id: string; n: number; title: string };

/** the section number, outside the title text: Latin digits, tabular, always left to right */
function Num({ n }: { n: number }) {
  const locale = useLocale();
  return (
    <span dir="ltr" className="shrink-0 tabular-nums">
      {n.toLocaleString(intlOf(locale), { useGrouping: false })}.
    </span>
  );
}

/** the section in view, for the table of contents' aria-current */
function useCurrent(ids: readonly string[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || ids.length === 0) return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = ids.find((id) => seen.get(id));
        if (first) setCurrent(first);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return current;
}

function TocList({ items, current }: { items: Item[]; current: string | null }) {
  return (
    <ol className="mt-2 space-y-0.5">
      {items.map((it) => (
        <li key={it.id}>
          <a
            href={`#${it.id}`}
            {...(current === it.id ? { "aria-current": "location" as const } : {})}
            className="flex min-h-11 items-center gap-2 rounded-md px-2 leading-6 text-foreground/80 hover:bg-secondary hover:text-foreground aria-[current=location]:font-bold aria-[current=location]:text-foreground"
          >
            <Num n={it.n} />
            <span>{it.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * قالب الصفحات القانونية.
 *
 * النصّ القانوني يُقرأ لا يُتصفَّح: عرض محدود، وسطر مريح، وعناوين تسمح بالقفز إلى البند المطلوب.
 * العنوان والتاريخ والمقدّمة أوّلاً؛ والمحتويات تحت lg قائمةٌ مطويّة (`details`)، ومن lg عمودٌ
 * لاصق. أرقام البنود تُولَّد هنا خارج نصّ العنوان. والصفحة `print-doc`: تُطبع وحدها بلا تنقّل.
 */
export function LegalPage({
  title,
  updated,
  effective,
  version,
  intro,
  binding = false,
  variant = "doc",
  children,
}: {
  title: string;
  updated: string;
  /** the date this version takes effect (YYYY-MM-DD) */
  effective?: string;
  /** the version label of this text */
  version?: string;
  intro?: string;
  /** نصٌّ ملزِم (الخصوصية والشروط): الترجمة تُنبّه أن العربية هي المرجع. */
  binding?: boolean;
  /** "doc": numbered sections with a table of contents; "faq": each section is a native disclosure. */
  variant?: "doc" | "faq";
  children: ReactNode;
}) {
  const locale = useLocale();
  const c = useCopy(COPY);
  // who operates the platform, by the names in brand.json; no legal particulars are stated here
  const brand = brandFor(locale);
  type SectionProps = { title: string; id?: string; n?: number; disclosure?: boolean };
  const items: Item[] = [];
  const sections = Children.map(children, (child, i) => {
    if (!isValidElement(child) || child.type !== Section) return child;
    const el = child as ReactElement<SectionProps>;
    const id = `section-${i + 1}`;
    const n = items.length + 1;
    items.push({ id, n, title: el.props.title });
    return cloneElement(el, {
      id,
      disclosure: variant === "faq",
      ...(variant === "doc" ? { n } : {}),
    });
  });
  const toc = variant === "doc" && items.length > 2;
  const current = useCurrent(toc ? items.map((it) => it.id) : []);
  return (
    <main
      id="main"
      tabIndex={-1}
      className={cn("print-doc mx-auto px-4 pt-6 pb-12 lg:pt-12", toc ? "max-w-5xl" : "max-w-3xl")}
    >
      <div className={toc ? "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10" : undefined}>
        {toc && (
          <aside className="hidden print:hidden lg:block">
            <nav
              aria-label={c.toc}
              className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-2xl border border-border bg-card p-4 text-small"
            >
              <p className="font-bold">{c.toc}</p>
              <TocList items={items} current={current} />
            </nav>
          </aside>
        )}
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-h1 font-bold">{title}</h1>
          <p className="mt-2 flex flex-wrap gap-x-3 text-caption text-muted-foreground">
            <span>
              {c.updated}: <time dateTime={updated}>{formatDate(updated, locale)}</time>
            </span>
            {effective && (
              <span data-legal-effective>
                {c.effective}: <time dateTime={effective}>{formatDate(effective, locale)}</time>
              </span>
            )}
            {version && (
              <span data-legal-version>
                {c.version}:{" "}
                <span dir="ltr" className="tabular-nums">
                  {version}
                </span>
              </span>
            )}
          </p>
          {intro && <p className="mt-4 text-body leading-8">{intro}</p>}
          <p className="mt-4 text-small leading-7 font-semibold" data-brand-owner>
            {c.operator(brand.ownerName)}
          </p>
          {locale !== "ar" && binding && (
            <p className="mt-4 rounded-xl bg-secondary/60 p-3 text-caption leading-6">
              {c.binding}
            </p>
          )}
          {toc && (
            <details className="mt-6 rounded-2xl border border-border bg-card text-small print:hidden lg:hidden">
              <summary className="flex min-h-11 cursor-pointer items-center rounded-2xl px-4 font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {c.toc}
              </summary>
              <nav aria-label={c.toc} className="px-2 pb-3">
                <TocList items={items} current={current} />
              </nav>
            </details>
          )}
          <div className={variant === "faq" ? "mt-8 space-y-3" : "mt-8 space-y-8"}>{sections}</div>
        </div>
      </div>
    </main>
  );
}

const SECTION_BODY =
  "space-y-3 [&_table]:w-full [&_table]:text-small [&_td]:border-border [&_td]:border-b [&_td]:py-2 [&_th]:border-border [&_th]:border-b [&_th]:py-2 [&_th]:text-start [&_th]:font-bold";

export function Section({
  title,
  id,
  n,
  disclosure = false,
  children,
}: {
  title: string;
  /** set by LegalPage */
  id?: string;
  /** set by LegalPage for a numbered document: the number shown before the title */
  n?: number;
  /** set by LegalPage for the FAQ: a native details/summary disclosure */
  disclosure?: boolean;
  children: ReactNode;
}) {
  if (disclosure) {
    return (
      <details
        id={id}
        className="group rounded-2xl border border-border bg-card text-body leading-8 [&_li]:leading-7 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:ps-6"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-body font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span>{title}</span>
          <span
            aria-hidden="true"
            className="text-muted-foreground shrink-0 text-title transition-transform group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className={`${SECTION_BODY} px-4 pb-4`} style={{ overflowX: "auto" }}>
          {children}
        </div>
      </details>
    );
  }
  return (
    <section
      id={id}
      className="space-y-3 text-body leading-8 [&_li]:leading-7 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:ps-6"
    >
      <h2 className="flex gap-2 text-title font-bold">
        {n !== undefined && <Num n={n} />}
        <span>{title}</span>
      </h2>
      <div
        className={SECTION_BODY}
        // الجدول القانوني قد يفيض على الجوال، فيُمرَّر داخل حاويته
        // ولا يدفع الصفحة كلّها أفقياً.
        style={{ overflowX: "auto" }}
      >
        {children}
      </div>
    </section>
  );
}
