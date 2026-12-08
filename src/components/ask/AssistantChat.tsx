import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type ChatTransport, type UIMessage, type UIMessageChunk } from "ai";
import { ArrowUp, Copy, Square } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageAction,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
import { Reasoning, ReasoningTrigger, ReasoningContent } from "@/components/ai-elements/reasoning";
import { Shimmer } from "@/components/ai-elements/shimmer";
import {
  ASSISTANT_COPY as COPY,
  AssistantEmpty,
  AssistantFooter,
  AssistantHeader,
  AssistantSignIn,
} from "@/components/ask/assistant-parts";
import { useDataFn } from "@/lib/data-port";
import { useCopy, useLocale } from "@/lib/locale";

/**
 * The live conversation (AI SDK chat, markdown, prompt input). Its own chunk, loaded only
 * once a visitor can ask (signed in, or the trial), so the guest's first visit to «/ask»
 * carries none of it.
 */
type ReplyInput = { data: { question: string; locale: string; orphanId?: string } };

/** Outside the trial there is no prepared answer: the port returns null and the gateway answers. */
const noPreparedAnswer = async (_input?: ReplyInput): Promise<string | null> => null;

/**
 * The trial's transport: the answer comes from the prepared replies the trial registers
 * (`assistant.reply`), streamed locally. Nothing reaches `/api` or the AI gateway.
 */
function preparedTransport(
  reply: (input: ReplyInput) => Promise<string | null>,
  orphanId: string | undefined,
  fallback: string,
  locale: string,
): ChatTransport<UIMessage> {
  return {
    async sendMessages({ messages }) {
      const last = messages.at(-1);
      const question = last?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ") ?? "";
      const text =
        (await reply({ data: { question, locale, ...(orphanId ? { orphanId } : {}) } })) ??
        fallback;
      const id = "prepared";
      const chunks: UIMessageChunk[] = [
        { type: "start" },
        { type: "text-start", id },
        { type: "text-delta", id, delta: text },
        { type: "text-end", id },
        { type: "finish" },
      ];
      return new ReadableStream<UIMessageChunk>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });
    },
    reconnectToStream: async () => null,
  };
}

