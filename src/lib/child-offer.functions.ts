import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { untypedRpc } from "@/lib/rpc-call";

/**
 * ما يُعرض على الداعم قبل أن يختار مبلغاً (`child_offer`): ما بقي من حاجة الطفل الآن بعد من يكفله ومن
 * يدفع له في هذه اللحظة، وهل يسع ضيفاً، وهل لصاحب الحساب طلبٌ أو كفالةٌ له أو عطاءٌ سابق. هو ما يحكم
 * به الخادم حين يُفتح الدفع. ولا يقول من على الطفل ولا لماذا.
 */
export type ChildOffer = {
  need: number;
  currency: string;
  room: number;
  /** `reserved`: من يدفع له الآن أخذ ما بقي؛ `full`: اكتملت كفالته. */
  state: "open" | "part" | "reserved" | "full";
  /** يسع كفالة ضيف: هي للطفل كلّه. */
  guest: boolean;
  mine: { id: string; state: "request" | "sponsorship" } | null;
  gave_once: boolean;
};

const askInput = /* @__PURE__ */ z.object({
  orphanId: z.string().uuid(),
  /** جهاز الضيف: صفحةُ دفعٍ فتحها هو لا تُغلق الطفل عليه. */
  device: z
    .string()
    .regex(/^[A-Za-z0-9_-]{16,64}$/)
    .optional(),
});

/** null = لم يُعرف: تبقى الصفحة كما هي، والخادم هو الذي يرفض عند بدء الدفع. */
export const getChildOffer = createServerFn({ method: "POST" })
  .validator((input: unknown) => askInput.parse(input))
  .handler(async ({ data }): Promise<ChildOffer | null> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { guardApiRate } = await import("@/lib/integrations/client");
    const request = getRequest();
    if (request && (await guardApiRate(request))) return null;
    const { callerClient } = await import("@/lib/caller-client.server");
    // صاحب الحساب بجلسته هو؛ والضيف بجهازه مجزّأً، والقاعدة لا تقبله إلا من الخادم.
    const own = callerClient(request.headers);
    const { guestHolder } = await import("@/lib/rate-limit");
    const { data: offer, error } = own
      ? await untypedRpc(own).rpc("child_offer", { _orphan: data.orphanId })
      : await untypedRpc((await import("@/integrations/supabase/client.server")).supabaseAdmin).rpc(
          "child_offer",
          {
            _orphan: data.orphanId,
            _device: await guestHolder(request, data.device),
          },
        );
    return error || !offer ? null : (offer as ChildOffer);
  });
