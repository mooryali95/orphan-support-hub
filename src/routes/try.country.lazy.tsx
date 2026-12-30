import { createLazyFileRoute } from "@tanstack/react-router";
import { ClipboardCheck } from "lucide-react";

import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { TryCountryTeam } from "@/components/try/TryCountryTeam";
import { defineCopy, useCopy } from "@/lib/locale";

export const Route = createLazyFileRoute("/try/country")({ component: TryCountry });

const COPY = defineCopy("routes/try.country", {
  ar: {
    role: "فريق الدولة",
    title: "التحقق في دولتك",
    lead: "فريق كلّ دولةٍ يرى ملفّات دولته وحدها: ما وصل من الندوة ومن منصّة المكتب، وما اختلفا عليه، وما نبّهت إليه المنصّة. بدّل الدور لترى ما يحقّ لكلٍّ منهم.",
    sample:
      "دولٌ خمس بملفّاتٍ نموذجية مستعارة ومنصّات مكاتب تجريبية. الحسم والرفع والربط محاكاةٌ في هذه الجلسة وحدها، لا تصل الخادم ولا تمسّ طفلاً أو دفعة.",
    real: "كلّ عضوٍ يدخل بحسابه ودوره، ولا يحسم أحدٌ تغييراً رفعه بنفسه",
  },
  en: {
    role: "Country team",
    title: "Verification in your country",
    lead: "Each country's team sees only its own files: what arrived from WAMY and from the office platform, where they disagree, and what the platform flagged. Switch roles to see what each one may do.",
    sample:
      "Five countries with fictional sample files and demo office platforms. Settling, uploading and linking are simulated in this session only; nothing reaches the server or touches a child or a payment.",
    real: "each member signs in with their own account and role, and nobody settles a change they uploaded",
  },
});

/** فريق الدولة في العرض: مشرفٌ أو مدخل بياناتٍ أو مطّلع، على اللوحة الحقيقية نفسها. */
function TryCountry() {
  const t = useCopy(COPY);
  return (
    <div>
      <TryCountryTeam
        header={(figures) => (
          <TryRoleHeader
            role={t.role}
            title={t.title}
            lead={t.lead}
            real={t.real}
            sample={t.sample}
            icon={<ClipboardCheck />}
            figures={figures}
          />
        )}
      />
    </div>
  );
}
