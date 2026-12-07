import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { DonorBoard } from "@/components/donor/DonorBoard";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { pageTitle } from "@/config/brand";
import { isTryDonorId } from "@/lib/try-ids";
import { useDemo } from "@/lib/demo-mode";
import { registerDonorDemos } from "@/lib/try-workspaces";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.donor.head", {
  ar: {
    pageTitle: "الجهة المانحة: عرض تفاعلي",
  },
  en: {
    pageTitle: "Donor entity: interactive demo",
  },
});

const COPY = defineCopy("routes/try.donor", {
  ar: {
    ...COPY_HEAD.ar,
    role: "جهة مانحة",
    lead: "جهةٌ نموذجية تدعم باسمها: مجاميع تعهّداتها بعملاتها، وتوزيعها على الأهداف، وما سُلّم منها بمستندٍ نموذجي.",
    real: "يطّلع على الجهة أعضاؤها الذين قبلوا دعوة مالكها، وتُعتمد الجهة قبل أن تدعم",
    sample: "بيانات نموذجية",
    simulated: "الأرقام هنا محاكاة، وليست نتائج جهةٍ حقيقية.",
  },
  en: {
    ...COPY_HEAD.en,
    role: "Donor entity",
    lead: "A sample entity giving in its own name: its pledge totals by currency, how they spread across targets, and what was delivered, with sample documents.",
    real: "only members who accepted the owner's invitation see the entity, and it is approved before it gives",
    sample: "Sample data",
    simulated: "The figures here are simulated, not a real entity's results.",
  },
});

export const Route = createFileRoute("/try/donor/$entityId")({
  loader: ({ params }) => {
    if (!isTryDonorId(params.entityId)) throw notFound();
    return null;
  },
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, true, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TryDonor,
});

function TryDonor() {
  // نسخ لوحة الجهة التجريبية تُسجَّل صراحةً في المتصفّح قبل الرسم (sideEffects: false).
  const locale = useLocale();
  useState(() => registerDonorDemos(locale));
  // the trial session starts in the shell's effect, after this screen mounts: until it does,
  // nothing is fetched, so no call ever reaches the real server from the trial.
  const t = useCopy(COPY);
  const { entityId } = Route.useParams();
  const demo = useDemo();
  if (!demo)
    return <div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-secondary" />;
  return (
    <DonorBoard
      entityId={entityId}
      reportHref={`/try/donor/${entityId}/report`}
      shell={({ title, description, children }) => (
        <div>
          <TryRoleHeader role={t.role} title={title} lead={description ?? t.lead} real={t.real}>
            <span className="inline-flex items-center rounded-full bg-bridge-bright/15 px-3 py-1 text-xs font-semibold text-bridge-ink">
              {t.sample}
            </span>
          </TryRoleHeader>
          <p className="mt-4 text-sm text-muted-foreground">{t.simulated}</p>
          <div className="mt-6">{children}</div>
        </div>
      )}
    />
  );
}
