import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { getMyGivingState } from "@/lib/billing.functions";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/sponsorship/giving-state", {
  ar: {
    title: (name: string, month: string) => `لم يكتمل دفع كفالة ${name} عن ${month}`,
    text: "رفض البنك الخصم. حدّث بطاقتك في صفحة الدفع الآمنة، وتعود كفالتك كما كانت.",
  },
  en: {
    title: (name: string, month: string) => `${month}'s payment for ${name} did not go through`,
    text: "Your bank declined the charge. Update your card on the secure payment page and your sponsorship carries on as before.",
  },
});

/** عنوان الشهر المتعثّر وشرحه، بلفظٍ واحد في كلّ موضع. */
export function usePastDueText() {
  const c = useCopy(COPY);
  const locale = useLocale();
  return (name: string, month: string) => ({
    title: c.title(isolate(name), monthLabel(month, locale)),
    text: c.text,
  });
}

/**
 * حال عطاء صاحب الجلسة: الشهر المتعثّر لكلّ كفالة ما دام المزوّد يقول إنه لم يُدفع، لا كلّ
 * شهرٍ فشل يوماً في السجلّ. تُقرأ من جديد كلّما عاد إلى الصفحة: من يحدّث بطاقته يعود بزرّ
 * الرجوع، والصفحة تعود من ذاكرة المتصفّح كما تركها (`pageshow`).
 */
function useGiving(enabled: boolean) {
  const load = useDataFn("gifts.state", getMyGivingState);
  const client = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: useDataKey(["giving-state"]),
    queryFn: () => load(),
    enabled,
    // مع visibilitychange دائماً، ولو كانت القراءة قبل دقيقة
    refetchOnWindowFocus: "always",
  });
  useEffect(() => {
    if (!enabled) return;
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) void refetch();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [enabled, refetch]);
  return { list: data?.sponsorships, isError, client };
}

/** الكفالة ← شهرها المتعثّر، لما زال متعثّراً وحده. */
export function usePastDue(enabled = true): Readonly<Record<string, string>> {
  const { list, client } = useGiving(enabled);
  const due: Record<string, string> = {};
  for (const s of list ?? []) if (s.past_due_month) due[s.id] = s.past_due_month;

  // دُفع ما كان متعثّراً: سجلّ الشهر في الذاكرة لم يعد صحيحاً.
  const count = Object.keys(due).length;
  const before = useRef(count);
  useEffect(() => {
    if (count < before.current)
      void client.invalidateQueries({ predicate: (q) => q.queryKey.includes("ledger") });
    before.current = count;
  }, [count, client]);
  return due;
}

/** ما أعاده صاحبه للتوّ في هذه الزيارة (`JustResumed`). */
export const JUST_RESUMED = ["just-resumed"];

/** تُنادى حين يقبل الخادم المتابعة: الصندوق وزرّه يزولان، وسطر الحال يبقى ما دامت الصفحة مفتوحة. */
export const markResumed = (client: QueryClient, id: string) =>
  client.setQueryData<string[]>(JUST_RESUMED, (ids = []) => [...new Set([...ids, id])]);

type Stopped = "stopped" | "released" | "late";

/**
 * الكفالات التي أوقفنا خصمها، أو زال ما أوقفه وصارت متابعتها بيد صاحبها، أو رُبطت بحسابه بعد أن
 * أُلغي اشتراكها (`late`). `null` قبل أن تُعرف، وما لا يُذكر هنا لم نوقفه نحن.
 */
export function useChargeStates(enabled = true): Readonly<Record<string, Stopped>> | null {
  const { list, isError } = useGiving(enabled);
  if (!list && !isError) return null;
  const out: Record<string, Stopped> = {};
  for (const s of list ?? [])
    if (s.continue_by) out[s.id] = "late";
    else if (s.charge && s.charge !== "on") out[s.id] = s.charge;
  return out;
}

/** اليوم الذي تنتهي فيه كفالةٌ `late` إن لم يتابعها صاحبها. */
export const useContinueBy = (id: string) =>
  useGiving(true).list?.find((s) => s.id === id)?.continue_by;

/** مضى يومُ حجزها ولا يحفظ الطفلَ له إلا صفحةُ دفعٍ مفتوحة، وتعديلُ المبلغ يُغلقها. */
export const useLastDay = (id: string, enabled: boolean) =>
  useGiving(enabled).list?.find((s) => s.id === id)?.last_day === true;
