import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CountryAccess } from "@/lib/golden-record";
import { callRpc } from "@/lib/rpc-call";

/**
 * دول المستخدم في فرق الدول (`my_country_access`). في ملفٍّ وحده بلا zod، فلا تحمل
 * «بواباتي» مكتبة التحقّق كلّها لأجل قراءةٍ بلا مدخلات.
 */
export const getMyCountryAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => callRpc<CountryAccess>(context.supabase, "my_country_access"));
