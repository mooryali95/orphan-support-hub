import { lazy, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import {
  ASSISTANT_COPY,
  AssistantEmpty,
  AssistantFooter,
  AssistantHeader,
  AssistantSignIn,
} from "@/components/ask/assistant-parts";
import { useDemo } from "@/lib/demo-mode";
import { useCopy } from "@/lib/locale";

// The chat engine (AI SDK, markdown, prompt input) loads only when the visitor can ask.
const AssistantChat = lazy(() => import("@/components/ask/AssistantChat"));

const COPY = ASSISTANT_COPY;

export function SupporterAssistant({ orphanId }: { orphanId?: string }) {
  const { user } = useAuth();
  const demo = useDemo();
  const signedIn = demo || Boolean(user);
  const guest = <AssistantGuest {...(orphanId ? { orphanId } : {})} />;
  if (!signedIn) return guest;
  return (
    <Suspense fallback={guest}>
      <AssistantChat
        key={`${demo ? "demo" : (user?.id ?? "guest")}:${orphanId ?? "general"}`}
        {...(orphanId ? { orphanId } : {})}
        signedIn
        demo={demo}
      />
    </Suspense>
  );
}

/** Before sign in: the same page, nothing to send, so no chat engine is loaded. */
function AssistantGuest({ orphanId }: { orphanId?: string }) {
  const c = useCopy(COPY);
  return (
    <section aria-label={c.conversation} className="flex min-h-0 flex-col">
      <AssistantHeader disabled onNew={() => {}} />
      <div className="relative h-[min(48dvh,560px)] min-h-64 flex-1 overflow-y-hidden">
        <div className="h-full w-full overflow-y-auto">
          <div className="flex flex-col gap-6 px-0 py-6" role="log" aria-label={c.log}>
            <AssistantEmpty disabled onAsk={() => {}} />
          </div>
        </div>
      </div>
      <AssistantSignIn />
      <AssistantFooter demo={false} {...(orphanId ? { orphanId } : {})} />
    </section>
  );
}
