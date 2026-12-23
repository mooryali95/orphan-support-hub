type AuthReader = {
  auth: {
    admin: {
      getUserById: (id: string) => PromiseLike<{
        data: { user: { email?: string | null; email_confirmed_at?: string | null } | null };
      }>;
    };
  };
};

/**
 * البريد المؤكَّد للحساب، ليُملأ به نموذج الدفع لدى المزوّد: يبقى العميل هناك صاحبَ الحساب،
 * فتُفتح له صفحة بطاقته. وما لم يُؤكَّد أو تعذّرت قراءته لا يُرسل، ولا يوقف الدفع.
 */
export async function confirmedEmailOf(
  admin: AuthReader,
  userId: string,
): Promise<string | undefined> {
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    return (data.user?.email_confirmed_at && data.user.email) || undefined;
  } catch {
    return undefined;
  }
}
