import { useQueries } from "@tanstack/react-query";

import type { BandFigure } from "@/components/kit/RoleBand";
import { getTodayStrip } from "@/lib/admin-tools.functions";
import { useDataFn, useDataKey } from "@/lib/data-port";
import type { CountryAccess } from "@/lib/golden-record";
import { jumpTo } from "@/lib/jump-to";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

import { NO_FILTERS, stripCounts, type Filters } from "./queue";
import { useToday } from "./useToday";

const COPY = defineCopy("components/admin/today/CountryTodayStrip", {
  ar: {
    awaiting: "تنتظر حسمك",
    overdue: "متأخرة",
    open: "بنود مفتوحة",
    last: "آخر رفع",
    none: "لا شيء بعد",
  },
  en: {
    awaiting: "Awaiting your decision",
    overdue: "Overdue",
    open: "Open items",
    last: "Latest upload",
    none: "Nothing yet",
  },
});

const NOBODY: CountryAccess = { admin: false, countries: [] };

/**
 * أرقام رأس لوحة فريق الدولة. «تنتظر حسمك» و«متأخرة» عددان دقيقان من الخادم
 * (`admin_today_strip`، دولةً دولة): ما يملك المتّصل حسمه وحده، فمدخل البيانات والمطّلع يريان
 * صفراً، لا عدد الطابور. و«بنود مفتوحة» عدد «اليوم» نفسه. أعدادٌ من البنود التي حصرها
 * `country_can` (لا أسماء ولا رموز)، فلا تكشف دولةٌ شيئاً عن غيرها. والضغط على رقمٍ يصفّي
 * «اليوم» به وينقل إليها.
 */
export function useCountryFigures({
  access,
  onFilter,
}: {
  /** null: الصلاحية لم تُعرف بعد، أو لم تدخل الجلسة وضع التجربة: لا يُطلب شيء. */
  access: CountryAccess | null;
  onFilter: (patch: Partial<Filters>) => void;
}): BandFigure[] {
  const t = useCopy(COPY);
  const locale = useLocale();
  const on = access !== null;
  const who = access ?? NOBODY;
  const today = useToday(who, on);
  // كلّ طابورٍ يصل مرتّباً من الأحدث، فأحدث ما في صفحاته الأولى هو أحدث رفعٍ فعلاً.
  const { latest, overdue } = stripCounts(today.items, who);
  const fetchStrip = useDataFn("admin.todayStrip", getTodayStrip);
  const dk = useDataKey([]);
  const strips = useQueries({
    queries: who.countries.map((c) => ({
      queryKey: [...dk, "today-strip", c.code],
      queryFn: () => fetchStrip({ data: { country: c.code } }),
      enabled: on,
    })),
  });
  const unread = !on || today.pending || today.failed;
  // المدير بلا فريق دولة: لا عدّاد دولةٍ يُجمع، فيُعدّ ما وصل من «اليوم» لا صفرٌ كاذب.
  const byItems = who.admin && who.countries.length === 0;
  const known = on && (byItems ? !unread : strips.every((q) => q.data?.ok));
  const sum = (k: "settle" | "overdue") => {
    if (!known) return null;
    if (byItems)
      return String(k === "overdue" ? overdue : today.items.filter((i) => i.can_settle).length);
    return String(strips.reduce((a, q) => a + Number(q.data?.ok ? q.data.data[k] : 0), 0));
  };
  const loading = !on || (byItems ? today.pending : strips.some((q) => q.isPending));
  const go = (patch: Partial<Filters>) => () => {
    onFilter({ ...NO_FILTERS, ...patch });
    jumpTo("today-title");
  };
  return [
    {
      label: t.awaiting,
      value: sum("settle"),
      waiting: loading,
      dot: "bg-gold",
      onClick: go({ settle: true }),
    },
    {
      label: t.overdue,
      value: sum("overdue"),
      waiting: loading,
      // الأحمر الوحيد في الرأس: المتأخّر وحده
      dot: "bg-destructive",
      onClick: go({ age: "overdue" }),
    },
    {
      label: t.open,
      value: unread ? null : String(today.total),
      waiting: !today.failed,
      onClick: go({}),
    },
    {
      label: t.last,
      value: unread
        ? null
        : latest
          ? new Date(latest).toLocaleDateString(locale, {
              numberingSystem: "latn",
              day: "numeric",
              month: "short",
            })
          : t.none,
      waiting: !today.failed,
    },
  ];
}
