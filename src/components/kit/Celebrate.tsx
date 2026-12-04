import { type ReactNode, useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/**
 * لحظة الإتمام — نادرةٌ فتستحقّ الحركة: قلبٌ يُرسم ويستقرّ بلا ارتداد،
 * وأوراقٌ من الشعار تتفتّح حولها ثم تسكن. مرّةً واحدة، أقلّ من ثانيتين،
 * وبلا حركةٍ لمن طلب تقليلها. والمعنى في النصّ لا في الحركة.
 */
const LEAVES = 12;

export function CelebrateMark({ className, grand }: { className?: string; grand?: boolean }) {
  return (
    <div className={cn("relative z-0 mx-auto size-28", className)} aria-hidden="true">
      {/* the grand moment (a sponsorship begins): a second, wider wave of champagne leaves */}
      {grand &&
        Array.from({ length: LEAVES * 2 }, (_, i) => (
          <span
            key={`w${i}`}
            className="celebrate-leaf absolute start-1/2 top-1/2 z-10"
            style={{
              ["--a" as string]: `${(360 / (LEAVES * 2)) * i + 7}deg`,
              ["--d" as string]: `${420 + i * 22}ms`,
              ["--r0" as string]: "-60px",
              ["--r1" as string]: "-150px",
              animationDuration: "1500ms",
            }}
          >
            <svg
              viewBox="0 0 10 16"
              className={cn("size-2.5", i % 2 ? "fill-bridge" : "fill-bridge/60")}
            >
              <path d="M5 0C9 4 9 11 5 16 1 11 1 4 5 0Z" />
            </svg>
          </span>
        ))}
      {Array.from({ length: LEAVES }, (_, i) => (
        <span
          key={i}
          className="celebrate-leaf absolute start-1/2 top-1/2 z-10"
          style={{
            ["--a" as string]: `${(360 / LEAVES) * i}deg`,
            ["--d" as string]: `${i * 18}ms`,
          }}
        >
          <svg
            viewBox="0 0 10 16"
            className={cn("size-3", i % 3 === 0 ? "fill-bridge" : "fill-primary/70")}
          >
            <path d="M5 0C9 4 9 11 5 16 1 11 1 4 5 0Z" />
          </svg>
        </span>
      ))}
      {/* a heart drawn once: a decoration, never an open ring with a tick, so it can never read
          as the verification seal, on a sample or a real record alike */}
      <svg
        viewBox="0 0 48 48"
        data-moment-mark="heart"
        className="mo-settle absolute inset-4 text-primary"
      >
        <path
          d="M24 39C14 31.5 8 25.5 8 18.5 8 13.5 11.8 10 16.4 10c3.3 0 5.9 1.8 7.6 4.6C25.7 11.8 28.3 10 31.6 10 36.2 10 40 13.5 40 18.5 40 25.5 34 31.5 24 39Z"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="celebrate-draw"
          pathLength={1}
        />
      </svg>
    </div>
  );
}

/** نافذة احتفالٍ فوق الصفحة: تُركّز على زرّها، وتُغلق بـ Escape. */
export function CelebrateOverlay({
  title,
  text,
  action,
  onClose,
  grand,
}: {
  title: string;
  text?: ReactNode;
  action: string;
  onClose: () => void;
  /** the rare, larger moment: a wider burst and a warmer card */
  grand?: boolean;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // التركيز للوحة المفاتيح وقارئ الشاشة، بلا إطارٍ ظاهر لمن جاء بالفأرة.
    btn.current?.focus({ focusVisible: false } as FocusOptions);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // نافذةٌ بزرٍّ واحد: Tab يبقى عليه ولا ينزل إلى الصفحة المحجوبة خلفها.
      if (e.key === "Tab") {
        e.preventDefault();
        btn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="celebrate-title"
      className="fixed inset-0 z-[60] grid place-items-center bg-foreground/25 p-4 backdrop-blur-[3px] mo-overlay"
    >
      <div className="mo-dialog w-full max-w-sm rounded-3xl bg-card p-8 text-center shadow-[0_24px_64px_-16px_rgb(0_0_0/0.35)]">
        <CelebrateMark {...(grand ? { grand } : {})} />
        <h2
          id="celebrate-title"
          className="celebrate-text mt-6 font-serif text-3xl font-bold text-primary"
        >
          {title}
        </h2>
        {text && (
          <div className="celebrate-text mt-2 text-small leading-7 text-muted-foreground">
            {text}
          </div>
        )}
        <button
          ref={btn}
          type="button"
          onClick={onClose}
          className="celebrate-text mt-6 inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-6 font-semibold text-primary-foreground outline-none transition-[scale] duration-(--dur-1) ease-(--ease-out) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97]"
        >
          {action}
        </button>
      </div>
    </div>
  );
}
