import { lazy, Suspense, useState } from "react";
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
  const key = `${demo ? "demo" : (user?.id ?? "guest")}:${orphanId ?? "general"}`;
  // the trial loads the engine at the visitor's first move (page budget, PERF-TRY)
  if (demo) return <AssistantIdle key={key} {...(orphanId ? { orphanId } : {})} />;
  return (
    <Suspense fallback={guest}>
      <AssistantChat key={key} {...(orphanId ? { orphanId } : {})} signedIn demo={demo} />
    </Suspense>
  );
}

/**
 * The trial before its first move: the same header, suggestions and question box, all live. A
 * focus, a keystroke or a suggestion loads the engine, which takes over with what was typed or
 * asks the pressed suggestion, so nothing the visitor did is lost.
 */
function AssistantIdle({ orphanId }: { orphanId?: string }) {
  const c = useCopy(COPY);
  const [start, setStart] = useState<{ q?: string } | null>(null);
  const [draft, setDraft] = useState("");
  const idle = (
    <section aria-label={c.conversation} className="flex min-h-0 flex-col" data-assistant-idle>
      <AssistantHeader disabled onNew={() => {}} />
      <div className="relative h-[min(48dvh,560px)] min-h-64 flex-1 overflow-y-hidden">
        <div className="h-full w-full overflow-y-auto">
          <div className="flex flex-col gap-6 px-0 py-6" role="log" aria-label={c.log}>
            <AssistantEmpty disabled={start !== null} onAsk={(q) => setStart({ q })} />
          </div>
        </div>
      </div>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => setStart((s) => s ?? {})}
        aria-label={c.yourQuestion}
        placeholder={orphanId ? c.placeholderFile : c.placeholder}
        maxLength={2000}
        className="border-input bg-background focus-visible:ring-ring min-h-24 w-full rounded-xl border px-3 py-2 text-base focus-visible:ring-2 focus-visible:outline-none"
      />
      <AssistantFooter demo {...(orphanId ? { orphanId } : {})} />
    </section>
  );
  if (!start) return idle;
  return (
    <Suspense fallback={idle}>
      <AssistantChat
        {...(orphanId ? { orphanId } : {})}
        signedIn
        demo
        firstQuestion={start.q}
        draft={draft}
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