export default function AssistantConversation({
  orphanId,
  signedIn,
  demo,
  firstQuestion,
  draft = "",
}: {
  orphanId?: string;
  signedIn: boolean;
  demo: boolean;
  /** a suggestion pressed before the engine loaded: asked once on mount */
  firstQuestion?: string | undefined;
  /** what the visitor typed before the engine loaded */
  draft?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const reply = useDataFn("assistant.reply", noPreparedAnswer);
  const [question, setQuestion] = useState(draft);
  const [notice, setNotice] = useState("");
  const [stopped, setStopped] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const focus = () => input.current?.focus({ preventScroll: true });
  const transport = useMemo<ChatTransport<UIMessage>>(
    () =>
      demo
        ? preparedTransport(reply, orphanId, c.noAnswer, locale)
        : new DefaultChatTransport({
            api: "/api/public/supporter-assistant",
            body: orphanId ? { orphanId } : {},
            headers: async () => {
              const { data } = await supabase.auth.getSession();
              return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
            },
            fetch: async (url, init) => {
              const response = await fetch(url, init);
              if (!response.ok) {
                let message = c.unreachable;
                try {
                  const body: unknown = await response.json();
                  if (
                    body &&
                    typeof body === "object" &&
                    "error" in body &&
                    typeof body.error === "string"
                  )
                    message = body.error;
                } catch {
                  /* Safe message remains. */
                }
                throw new Error(message);
              }
              return response;
            },
          }),
    [orphanId, demo, reply, c.noAnswer, c.unreachable, locale],
  );
  const { messages, sendMessage, status, error, stop, setMessages, clearError } = useChat({
    transport,
    onFinish: ({ message, isAbort, isError }) => {
      if (
        !isAbort &&
        !isError &&
        !message.parts.some((part) => part.type === "text" && part.text.trim())
      ) {
        setNotice(c.noAnswer);
      }
      focus();
    },
    onError: () => focus(),
  });
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    if (signedIn) focus();
  }, [signedIn]);
  useEffect(() => {
    if (!busy && signedIn) input.current?.focus({ preventScroll: true });
  }, [busy, signedIn]);
  const allowedLinks = new Set([
    "/orphans",
    "/support",
    "/how-it-works",
    "/dashboard",
    ...(orphanId ? [`/orphans/${orphanId}`] : []),
  ]);
  const markdownComponents = {
    a: ({ href, children }: ComponentProps<"a">) =>
      href && allowedLinks.has(href) ? (
        <a href={href} className="text-primary underline">
          {children}
        </a>
      ) : (
        <span>{children}</span>
      ),
    img: () => null,
  };
  async function ask(text: string) {
    if (!signedIn || busy || !text.trim()) return;
    setNotice("");
    setStopped(false);
    clearError();
    if (messages.length >= 20) {
      setNotice(c.limit);
      return;
    }
    setQuestion("");
    focus();
    await sendMessage({ text: text.trim() });
  }
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !firstQuestion) return;
    asked.current = true;
    void ask(firstQuestion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, with the first question
  }, []);
  const last = messages.at(-1);
  const waiting =
    busy &&
    (last?.role !== "assistant" || !last.parts.some((p) => p.type === "text" && p.text.trim()));
  return (
    <section aria-label={c.conversation} className="flex min-h-0 flex-col">
      <AssistantHeader
        disabled={busy || messages.length === 0}
        onNew={() => {
          setMessages([]);
          clearError();
          setNotice("");
          setStopped(false);
          focus();
        }}
      />
      <Conversation className="h-[min(48dvh,560px)] min-h-64">
        <ConversationContent className="gap-6 px-0 py-6" role="log" aria-label={c.log}>
          {messages.length === 0 && (
            <AssistantEmpty disabled={!signedIn} onAsk={(text) => void ask(text)} />
          )}
          {messages.map((message) => (
            <Message key={message.id} from={message.role} className="max-w-full">
              <MessageContent
                className={
                  message.role === "user"
                    ? "group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground break-words"
                    : "w-full break-words leading-8"
                }
              >
                {message.parts.map((part, i) => {
                  if (part.type === "text")
                    return message.role === "user" ? (
                      <p key={i} className="whitespace-pre-wrap">
                        {part.text}
                      </p>
                    ) : (
                      <MessageResponse
                        key={i}
                        components={markdownComponents}
                        isAnimating={busy && message.id === last?.id}
                      >
                        {part.text}
                      </MessageResponse>
                    );
                  if (part.type === "reasoning" && part.text)
                    return (
                      <Reasoning
                        key={i}
                        defaultOpen={false}
                        isStreaming={busy && message.id === last?.id}
                      >
                        <ReasoningTrigger>{c.reviewing}</ReasoningTrigger>
                        <ReasoningContent>{part.text}</ReasoningContent>
                      </Reasoning>
                    );
                  return null;
                })}
              </MessageContent>
              {message.role === "assistant" &&
                !busy &&
                message.parts.some((p) => p.type === "text" && p.text) && (
                  <MessageAction
                    label={c.copyAnswer}
                    tooltip={c.copyAnswer}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          message.parts
                            .filter((p) => p.type === "text")
                            .map((p) => p.text)
                            .join("\n"),
                        );
                        setNotice(c.copied);
                      } catch {
                        setNotice(c.copyFailed);
                      }
                    }}
                  >
                    <Copy />
                  </MessageAction>
                )}
            </Message>
          ))}
          {waiting && (
            <div role="status">
              <Shimmer>{c.waiting}</Shimmer>
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton aria-label={c.latest} />
      </Conversation>
      {error && (
        <p role="alert" className="mb-3 break-words text-sm text-destructive">
          {error.message}
        </p>
      )}
      {(notice || stopped) && (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {notice || c.stopped}
        </p>
      )}
      {signedIn ? (
        <PromptInput onSubmit={({ text }) => ask(text)}>
          <PromptInputTextarea
            ref={input}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-label={c.yourQuestion}
            placeholder={orphanId ? c.placeholderFile : c.placeholder}
            maxLength={2000}
            className="min-h-24 text-base"
          />
          <PromptInputFooter className="justify-between">
            <span className="text-xs text-muted-foreground">{c.noPersonal}</span>
            <PromptInputSubmit
              status={status}
              onStop={() => {
                stop();
                setStopped(true);
                focus();
              }}
              aria-label={busy ? c.stop : c.send}
              title={busy ? c.stop : c.send}
              disabled={!busy && !question.trim()}
              className="size-11 shrink-0"
            >
              {busy ? <Square /> : <ArrowUp />}
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>
      ) : (
        <AssistantSignIn />
      )}
      <AssistantFooter demo={demo} {...(orphanId ? { orphanId } : {})} />
    </section>
  );
}
