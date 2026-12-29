import { createFileRoute } from "@tanstack/react-router";
import { HandHeart } from "lucide-react";
import { useState } from "react";

import type { BandFigure } from "@/components/kit/RoleBand";
import { OrgInbox, useOrgInbox } from "@/components/org/OrgInbox";
import { OrgCompletenessLine, RejectionLine } from "@/components/org/OrgFileNotes";
import { OrgPledges, useOrgPledges } from "@/components/org/OrgPledges";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { StateChip } from "@/components/ui/state-chip";
import { pageTitle } from "@/config/brand";
import { useDemo } from "@/lib/demo-mode";
import { jumpTo } from "@/lib/jump-to";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { registerOrgDemos, TRY_ORG_ID } from "@/lib/try-org";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.org.head", {
  ar: {
    pageTitle: "الجهة الميدانية: عرض تفاعلي",
  },
  en: {
    pageTitle: "Field organization: interactive demo",
  },
});

const COPY = defineCopy("routes/try.org", {
  ar: {
    ...COPY_HEAD.ar,
    role: "جهة ميدانية",
    title: "جهة ميدانية نموذجية",
    lead: "ما ينتظر الجهة: رسائل كفلاء تراجعها قبل أن تصل الطفل، وتبرّعات التأهيل والعيني الموجّهة إليها.",
    real: "لا ترفع الجهة ملفّ طفل قبل أن تعتمدها الإدارة، ولا يظهر لها اسم الكافل ولا هويّة الداعم",
    approved: "اعتمدتها الإدارة",
    simulated:
      "الرسائل والتبرّعات هنا محاكاة، والأطفال خياليون. اعتمد رسالةً أو ارفضها لترى الصندوق يتغيّر.",
    filesTitle: "ملفّات الجهة (نموذجية)",
    fileReturned: "ملفّ خيالي أعادته الإدارة",
    returnedNote: "صورة شهادة الميلاد غير مقروءة",
    filePublished: "ملفّ خيالي منشور",
    returned: "يحتاج تصحيحاً",
    live: "منشور",
    fMessages: "رسائل تنتظر مراجعتك",
    fReturned: "ملفّات تحتاج تصحيحاً",
    fPublished: "ملفّات منشورة",
    fGiving: "تبرّعات موجّهة إليكم",
  },
  en: {
    ...COPY_HEAD.en,
    role: "Field organization",
    title: "A sample field organization",
    lead: "What waits for the organization: sponsor messages it reviews before they reach a child, and capability and in-kind giving directed to it.",
    real: "an organization uploads no child file before the admin team approves it, and never sees the sponsor's name or the supporter's identity",
    approved: "Approved by the admin team",
    simulated:
      "The messages and giving here are simulated, and the children are fictional. Approve or reject a message to see the inbox change.",
    filesTitle: "Organization files (sample)",
    fileReturned: "A fictional file returned by the admin team",
    returnedNote: "the birth certificate scan is unreadable",
    filePublished: "A fictional published file",
    returned: "Needs a correction",
    live: "Published",
    fMessages: "Messages awaiting your review",
    fReturned: "Files that need a correction",
    fPublished: "Published files",
    fGiving: "Gifts directed to you",
  },
});

export const Route = createFileRoute("/try/org")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, true, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TryOrg,
});

function TryOrg() {
  // النسخ التجريبية تُسجَّل صراحةً قبل الرسم (sideEffects: false).
  const locale = useLocale();
  useState(() => registerOrgDemos(locale));
  const demo = useDemo();
  if (!demo)
    return <div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-secondary" />;
  return <TryOrgBody />;
}

/** تُركَّب داخل جلسة العرض وحدها، فلا يسأل عدّاد الرأس الخادم الحقيقي. */
function TryOrgBody() {
  const t = useCopy(COPY);
  const inbox = useOrgInbox();
  const giving = useOrgPledges(TRY_ORG_ID);
  const toFiles = () => jumpTo("try-org-files");
  const figures: BandFigure[] = [
    {
      label: t.fMessages,
      value: inbox.data ? String(inbox.data.messages?.length ?? 0) : null,
      waiting: inbox.isPending,
      dot: "bg-gold",
      onClick: () => jumpTo("org-inbox-h"),
    },
    { label: t.fReturned, value: "1", dot: "bg-gold-soft", onClick: toFiles },
    { label: t.fPublished, value: "1", dot: "bg-shore-thrive", onClick: toFiles },
    {
      label: t.fGiving,
      value: giving.data ? String(giving.data.pledges.length) : null,
      waiting: giving.isPending,
      onClick: () => jumpTo("org-pledges"),
    },
  ];
  return (
    <div>
      <TryRoleHeader
        role={t.role}
        title={t.title}
        lead={t.lead}
        real={t.real}
        sample={t.simulated}
        icon={<HandHeart />}
        figures={figures}
      >
        <StateChip tone="success">{t.approved}</StateChip>
      </TryRoleHeader>
      <div className="mt-8">
        <OrgInbox />
        <section aria-labelledby="try-org-files" className="mt-8 space-y-3">
          <h2 id="try-org-files" className="text-lg font-bold">
            {t.filesTitle}
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-2xl border border-s-4 border-border border-s-bridge bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{t.fileReturned}</h3>
                <StateChip tone="warning">{t.returned}</StateChip>
              </div>
              <RejectionLine code="documents_unclear" reason={t.returnedNote} />
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{t.filePublished}</h3>
                <StateChip tone="success">{t.live}</StateChip>
              </div>
              <OrgCompletenessLine filled={4} missing={["health", "aspiration"]} />
            </div>
          </div>
        </section>
        <OrgPledges orgId={TRY_ORG_ID} />
      </div>
    </div>
  );
}
