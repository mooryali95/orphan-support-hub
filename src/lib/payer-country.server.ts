import { createClient } from "@supabase/supabase-js";

import { normalizeCountry } from "@/lib/payment-routes";

type AccountRead = (token: string) => Promise<unknown>;

/** رمز Bearer بشكل JWT من ترويسة الطلب، وإلا null (زائرٌ بلا دخول). */
export function bearerToken(headers: Pick<Headers, "get">): string | null {
  const h = headers.get("authorization");
  if (!h?.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  return token.split(".").length === 3 ? token : null;
}

/** القراءة الحقيقية: `my_payer_country` بجلسة صاحب الطلب، فلا يُقرأ إلا صفّه. */
const readWithSupabase: AccountRead = async (token) => {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await (
    client as unknown as { rpc: (n: string) => PromiseLike<{ data: unknown; error: unknown }> }
  ).rpc("my_payer_country");
  return error ? null : data;
};

/**
 * خطوة «الحساب» في دولة الدافع: ما حفظه الكافل صراحةً وهو مسجّل الدخول
 * (`profiles.payer_country`). أيّ خطأٍ أو غياب جلسةٍ يعيد null فتمضي السلسلة إلى الحافة،
 * ولا يمنع ذلك العرض أبداً.
 */
export async function accountPayerCountry(
  headers: Pick<Headers, "get">,
  read: AccountRead = readWithSupabase,
): Promise<string | null> {
  const token = bearerToken(headers);
  if (!token) return null;
  try {
    const v = await read(token);
    return typeof v === "string" ? normalizeCountry(v) : null;
  } catch {
    return null;
  }
}
