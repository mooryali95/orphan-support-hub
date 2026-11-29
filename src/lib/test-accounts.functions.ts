import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  requireTestAccountAdmin,
  requireDeletableTestAccount,
  testAccountInput,
} from "./test-accounts";

export const listTestAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ page: z.number().int().min(0).max(10000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc("is_admin");
    requireTestAccountAdmin(access.data, access.error);
    const result = await context.supabase
      .from("admin_test_accounts")
      .select("user_id, email, full_name, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("user_id")
      .range(data.page * 20, data.page * 20 + 20);
    if (result.error) throw new Error("تعذّر تحميل حسابات الاختبار. أعد المحاولة.");
    return { accounts: (result.data ?? []).slice(0, 20), hasMore: (result.data ?? []).length > 20 };
  });

export const createTestAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => testAccountInput.parse(input))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc("is_admin");
    requireTestAccountAdmin(access.data, access.error);
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("intake", context.userId)).allowed)
      throw new Error("محاولات كثيرة. أعد المحاولة لاحقًا.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      email_confirm: false,
      user_metadata: { full_name: `اختبار — ${data.fullName}`, role: "sponsor" },
      app_metadata: { admin_test_account: true },
    });
    if (result.error || !result.data.user)
      throw new Error("تعذّر إنشاء الحساب. تأكد أن البريد غير مستخدم ثم أعد المحاولة.");
    const userId = result.data.user.id;
    const saved = await supabaseAdmin.from("admin_test_accounts").insert({
      user_id: userId,
      email: data.email,
      full_name: data.fullName,
      created_by: context.userId,
    });
    if (saved.error) {
      await supabaseAdmin.auth.admin.deleteUser(userId, true);
      throw new Error("تعذّر تسجيل حساب الاختبار؛ لم يُفعّل الحساب. أعد المحاولة.");
    }
    return { ok: true };
  });

export const deleteTestAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ userId: z.string().uuid(), confirmation: z.string().trim().email().max(254) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc("is_admin");
    requireTestAccountAdmin(access.data, access.error);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const registered = await supabaseAdmin
      .from("admin_test_accounts")
      .select("user_id, email")
      .eq("user_id", data.userId)
      .is("deleted_at", null)
      .maybeSingle();
    if (registered.error || !registered.data) throw new Error("الحساب غير موجود في سجل الاختبار.");
    const [target, roles] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(data.userId),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", data.userId),
    ]);
    if (target.error || roles.error || !target.data.user)
      throw new Error("تعذّر التحقق من الحساب قبل الحذف.");
    requireDeletableTestAccount({
      actorId: context.userId,
      targetId: data.userId,
      registered: true,
      marked: target.data.user.app_metadata["admin_test_account"] === true,
      roles: (roles.data ?? []).map((r) => r.role),
      email: registered.data.email,
      confirmation: data.confirmation,
    });
    // Auth soft deletion permanently revokes access without cascading into financial/child records.
    const removed = await supabaseAdmin.auth.admin.deleteUser(data.userId, true);
    if (removed.error) throw new Error("تعذّر حذف حساب الاختبار. أعد المحاولة.");
    const updated = await supabaseAdmin
      .from("admin_test_accounts")
      .update({ deleted_at: new Date().toISOString(), deleted_by: context.userId })
      .eq("user_id", data.userId);
    if (updated.error) throw new Error("حُذف الحساب لكن تعذّر تحديث سجل الاختبار. حدّث الصفحة.");
    return { ok: true };
  });
