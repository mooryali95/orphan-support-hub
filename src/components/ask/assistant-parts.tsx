import { Link } from "@tanstack/react-router";
import { FileText, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { defineCopy, useCopy } from "@/lib/locale";

/**
 * What the assistant shows with or without the chat engine: its copy, header, empty state,
 * sign-in and footer. Shared by the guest view (`SupporterAssistant`) and the live chat
 * (`AssistantChat`) so the chat engine stays in its own chunk.
 */
export const ASSISTANT_COPY = defineCopy("components/SupporterAssistant", {
  ar: {
    suggestions: ["كيف أبدأ الكفالة؟", "هل يمكنني إيقاف الكفالة؟", "كيف تُحمى معلومات الطفل؟"],
    unreachable: "تعذّر الوصول إلى مساعد الأسئلة. حاول لاحقاً.",
    noAnswer: "لم تتوفر إجابة لهذا السؤال. لم يُسجّل أي طلب كفالة.",
    limit: "وصلت المحادثة إلى حدّها. ابدأ محادثة جديدة.",
    conversation: "محادثة مساعد الداعمين",
    publishedOnly: "المعلومات المنشورة فقط",
    newChat: "محادثة جديدة",
    log: "الأسئلة والإجابات",
    emptyTitle: "ما الذي تودّ معرفته؟",
    emptyText:
      "اختر سؤالاً شائعاً أو اكتب سؤالك. الإجابة من الملفّات المنشورة وشروط الكفالة وحدها.",
    reviewing: "مراجعة المعلومات",
    copyAnswer: "نسخ الإجابة",
    copied: "نُسخت الإجابة.",
    copyFailed: "تعذّر نسخ الإجابة.",
    waiting: "جارٍ مراجعة المعلومات المنشورة…",
    latest: "آخر إجابة",
    stopped: "تم إيقاف الإجابة، وبقي الجزء المكتوب.",
    yourQuestion: "سؤالك",
    placeholderFile: "اسأل عن المعلومات المنشورة لهذا الملفّ…",
    placeholder: "اكتب سؤالك عن الكفالة…",
    noPersonal: "لا تكتب بيانات شخصية أو معلومات دفع",
    stop: "إيقاف الإجابة",
    send: "إرسال السؤال",
    signIn: "سجّل الدخول لطرح سؤالك",
    disclaimer:
      "إجابات آلية قد تخطئ، والمرجع هو الملفّ المنشور وشروط الكفالة. المحادثة لهذه الجلسة فقط ولا تُحفظ في حسابك.",
    sampleDisclaimer:
      "إجابات العرض جاهزة مسبقاً من نصوص المنصّة المنشورة، ولا يُرسل سؤالك إلى أيّ خدمة.",
    steps: "خطوات الكفالة",
    file: "الملفّ المنشور",
  },
  en: {
    suggestions: [
      "How do I start a sponsorship?",
      "Can I pause a sponsorship?",
      "How is a child's information protected?",
    ],
    unreachable: "We couldn't reach the question assistant. Try again later.",
    noAnswer: "No answer was available for this question. No sponsorship request was recorded.",
    limit: "This conversation reached its limit. Start a new one.",
    conversation: "Supporter assistant conversation",
    publishedOnly: "Published information only",
    newChat: "New conversation",
    log: "Questions and answers",
    emptyTitle: "What would you like to know?",
    emptyText:
      "Pick a common question or write your own. Answers come only from published files and the sponsorship terms.",
    reviewing: "Reviewing the information",
    copyAnswer: "Copy answer",
    copied: "Answer copied.",
    copyFailed: "Couldn't copy the answer.",
    waiting: "Reviewing the published information…",
    latest: "Latest answer",
    stopped: "The answer was stopped. What was written stays.",
    yourQuestion: "Your question",
    placeholderFile: "Ask about this file's published information…",
    placeholder: "Write your question about sponsorship…",
    noPersonal: "Don't write personal details or payment information",
    stop: "Stop the answer",
    send: "Send question",
    signIn: "Sign in to ask your question",
    disclaimer:
      "Automated answers can be wrong. The published file and sponsorship terms are the reference. This conversation lasts for this session only and isn't saved to your account.",
    sampleDisclaimer:
      "Demo answers are prepared in advance from the platform's published text, and your question is sent to no service.",
    steps: "Sponsorship steps",
    file: "Published file",
  },
});

const COPY = ASSISTANT_COPY;

export function AssistantHeader({ disabled, onNew }: { disabled: boolean; onNew: () => void }) {
  const c = useCopy(COPY);
  return (
    <div className="flex items-center justify-between border-b border-border pb-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 text-primary" aria-hidden="true" /> {c.publishedOnly}
      </div>
      <Button
        variant="ghost"
        size="icon"
        title={c.newChat}
        aria-label={c.newChat}
        className="size-11"
        disabled={disabled}
        onClick={onNew}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

export function AssistantEmpty({
  disabled,
  onAsk,
}: {
  disabled: boolean;
  onAsk: (text: string) => void;
}) {
  const c = useCopy(COPY);
  return (
    <div className="py-6">
      <h2 className="text-xl font-semibold">{c.emptyTitle}</h2>
      <p className="mt-2 max-w-prose text-sm leading-7 text-muted-foreground">{c.emptyText}</p>
      <div className="mt-6 flex flex-col items-start gap-2">
        {c.suggestions.map((text) => (
          <Button
            key={text}
            variant="outline"
            className="h-auto min-h-11 max-w-full whitespace-normal text-start"
            disabled={disabled}
            onClick={() => onAsk(text)}
          >
            {text}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function AssistantSignIn() {
  const c = useCopy(COPY);
  return (
    <div className="border-t border-border py-5">
      <AuthDialog
        trigger={(open) => (
          <Button className="min-h-11" onClick={open}>
            {c.signIn}
          </Button>
        )}
      />
    </div>
  );
}

export function AssistantFooter({ demo, orphanId }: { demo: boolean; orphanId?: string }) {
  const c = useCopy(COPY);
  return (
    <>
      <p className="mt-3 text-xs leading-6 text-muted-foreground">
        {demo ? c.sampleDisclaimer : c.disclaimer}
      </p>
      <div className="mt-4 flex flex-wrap gap-4 text-sm text-primary">
        <Link to="/how-it-works" className="inline-flex min-h-11 items-center gap-1">
          <FileText className="size-4" aria-hidden="true" /> {c.steps}
        </Link>
        {orphanId && !demo && (
          <Link
            to="/orphans/$orphanId"
            params={{ orphanId }}
            className="inline-flex min-h-11 items-center"
          >
            {c.file}
          </Link>
        )}
      </div>
    </>
  );
}
