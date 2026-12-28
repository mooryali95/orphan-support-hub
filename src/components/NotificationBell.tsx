import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Bell, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { listNotifications, markNotificationsRead } from "@/lib/impact.functions";
import { formatDate } from "@/lib/format";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/NotificationBell", {
  ar: {
    title: "الإشعارات",
    unread: pluralOf(
      {
        one: "الإشعارات، واحدٌ غير مقروء",
        two: "الإشعارات، اثنان غير مقروءين",
        few: "الإشعارات، {0} غير مقروءة",
        many: "الإشعارات، {0} غير مقروء",
        other: "الإشعارات، {0} غير مقروء",
      },
      0,
      "ar",
    ),
    readAll: "وسم الكل مقروءاً",
    none: "لا إشعارات بعد.",
  },
  en: {
    title: "Notifications",
    unread: pluralOf({
      one: "Notifications, {0} unread",
      other: "Notifications, {0} unread",
    }),
    readAll: "Mark all as read",
    none: "No notifications yet.",
  },
});

/**
 * مركز الإشعارات.
 *
 * وجوده في الترويسة مقصود: الكافل يدخل ليتصفّح لا ليبحث عن أخبار، فإن
 * لم يقع الخبر في طريقه لم يصل. والعدّاد هو ما يجعله يقع.
 *
 * على الهاتف تُقاس اللوحة بعرض الشاشة تحت الرأس لا بموضع الجرس، فلا يُقصّ أوّل السطر. وتُغلق
 * بـEscape، وبضغطةٍ خارجها، وحين يتجاوزها التركيز، ويعود التركيز إلى الجرس بعد Escape.
 */
export function NotificationBell() {
  const fetchAll = useServerFn(listNotifications);
  const markRead = useServerFn(markNotificationsRead);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const c = useCopy(COPY);
  const box = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      setOpen(false);
      bell.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const locale = useLocale();
  const { data } = useQuery({
    queryKey: ["notifications", locale],
    // نصّ الإشعار بلغة الواجهة: القاعدة تكتبه بالعربية. ونصوص غيرها لمن يقرأ بها وحده، فلا تُحمَّل مع كلّ صفحة.
    queryFn: async () => {
      const all = await fetchAll();
      if (locale === "ar" || all.notifications.length === 0) return all;
      const { localizeNotification } = await import("@/lib/notification-text");
      return {
        ...all,
        notifications: all.notifications.map((n) => localizeNotification(n, locale)),
      };
    },
    // دقيقة: أقصر من ذلك استطلاع بلا داعٍ، وأطول يجعل الخبر بائتاً.
    refetchInterval: 60_000,
  });

  const items = data?.notifications ?? [];
  const unread = data?.unread ?? 0;

  return (
    // الرأس هو ما تُقاس به اللوحة على الهاتف (`backdrop-blur` يجعله إطارها ولو لم يلتصق)
    <div ref={box} className="sm:relative">
      <button
        ref={bell}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="notification-panel"
        aria-label={unread > 0 ? c.unread(unread) : c.title}
        className="border-border hover:bg-secondary relative inline-flex size-11 items-center justify-center rounded-lg border"
      >
        <Bell className="size-4" aria-hidden="true" />
        {unread > 0 && (
          <span
            className="bg-shore-need absolute -top-1 -end-1 min-w-4 rounded-full px-1 text-caption font-bold text-white tabular-nums"
            aria-hidden="true"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notification-panel"
          className="border-border bg-card absolute inset-x-4 top-full z-50 rounded-xl border shadow-lg sm:inset-x-auto sm:end-0 sm:mt-2 sm:w-80"
        >
          <div className="border-border flex items-center justify-between border-b p-3">
            <h2 className="text-sm font-bold">{c.title}</h2>
            {unread > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await markRead({ data: {} });
                  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
                }}
              >
                <Check className="size-3" aria-hidden="true" /> {c.readAll}
              </Button>
            )}
          </div>

          <ul className="max-h-96 overflow-y-auto">
            {items.length === 0 && (
              <li className="text-muted-foreground p-6 text-center text-sm">{c.none}</li>
            )}
            {items.map((n) => {
              const inner = (
                <>
                  <p dir="auto" className={cn("text-sm", !n.read_at && "font-bold")}>
                    {n.title}
                  </p>
                  {n.body && (
                    <p dir="auto" className="text-muted-foreground mt-0.5 text-xs leading-5">
                      {n.body}
                    </p>
                  )}
                  <p className="text-muted-foreground mt-1 text-xs">
                    {formatDate(n.created_at, locale)}
                  </p>
                </>
              );
              return (
                <li
                  key={n.id}
                  className={cn(
                    "border-border border-b p-3 last:border-0",
                    !n.read_at && "bg-secondary/40",
                  )}
                >
                  {n.link ? (
                    <Link
                      to={n.link}
                      onClick={async () => {
                        setOpen(false);
                        await markRead({ data: { id: n.id } });
                        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
                      }}
                      className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
