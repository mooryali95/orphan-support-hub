import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { Name } from "@/components/kit/Name";
import { useChargeStates, usePastDue } from "@/components/sponsorship/giving-state";
import { ContactLine } from "@/components/support/ContactLine";
import { SponsorActions } from "@/components/sponsorship/SponsorActions";
import { useStateWords } from "@/components/sponsorship/state-words";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { Money } from "@/components/ui/money";
import { PanelState } from "@/components/ui/panel-state";
import { SPONSOR_ENTRY } from "@/config/platform";
import { defineCopy, useCopy } from "@/lib/locale";
import { listMySponsorships } from "@/lib/sponsorships.functions";
import { sponsorToday, TODAY_ACTION } from "@/lib/today";

const COPY = defineCopy("components/sponsorship/SponsorToday", {
  ar: {
    mine: "كفالاتك",
    monthly: "التزامك الشهري",
    child: "اطمئنّ على طفلك",
    start: "ابدأ كفالتك",
    none: "لا كفالة لك الآن.",
    general: "أو ادعم تأهيلاً أو عطاءً عينياً دون كفالة",
    deletedFile: "ملفّ محذوف",
  },
  en: {
    mine: "Your sponsorships",
    monthly: "Your monthly commitment",
    child: "Check on your child",
    start: "Start a sponsorship",
    none: "You have no sponsorship now.",
    general: "Or support a qualification programme or in-kind giving without a sponsorship",
    deletedFile: "Deleted file",
  },
});

/**
 * «اليوم» للكافل: ما يحتاج إجراءه أوّلاً كما في «أثري»، ثم كفالاته بحالها بالكلمات. الموقوفة
 * والتي تنتهي بعد شهرها كفالاتٌ قائمة، فلا يُقال لصاحبها «ابدأ كفالتك» كأنّه بلا طفل.
 */
export function SponsorToday() {
  const c = useCopy(COPY);
  const words = useStateWords();
  const fetchList = useServerFn(listMySponsorships);
  const q = useQuery({ queryKey: ["my-sponsorships"], queryFn: () => fetchList() });
  const rows = q.data?.sponsorships ?? [];
  const { running, next, monthly } = sponsorToday(rows);
  const charge = useChargeStates(running.length > 0) ?? {};
  const due = usePastDue(running.length > 0);
  return (
    <PanelState
      pending={q.isPending}
      failed={q.isError || Boolean(q.data?.error)}
      onRetry={() => void q.refetch()}
      shape="cards"
    >
      <SponsorActions list={rows} />
      <section aria-labelledby="today-mine">
        <h2 id="today-mine" className="text-title font-bold">
          {c.mine} {running.length > 0 && <span className="tabular-nums">({running.length})</span>}
        </h2>
        {running.length === 0 ? (
          <p className="mt-2 text-small text-muted-foreground">{c.none}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
            {running.map((s) => (
              <li key={s.id}>
                <Link
                  to="/sponsorships/$sponsorshipId"
                  params={{ sponsorshipId: s.id }}
                  className="flex min-h-11 items-center gap-3 px-4 py-3"
                  data-today-row={s.status}
                >
                  <span className="min-w-0 flex-1">
                    <Name className="font-bold">{s.orphan?.display_name ?? c.deletedFile}</Name>
                    <span className="block text-small text-muted-foreground">
                      {words(s, due[s.id] ? "past_due" : charge[s.id])}
                    </span>
                  </span>
                  <DirIcon sense="forward" className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {monthly.size > 0 && (
        <p className="text-sm">
          {c.monthly}:{" "}
          {[...monthly].map(([cur, amt]) => (
            <Money key={cur} amount={amt} currency={cur} className="ms-1 font-bold" />
          ))}
        </p>
      )}
      {next && (
        <Button asChild size="lg" className="w-full sm:w-auto">
          <Link to={next === "child" ? TODAY_ACTION.sponsor : SPONSOR_ENTRY} data-today-primary>
            {c[next]}
          </Link>
        </Button>
      )}
      {next !== "child" && (
        <p className="text-sm">
          <Link
            to="/support"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {c.general}
          </Link>
        </p>
      )}
      <ContactLine />
    </PanelState>
  );
}
