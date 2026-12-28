import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Name } from "@/components/kit/Name";
import { ManageSponsorshipLink } from "@/components/sponsorship/ManageSponsorshipLink";
import { Button } from "@/components/ui/button";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { hasBegun } from "@/lib/my-impact";
import { REQUEST_WITH_US } from "@/lib/sponsor-center";
import type { MyRequest, MySponsorship } from "@/lib/sponsorships.functions";

const COPY = defineCopy("components/sponsorship/RequestState", {
  ar: {
    pay: "ينتظر الدفع ليبدأ",
    transfer: "ننتظر وصول تحويلك",
    held: (what: string, until: string) => `${what}، ومكانك محفوظٌ حتى ${until}.`,
    taken: "لم يبق لهذا الطلب مكانٌ عند الطفل، فلا تدفع له. ألغِه واختر طفلاً آخر.",
    sent: "وإن كنت حوّلت فسنردّ إليك ما يصل.",
    tooBig: (left: string) =>
      `المتبقّي الآن من حاجة هذا الطفل ${left} في الشهر، وطلبك أكبر منه. أنقص مبلغه، أو ألغِه وابدأ بمبلغٍ جديد.`,
    review: "ملفّ الطفل قيد التحقّق الآن، فلا يُدفع لهذا الطلب حتى تكتمل مراجعته.",
    notOpen: "لم يُفتح التحصيل لهذا البلد بعد، فلا يُدفع لهذا الطلب الآن.",
    recorded: "وصل تحويلك ونراجعه، ولا شيء مطلوب منك.",
    checking: (a: string) => `وصل ${a} بغير عملة طلبك ونراجعه، فلا تدفع مرّةً أخرى.`,
    returning: (a: string) => `وصل ${a} ولم تبدأ به هذه الكفالة. سنرده إليك، ولا شيء مطلوب منك.`,
    returned: (a: string) => `رُدّ إليك ${a}، ولم تبدأ هذه الكفالة.`,
    ended: "أُغلق هذا الطلب قبل أن تبدأ الكفالة.",
    children: "شاهد الأطفال المنتظرين",
  },
  en: {
    pay: "Waiting for payment to start",
    transfer: "Waiting for your transfer to arrive",
    held: (what: string, until: string) => `${what}, and your place is kept until ${until}.`,
    taken:
      "There is no place left with this child for this request, so do not pay for it. Cancel it and choose another child.",
    sent: "If you already sent a transfer, we will return what arrives.",
    tooBig: (left: string) =>
      `What remains of this child's need now is ${left} a month, and your request is larger. Lower its amount, or cancel it and start with a new one.`,
    review:
      "This child's file is being verified now, so nothing is paid for this request until the review is complete.",
    notOpen: "Payments are not open for this country yet, so nothing is paid for this request now.",
    recorded: "Your transfer arrived and we are reviewing it. Nothing is needed from you.",
    checking: (a: string) =>
      `${a} arrived in a different currency from your request and we are reviewing it, so do not pay again.`,
    returning: (a: string) =>
      `${a} arrived, and this sponsorship did not start with it. We will return it to you, and nothing is needed from you.`,
    returned: (a: string) => `${a} was returned to you, and this sponsorship did not start.`,
    ended: "This request was closed before the sponsorship started.",
    children: "See the children waiting",
  },
});

/** حال الطلب الذي لم يبدأ في جملةٍ واحدة، من قرار القاعدة نفسه (`my_requests`). */
export function useRequestWords(): (r: MyRequest | undefined) => string {
  const c = useCopy(COPY);
  const locale = useLocale();
  return (r) => {
    const paid =
      r?.amount != null && r.currency ? formatMoneyPaid(r.amount, r.currency, locale) : "";
    switch (r?.state) {
      case "taken":
        return r.announced ? `${c.taken} ${c.sent}` : c.taken;
      case "too_big":
        return c.tooBig(formatMoneyPaid(r.room ?? 0, r.need_currency ?? "", locale));
      case "review":
        return c.review;
      case "not_open":
        return c.notOpen;
      case "recorded":
        return c.recorded;
      case "checking":
        return c.checking(paid);
      case "returning":
        return c.returning(paid);
      case "returned":
        return c.returned(paid);
      case "ended":
        return c.ended;
      default: {
        const what = r?.announced ? c.transfer : c.pay;
        return r?.held_until ? c.held(what, formatDate(r.held_until, locale)) : what;
      }
    }
  };
}

/** الجملة وحدها، حيث لا مكان لزرّ (بطاقةٌ كلُّها رابط). */
export function RequestLine({ request }: { request: MyRequest }) {
  return <>{useRequestWords()(request)}</>;
}

/** لمن لم يبق لطلبه مكان: الطريق إلى من ينتظر. */
export function OtherChildren({ className }: { className?: string }) {
  const c = useCopy(COPY);
  return (
    <Button asChild variant="outline" className={className ?? "min-h-11"}>
      <Link to="/orphans" search={{ funding: "open" }}>
        {c.children}
      </Link>
    </Button>
  );
}

/** الجملة نفسها في صفحة الكفالة والتحويل والإدارة، ومعها الطريق حين لا يبقى لهذا الطفل طريق. */
export default function RequestNote({
  request,
  children,
}: {
  request: MyRequest;
  /** زرّ ما تطلبه الجملة، حيث يُدفع من الصفحة نفسها */
  children?: ReactNode;
}) {
  const say = useRequestWords();
  return (
    <div
      role="status"
      data-request-state={request.state}
      className="space-y-3 rounded-2xl border border-border bg-card p-4 text-small leading-7"
    >
      <p>{say(request)}</p>
      {request.state === "taken" && <OtherChildren />}
      {children}
    </div>
  );
}

/** طلباتٌ لا إجراء فيها بيد صاحبها الآن: تُقال ولا تُعدّ عليه في «يحتاج إجراءك». */
export function QuietRequests({ list }: { list: readonly MySponsorship[] }) {
  const say = useRequestWords();
  const quiet = list.filter((s) => !hasBegun(s) && REQUEST_WITH_US.has(s.request?.state));
  if (quiet.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {quiet.map((s) => (
        <li
          key={s.id}
          data-request-state={s.request?.state}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card p-4"
        >
          <p className="min-w-0 flex-1 basis-48 text-small">
            <Name className="font-bold">{s.orphan?.display_name ?? "—"}</Name>
            <span className="block text-muted-foreground">{say(s.request)}</span>
          </p>
          <ManageSponsorshipLink s={s} />
        </li>
      ))}
    </ul>
  );
}
