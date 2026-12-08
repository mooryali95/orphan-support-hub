import { z } from "zod";

export const testAccountInput = /* @__PURE__ */ z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(100),
});

export function requireTestAccountAdmin(allowed: unknown, error: unknown) {
  if (error || allowed !== true) throw new Error("هذه الأداة مخصصة للمديرين فقط.");
}

export function requireDeletableTestAccount(input: {
  actorId: string;
  targetId: string;
  registered: boolean;
  marked: boolean;
  roles: readonly string[];
  email: string;
  confirmation: string;
}) {
  if (!input.registered || !input.marked)
    throw new Error("لا يمكن حذف حساب حقيقي أو حساب لم تنشئه أداة الاختبار.");
  if (input.actorId === input.targetId || input.roles.some((role) => role !== "sponsor"))
    throw new Error("لا يمكن حذف حسابك أو حساب يحمل صلاحيات إدارية أو ميدانية.");
  if (input.email.toLowerCase() !== input.confirmation.trim().toLowerCase())
    throw new Error("اكتب بريد حساب الاختبار نفسه لتأكيد الحذف.");
}

export type TestAccountRow = {
  user_id: string;
  email: string;
  full_name: string;
  created_at: string;
};
