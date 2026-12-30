import { createFileRoute } from "@tanstack/react-router";
import { Languages } from "lucide-react";
import { useEffect, useState } from "react";

import { DashboardShell } from "@/components/DashboardShell";
import { TranslateBoard } from "@/components/translate/TranslateBoard";
import { pageTitle } from "@/config/brand";
import { supabase } from "@/integrations/supabase/client";
import { copyOf, defineCopy } from "@/lib/locale";

// عنوان الصفحة وحده هنا: نسخة الشاشة كلّها تبقى في قطعتها ولا تدخل الحزمة الأولى.
const HEAD = defineCopy("routes/translate.head", {
  ar: { title: "مراجعة الترجمة" },
  en: { title: "Translation review" },
});

export const Route = createFileRoute("/_authenticated/translate/$locale")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: ReviewPage,
});

/**
 * مراجعة الترجمة: لمراجع اللغة من مكتب الدولة، وللإدارة. الشاشة في `TranslateBoard`،
 * وتشاركها نسختها التجريبية.
 */
function ReviewPage() {
  const { locale } = Route.useParams();
  const { roles } = Route.useRouteContext();
  const isAdmin = roles.includes("admin");
  // النشر للإدارة بجلسة aal2 (is_admin في القاعدة يرفض aal1 لمن فعّل عاملاً ثانياً).
  // هنا نعرف ذلك قبل الضغط، فيُعطَّل الزرّ بسببٍ مقروء ورابطٍ إلى التحقّق بدل خطأٍ بعد النداء.
  const [needsStepUp, setNeedsStepUp] = useState(false);
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (live && data) setNeedsStepUp(data.currentLevel !== "aal2" && data.nextLevel === "aal2");
    });
    return () => {
      live = false;
    };
  }, [isAdmin]);
  return (
    <TranslateBoard
      locale={locale}
      isAdmin={isAdmin}
      needsStepUp={needsStepUp}
      links={{ admin: "/admin", workspaces: "/workspaces" }}
      shell={({ title, description, role, figures, children }) => (
        <DashboardShell
          title={title}
          description={description}
          band={{ role, icon: <Languages />, figures }}
        >
          {children}
        </DashboardShell>
      )}
    />
  );
}
