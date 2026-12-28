import { createClient } from "@supabase/supabase-js";

/** رمز Bearer بشكل JWT من ترويسة الطلب، وإلا null (زائرٌ بلا دخول). */
export function bearerToken(headers: Pick<Headers, "get">): string | null {
  const h = headers.get("authorization");
  if (!h?.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  return token.split(".").length === 3 ? token : null;
}

/** عميلٌ بجلسة صاحب الطلب لبابٍ يفتحه الزائر وصاحب الحساب معاً؛ null لمن لم يدخل. */
export function callerClient(headers: Pick<Headers, "get">) {
  const token = bearerToken(headers);
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !key) return null;
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}
