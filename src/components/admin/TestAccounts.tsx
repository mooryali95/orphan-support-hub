import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  createTestAccount,
  deleteTestAccount,
  listTestAccounts,
} from "@/lib/test-accounts.functions";
import type { TestAccountRow } from "@/lib/test-accounts";

export function TestAccounts() {
  const list = useServerFn(listTestAccounts);
  const create = useServerFn(createTestAccount);
  const remove = useServerFn(deleteTestAccount);
  const cache = useQueryClient();
  const [page, setPage] = useState(0);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<TestAccountRow | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const accounts = useQuery({
    queryKey: ["admin-test-accounts", page],
    queryFn: () => list({ data: { page } }),
  });
  const refresh = () => cache.invalidateQueries({ queryKey: ["admin-test-accounts"] });
  const failure = (error: unknown) =>
    toast.error(error instanceof Error ? error.message : "تعذّر تنفيذ العملية.");

  return (
    <section className="mt-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Badge variant="secondary">للمديرين فقط</Badge>
        <Button
          variant="outline"
          size="icon"
          aria-label="تحديث حسابات الاختبار"
          title="تحديث"
          onClick={() => void refresh()}
          disabled={accounts.isFetching}
        >
          <RefreshCw className={accounts.isFetching ? "size-4 animate-spin" : "size-4"} />
        </Button>
      </div>
      <form
        className="border-border grid gap-4 border-b pb-8 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await create({ data: { email, fullName: name } });
            setEmail("");
            setName("");
            setPage(0);
            await refresh();
            toast.success("أُنشئ حساب الاختبار؛ يُؤكَّد البريد عند أول دخول برمز البريد.");
          } catch (error) {
            failure(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="test-name">اسم حساب الاختبار</Label>
          <Input
            id="test-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={100}
            disabled={busy}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="test-email">البريد الإلكتروني</Label>
          <Input
            id="test-email"
            type="email"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={254}
            autoComplete="off"
            disabled={busy}
          />
        </div>
        <p className="text-muted-foreground text-sm sm:col-span-2">
          حساب داعم للاختبار، دون صلاحيات إدارية. يُؤكَّد البريد برمز الدخول؛ لا يُرسل بريد عند
          الإنشاء.
        </p>
        <Button type="submit" disabled={busy} className="w-fit">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} إنشاء
          حساب اختبار
        </Button>
      </form>
      {accounts.isPending ? (
        <div role="status" className="text-muted-foreground flex items-center gap-2 py-8">
          <Loader2 className="size-4 animate-spin" /> جارٍ تحميل الحسابات
        </div>
      ) : accounts.isError ? (
        <div role="alert" className="space-y-3">
          <p className="text-destructive">تعذّر تحميل حسابات الاختبار.</p>
          <Button variant="outline" onClick={() => void accounts.refetch()}>
            إعادة المحاولة
          </Button>
        </div>
      ) : (
        <>
          {accounts.data.accounts.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center">لا توجد حسابات اختبار.</p>
          ) : (
            <ul className="divide-border divide-y">
              {accounts.data.accounts.map((account) => (
                <li key={account.user_id} className="flex items-center justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{account.full_name}</p>
                    <p className="text-muted-foreground mt-1 text-sm break-all" dir="ltr">
                      {account.email}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`حذف ${account.email}`}
                    title="حذف حساب الاختبار"
                    disabled={busy}
                    onClick={() => {
                      setTarget(account);
                      setConfirmation("");
                    }}
                  >
                    <Trash2 className="text-destructive size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {(page > 0 || accounts.data.hasMore) && (
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="icon"
                aria-label="الصفحة السابقة"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
              <span className="text-muted-foreground text-sm">{page + 1}</span>
              <Button
                variant="outline"
                size="icon"
                aria-label="الصفحة التالية"
                disabled={!accounts.data.hasMore}
                onClick={() => setPage(page + 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
            </div>
          )}
        </>
      )}
      <Dialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setTarget(null);
        }}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>حذف حساب الاختبار</DialogTitle>
            <DialogDescription>
              يُلغى دخول الحساب نهائيًا، مع الاحتفاظ بالسجلات المرتبطة به. لا يمكن التراجع.
            </DialogDescription>
          </DialogHeader>
          <p dir="ltr" className="text-sm break-all">
            {target?.email}
          </p>
          <Label htmlFor="test-delete-confirmation">اكتب البريد نفسه لتأكيد الحذف</Label>
          <Input
            id="test-delete-confirmation"
            type="email"
            dir="ltr"
            autoComplete="off"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            disabled={busy}
          />
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>
              إلغاء
            </Button>
            <Button
              variant="destructive"
              disabled={busy || confirmation.trim().toLowerCase() !== target?.email.toLowerCase()}
              onClick={async () => {
                if (!target) return;
                setBusy(true);
                try {
                  await remove({ data: { userId: target.user_id, confirmation } });
                  setTarget(null);
                  setConfirmation("");
                  await refresh();
                  toast.success("حُذف حساب الاختبار.");
                } catch (error) {
                  failure(error);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}{" "}
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
