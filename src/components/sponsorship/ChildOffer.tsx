import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { getChildOffer, type ChildOffer } from "@/lib/child-offer.functions";
import { deviceId } from "@/lib/device-id";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/sponsorship/ChildOffer", {
  ar: {
    reserved:
      "هذا الطفل محجوزٌ الآن: كافلٌ يُتمّ دفعه له. إن لم يُتمّه عاد الطفل ينتظر كافلاً. واختر الآن طفلاً آخر.",
    request: "لك طلبٌ لهذا الطفل لم تبدأ به الكفالة بعد.",
    sponsorship: "أنت تكفل هذا الطفل.",
    openMine: "افتحه في «أثري»",
    openSponsorship: "افتح كفالتك",
    gaveOnce:
      "أعطيت هذا الطفل من قبل مرّةً واحدة، وعطاؤك محفوظ. ما تبدؤه الآن كفالةٌ جديدة تُدفع كلّ شهر.",
    account: "جزءٌ من حاجة هذا الطفل لكافلٍ غيرك، وما بقي منها يحتاج حساباً. ادخل لتُكمله.",
    full: "اكتملت كفالة هذا الطفل. اختر طفلاً ينتظر كافلاً.",
    others: "شاهد الأطفال المنتظرين",
  },
  en: {
    reserved:
      "This child is reserved now: a sponsor is completing a payment. If it is not completed, the child waits for a sponsor again. Choose another child now.",
    request: "You have a request for this child, and its sponsorship has not started yet.",
    sponsorship: "You sponsor this child.",
    openMine: "Open it in “My impact”",
    openSponsorship: "Open your sponsorship",
    gaveOnce:
      "You gave this child a one-time gift before, and it is kept. What you start now is a new sponsorship, paid every month.",
    account:
      "Part of this child's need is another sponsor's, and what remains needs an account. Sign in to complete it.",
    full: "This child is fully sponsored. Choose a child who is waiting for a sponsor.",
    others: "See the children waiting",
  },
});

export type OfferNoteKind =
  "reserved" | "request" | "sponsorship" | "gave_once" | "account" | "full";

/** ما يُعرض على هذا القارئ الآن. لم يُعرف بعد أو تعذّر = undefined، والخادم يحكم عند البدء. */
export function useChildOffer(orphanId: string, userId: string | undefined) {
  const ask = useServerFn(getChildOffer);
  const { data, refetch } = useQuery({
    queryKey: ["child-offer", orphanId, userId],
    queryFn: () => {
      const device = userId ? undefined : deviceId();
      return ask({ data: { orphanId, ...(device ? { device } : {}) } });
    },
    staleTime: 30_000,
  });
  return { offer: data ?? undefined, refresh: () => void refetch() };
}

/** السطر الواحد الذي يسبق المبلغ: أهمّ ما يعرفه قبل أن يختار. */
export function offerNote(
  offer: ChildOffer | undefined,
  signedIn: boolean,
  monthly: boolean,
): OfferNoteKind | null {
  if (!offer || !monthly) return null;
  if (offer.mine) return offer.mine.state;
  if (offer.state === "reserved") return "reserved";
  if (offer.gave_once) return "gave_once";
  if (signedIn || offer.guest) return null;
  return offer.state === "full" ? "full" : "account";
}

export function OfferNote({ kind, mineId }: { kind: OfferNoteKind; mineId?: string | undefined }) {
  const c = useCopy(COPY);
  const link =
    "inline-flex min-h-11 items-center font-bold text-primary underline-offset-4 hover:underline";
  return (
    <div
      role="status"
      data-child-offer={kind}
      className="rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm leading-7"
    >
      <p id="child-offer-note">
        {kind === "gave_once" ? c.gaveOnce : kind === "account" ? c.account : c[kind]}
      </p>
      {(kind === "reserved" || kind === "full") && (
        <Link to="/orphans" search={{ funding: "open" }} className={link}>
          {c.others}
        </Link>
      )}
      {kind === "request" && (
        <Link to="/dashboard" className={link}>
          {c.openMine}
        </Link>
      )}
      {kind === "sponsorship" && mineId && (
        <Link to="/sponsorships/$sponsorshipId" params={{ sponsorshipId: mineId }} className={link}>
          {c.openSponsorship}
        </Link>
      )}
    </div>
  );
}
