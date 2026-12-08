import { createFileRoute } from "@tanstack/react-router";

import { DashboardShell } from "@/components/DashboardShell";
import { ChildProfilePage } from "@/components/child-profile/ChildProfilePage";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

const COPY_HEAD = defineCopy("routes/_authenticated/children.profile.head", {
  ar: {
    title: "ملفّ الطفل",
  },
  en: {
    title: "Child profile",
  },
});

/** ملفّ الطفل الكامل لمن أذنت له الإدارة (20261228117000)؛ لا يُفهرس ولا يصل التجربة. */
export const Route = createFileRoute("/_authenticated/children/$orphanId/profile")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: ProfileRoute,
});

function ProfileRoute() {
  const { orphanId } = Route.useParams();
  const c = useCopy(COPY_HEAD);
  return (
    <DashboardShell title={c.title}>
      <ChildProfilePage orphanId={orphanId} />
    </DashboardShell>
  );
}
