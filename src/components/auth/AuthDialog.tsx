import { lazy, type ReactNode, Suspense, useRef, useState } from "react";

import { defineCopy, useCopy } from "@/lib/locale";

// الترويسة في كلّ صفحة، والنافذة نادراً ما تُفتح: فهي ومكتبة النوافذ تُحمَّلان مع أوّل ضغطة
// (ميزانية الصفحات، `AuthDialog.test.ts`).
const AuthSheet = lazy(() => import("./AuthSheet"));

const COPY = defineCopy("components/auth/AuthDialog", {
  ar: {
    title: "ادخل لتكمل",
    hint: "بصمتك، أو رمزٌ يصلك، أو جوجل، وتبقى حيث أنت.",
    consent: "بالمتابعة توافق على شروط الاستخدام وسياسة الخصوصية، فهذه منصّةٌ تعالج بيانات أطفال.",
  },
  en: {
    title: "Sign in to continue",
    hint: "Your passkey, a code sent to you, or Google, and you stay right where you are.",
    consent:
      "By continuing you agree to the terms of use and privacy policy; this platform handles children's data.",
  },
});

/**
 * الدخول فوق الصفحة لا بدلها: الخريطة والدولة والمنطقة المفتوحة تبقى
 * خلف النافذة، وبعد الدخول تُغلق فيكمل الزائر من حيث كان.
 */
export function AuthDialog({
  trigger,
  title: titleProp,
  hint: hintProp,
  onDone,
  simple,
  onOpen,
}: {
  trigger: (open: () => void) => ReactNode;
  title?: string;
  hint?: string;
  onDone?: () => void;
  /** أقصر طريق: بلا رابط كلمة المرور (انظر `AuthPanel`) */
  simple?: boolean;
  /** قبل أن تُفتح النافذة: لحفظ ما يلزم إن غادر الزائر الصفحة للدخول (جوجل) */
  onOpen?: () => void;
}) {
  const c = useCopy(COPY);
  const title = titleProp ?? c.title;
  const hint = hintProp ?? c.hint;
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  return (
    <>
      {trigger(() => {
        onOpen?.();
        opener.current = document.activeElement as HTMLElement | null;
        setLoaded(true);
        setOpen(true);
      })}
      {loaded && (
        <Suspense fallback={null}>
          <AuthSheet
            open={open}
            onOpenChange={setOpen}
            title={title}
            hint={hint}
            consent={c.consent}
            opener={opener}
            {...(simple ? { simple } : {})}
            {...(onDone ? { onDone } : {})}
          />
        </Suspense>
      )}
    </>
  );
}
