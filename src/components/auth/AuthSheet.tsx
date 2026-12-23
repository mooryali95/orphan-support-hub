import { lazy, Suspense, type RefObject } from "react";

import { KahataynMark } from "@/components/brand/KahataynMark";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

// لوحة الدخول (البصمة والرموز وجوجل ومكتباتها) لا تُحمَّل إلا حين تُفتح النافذة.
const AuthPanel = lazy(() => import("./AuthPanel").then((m) => ({ default: m.AuthPanel })));

/** نافذة الدخول نفسها: تُحمَّل مع أوّل ضغطة على بابها (`AuthDialog`). */
export default function AuthSheet({
  open,
  onOpenChange,
  title,
  hint,
  consent,
  simple,
  opener,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hint: string;
  consent: string;
  simple?: boolean;
  /** ما كان عليه التركيز حين فُتحت: لا زناد هنا يعيده Radix إليه، فيضيع مكان من يكتب بلوحته */
  opener: RefObject<HTMLElement | null>;
  onDone?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // on a phone with the keyboard open every sign in option stays reachable: the sheet
        // sits at the top and scrolls inside itself instead of hiding below the keyboard
        data-auth-dialog
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          opener.current?.focus();
        }}
        className="max-h-[calc(100dvh-2rem)] max-w-sm overflow-y-auto overscroll-contain rounded-3xl p-6 max-sm:top-4 max-sm:translate-y-0 sm:max-w-sm"
      >
        <KahataynMark className="h-10 w-auto" />
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{hint}</DialogDescription>
        <Suspense
          fallback={
            <div className="space-y-3" aria-busy="true">
              <div className="h-6 w-2/3 animate-pulse rounded-lg bg-muted" />
              <div className="h-11 animate-pulse rounded-xl bg-muted" />
              <div className="h-11 animate-pulse rounded-xl bg-muted" />
            </div>
          }
        >
          <AuthPanel
            title={title}
            hint={hint}
            {...(simple ? { simple } : {})}
            onDone={() => {
              onOpenChange(false);
              onDone?.();
            }}
          />
        </Suspense>
        <p className="text-center text-xs leading-5 text-muted-foreground">{consent}</p>
      </DialogContent>
    </Dialog>
  );
}
