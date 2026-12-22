import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { PublicVerification } from "@/lib/golden-record";
import { untypedRpc } from "@/lib/rpc-call";

/**
 * شارة الكافل وشرط الثقة: درجةٌ من ثلاث، وهل يقبل الملف كفالةً جديدة، وشهر آخر
 * تحقّق، لملفٍّ منشور وحده. لا حقول ولا أسباب تنبيه. ملفٌّ خفيف لصفحة الطفل؛ وما لم
 * تُطبَّق هجرته يعيد null فلا تظهر الشارة ولا يُقفل الزرّ.
 */
export const getPublicVerification = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ orphanId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<PublicVerification | null> => {
    // بابٌ للزوّار: حدّ الطلبات نفسه الذي يحرس الواجهة البرمجية، فلا يُمسح كل معرّف.
    const { getRequest } = await import("@tanstack/react-start/server");
    const { guardApiRate } = await import("@/lib/integrations/client");
    const req = getRequest();
    if (req && (await guardApiRate(req))) return null;
    const { publicClient } = await import("@/lib/protection.functions");
    const rpc = untypedRpc(publicClient());
    const { data: res, error } = await rpc.rpc("public_verification", { _orphan: data.orphanId });
    if (error || !res) return null;
    return res as PublicVerification;
  });

/**
 * هل يُحصَّل لهذا الطفل الآن (`transfer_support_open`): ملفّه يقبل، ولبلده وجهته إعداد تحويلٍ فعّال.
 * null = لم يُعرف، فلا يُقفل شيءٌ في الصفحة ويبقى الخادم هو الذي يرفض عند بدء الدفع.
 */
export const getChildSupportOpen = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ orphanId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<boolean | null> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { guardApiRate } = await import("@/lib/integrations/client");
    const req = getRequest();
    if (req && (await guardApiRate(req))) return null;
    const { publicClient } = await import("@/lib/protection.functions");
    const { data: open, error } = await untypedRpc(publicClient()).rpc("transfer_support_open", {
      _orphan: data.orphanId,
    });
    return error || typeof open !== "boolean" ? null : open;
  });
