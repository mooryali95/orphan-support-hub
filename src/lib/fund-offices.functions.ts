import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { callRpc } from "@/lib/rpc-call";

/** قراءةٌ عامّة بلا جلسة، منفصلةٌ عن دوالّ التخصيص كي لا تحمل ورقة الدعم وسيط المصادقة. */
/**
 * مكاتب الندوة النشطة الحقيقية في دولة (للمستوى «مكتب»): المعرّف والاسم. القراءة التي تعذّرت
 * تُرمى ولا تُعاد فارغة، فلا تقول الورقة «لا مكتب هنا» وهي لم تعرف.
 */
export const getFundOffices = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ country: z.string().regex(/^[A-Z]{2}$/) }).parse(input))
  .handler(async ({ data }) => {
    const { publicClient } = await import("@/lib/protection.functions");
    const res = await callRpc<Array<{ id: string; name: string }>>(
      publicClient(),
      "public_fund_offices",
      { _country: data.country },
    );
    if (!res.ok) throw new Error("fund_offices_unavailable");
    return Array.isArray(res.data) ? res.data : [];
  });
