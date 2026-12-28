import { createFileRoute } from "@tanstack/react-router";
import { DoorOpen } from "lucide-react";

import { DashboardShell } from "@/components/DashboardShell";
import { useWorkspaceFigures, WorkspacesBoard } from "@/components/workspaces/WorkspacesBoard";
import { brandFor, pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

// The head's copy lives here, not in the board: importing the board into the route's head would
// pull it and its server functions into every page's bundle.
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const HEAD_HEAD = defineCopy("routes/workspaces.head", {
  ar: {
    title: "بواباتي",
    description: (name: string) => `كل أدوارك في ${name} في مكانٍ واحد.`,
  },
  en: {
    title: "My workspaces",
    description: (name: string) => `All your roles on ${name} in one place.`,
  },
});

const HEAD = defineCopy("routes/workspaces", {
  ar: {
    ...HEAD_HEAD.ar,
    lead: "كل دورٍ لك في المنصّة بابٌ مستقل. ترى هنا ما يحقّ لك وحده.",
  },
  en: {
    ...HEAD_HEAD.en,
    lead: "Each role you hold on the platform is its own door. Here you see only what is yours.",
  },
});

export const Route = createFileRoute("/_authenticated/workspaces")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const c = copyOf(HEAD_HEAD, l);
    return {
      meta: [
        { title: pageTitle(c.title, false, l) },
        { name: "description", content: c.description(brandFor(l).name) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: WorkspacesPage,
});

function WorkspacesPage() {
  const c = useCopy(HEAD);
  const figures = useWorkspaceFigures();
  return (
    <DashboardShell title={c.title} description={c.lead} band={{ icon: <DoorOpen />, figures }}>
      <WorkspacesBoard />
    </DashboardShell>
  );
}
