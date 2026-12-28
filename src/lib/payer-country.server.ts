import { bearerToken, callerClient } from "@/lib/caller-client.server";
import { normalizeCountry } from "@/lib/payment-routes";

type AccountRead = (token: string) => Promise<unknown>;

export { bearerToken };

/** القراءة الحقيقية: `my_payer_country` بجلسة صاحب الطلب، فلا يُقرأ إلا صفّه. */
const readWithSupabase: AccountRead = async (token) => {
  const client = callerClient(new Headers({ authorization: `Bearer ${token}` }));
  if (!client) return null;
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
