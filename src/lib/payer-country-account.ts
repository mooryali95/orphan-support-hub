/**
 * حفظ «أدفع من» على الحساب: حين يختار الكافل دولته صراحةً وهو مسجّل الدخول تُكتب في
 * `profiles.payer_country` (لصفّه وحده عبر `set_my_payer_country`)، فتعيدها خطوة الحساب
 * في `getPayerCountry` على أيّ جهاز. الزائر بلا جلسة لا يُرسل شيئاً، والفشل صامت لا يمنع
 * الدفع، لأنّ الاختيار محفوظٌ أيضاً في المتصفّح.
 */
export type RememberDeps = {
  signedIn: () => Promise<boolean>;
  save: (code: string | null) => Promise<unknown>;
};

const defaultDeps: RememberDeps = {
  signedIn: async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session?.access_token);
  },
  save: async (code) => {
    const { saveMyPayerCountry } = await import("@/lib/payment-routing.functions");
    return saveMyPayerCountry({ data: { code } });
  },
};

export async function rememberPayerCountryOnAccount(
  code: string | null,
  deps: RememberDeps = defaultDeps,
): Promise<boolean> {
  try {
    if (!(await deps.signedIn())) return false;
    await deps.save(code);
    return true;
  } catch {
    return false;
  }
}
