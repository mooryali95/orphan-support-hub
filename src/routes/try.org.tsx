import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { OrgInbox } from "@/components/org/OrgInbox";
import { OrgCompletenessLine, RejectionLine } from "@/components/org/OrgFileNotes";
import { OrgPledges } from "@/components/org/OrgPledges";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { Badge } from "@/components/ui/badge";
import { pageTitle } from "@/config/brand";
import { useDemo } from "@/lib/demo-mode";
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
    sample: "بيانات نموذجية",
    approved: "اعتمدتها الإدارة",
    simulated:
      "الرسائل والتبرّعات هنا محاكاة، والأطفال خياليون. اعتمد رسالةً أو ارفضها لترى الصندوق يتغيّر.",
    filesTitle: "ملفّات الجهة (نموذجية)",
    fileReturned: "ملفّ خيالي أعادته الإدارة",
    returnedNote: "صورة شهادة الميلاد غير مقروءة",
    filePublished: "ملفّ خيالي منشور",
  },
  en: {
    ...COPY_HEAD.en,
    role: "Field organization",
    title: "A sample field organization",
    lead: "What waits for the organization: sponsor messages it reviews before they reach a child, and capability and in-kind giving directed to it.",
    real: "an organization uploads no child file before the admin team approves it, and never sees the sponsor's name or the supporter's identity",
    sample: "Sample data",
    approved: "Approved by the admin team",
    simulated:
      "The messages and giving here are simulated, and the children are fictional. Approve or reject a message to see the inbox change.",
    filesTitle: "Organization files (sample)",
    fileReturned: "A fictional file returned by the admin team",
    returnedNote: "the birth certificate scan is unreadable",
    filePublished: "A fictional published file",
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
  const t = useCopy(COPY);
  const demo = useDemo();
  if (!demo)
    return <div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-secondary" />;
  return (
    <div>
      <TryRoleHeader role={t.role} title={t.title} lead={t.lead} real={t.real}>
        <span className="inline-flex items-center rounded-full bg-bridge-bright/15 px-3 py-1 text-xs font-semibold text-bridge-ink">
          {t.sample}
        </span>
      </TryRoleHeader>
      <p className="mt-4 text-sm text-muted-foreground">{t.simulated}</p>
      <div className="mt-6">
        <Badge className="mb-6">{t.approved}</Badge>
        <OrgInbox />
        <section aria-labelledby="try-org-files" className="mt-8 space-y-3">
          <h2 id="try-org-files" className="text-lg font-bold">
            {t.filesTitle}
          </h2>
          <div className="rounded-2xl border border-border bg-card p-4">
            <h3 className="font-bold">{t.fileReturned}</h3>
            <RejectionLine code="documents_unclear" reason={t.returnedNote} />
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <h3 className="font-bold">{t.filePublished}</h3>
            <OrgCompletenessLine filled={4} missing={["health", "aspiration"]} />
          </div>
        </section>
        <OrgPledges orgId={TRY_ORG_ID} />
      </div>
    </div>
  );
}
