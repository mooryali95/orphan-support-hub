import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DSR_REASON_MIN,
  exportFileName,
  reasonOk,
  type AnalyticsError,
} from "@/lib/contact-center/analytics";
import { eraseContact, exportContactData, listDsr } from "@/lib/contact-center/analytics.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/DataRights", {
  ar: {
    title: "حقوق صاحب البيانات",
    lead: "للمدير وحده، بسبب مكتوب يُسجَّل في التدقيق. التصدير ملف JSON بما يخص الجهة: الموافقات والرسائل والتذاكر والدفعات، بلا اسم طفل ولا صورته ولا معرّفه ولا ملاحظة داخلية، والبريد مقنّع. سلّمه إلى العنوان المؤكَّد لصاحبه.",
    reason: (n: number) => `السبب (${n} أحرف على الأقل)، مثل مرجع الطلب`,
    export: "صدّر البيانات",
    exported: "نُزّل ملف التصدير وسُجّل الطلب.",
    erase: "امحُ الهوية",
    eraseLead:
      "المحو لا يُتراجع عنه. تبقى السجلات المالية بمبالغها وتواريخها وأرقام إيصالاتها، ويزول البريد وعنوان المهتم ونصوص الرسائل والملاحظات، ويُضاف إيقاف دائم فلا تصل الجهة أي رسالة بعدها، ولا إيصال جديد. وبلاغات حماية الطفل خارج هذا المحو دائماً، يقرر فيها مسؤول الحماية وحده.",
    confirm: "أفهم أن المحو نهائي",
    erased: (n: number) => `مُحيت الهوية. ${n} عنوان أُوقف نهائياً.`,
    history: "الطلبات السابقة",
    kinds: { export: "تصدير", erasure: "محو" } as Record<string, string>,
    errors: {
      forbidden: "التصدير والمحو للمدير وحده.",
      reason_required: "اكتب سبباً واضحاً.",
      not_found: "غير موجود.",
      confirm_required: "أكّد أن المحو نهائي.",
      already_erased: "مُحيت هذه الجهة من قبل.",
      staff_account: "حساب إدارة أو فريق دولة لا يُمحى من هنا.",
      bad_country: "تعذّر الطلب.",
      failed: "تعذّر الطلب.",
    } as Record<AnalyticsError, string>,
  },
  en: {
    title: "Data subject rights",
    lead: "Admins only, with a written reason recorded in the audit log. The export is a JSON file with what belongs to the contact: consents, messages, tickets and payments, with no child name, photo or id and no internal note, and the email masked. Deliver it to the owner's confirmed address.",
    reason: (n: number) => `Reason (at least ${n} characters), such as the request reference`,
    export: "Export data",
    exported: "The export downloaded and the request was recorded.",
    erase: "Erase identity",
    eraseLead:
      "Erasure cannot be undone. Financial records keep their amounts, dates and receipt numbers; the email, lead address, message texts and notes are removed, and a permanent stop is added so the contact never receives another message, including new receipts. Child protection reports are always outside this erasure; only a safeguarding officer decides about them.",
    confirm: "I understand erasure is final",
    erased: (n: number) => `Identity erased. ${n} address(es) permanently stopped.`,
    history: "Earlier requests",
    kinds: { export: "Export", erasure: "Erasure" } as Record<string, string>,
    errors: {
      forbidden: "Export and erasure are for admins only.",
      reason_required: "Write a clear reason.",
      not_found: "Not found.",
      confirm_required: "Confirm that erasure is final.",
      already_erased: "This contact was already erased.",
      staff_account: "An admin or country team account cannot be erased here.",
      bad_country: "The request failed.",
      failed: "The request failed.",
    } as Record<AnalyticsError, string>,
  },
});

/** تصدير بيانات الجهة ومحو هويتها، داخل بطاقة الجهة في «التواصل». القاعدة تفحص المدير. */
export function DataRights({ id }: { id: string }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const list = useServerFn(listDsr);
  const doExport = useServerFn(exportContactData);
  const doErase = useServerFn(eraseContact);
  const key = ["cc-dsr", id];
  const history = useQuery({ queryKey: key, queryFn: () => list({ data: { id } }) });
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  // غير المدير لا يرى اللوحة أصلاً: القاعدة ترفض القائمة بـ forbidden.
  if (history.data && !history.data.ok && history.data.error === "forbidden") return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: key });
    }
  };

  const onExport = () =>
    run(async () => {
      const r = await doExport({ data: { id, reason } });
      if (!r.ok) return void toast.error(t.errors[r.error]);
      const blob = new Blob([r.data.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFileName(r.data.exportId);
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t.exported);
    });

  const onErase = () =>
    run(async () => {
      const r = await doErase({ data: { id, reason, confirm: true } });
      if (!r.ok) return void toast.error(t.errors[r.error]);
      toast.success(t.erased(r.data.suppressed));
      setConfirm(false);
      void qc.invalidateQueries({ queryKey: ["cc-timeline", id] });
    });

  const rows = history.data?.ok ? history.data.data : [];
  const ok = reasonOk(reason);

  return (
    <section
      className="mt-6 rounded-2xl border border-border p-4"
      aria-labelledby={`dsr-${id}`}
      data-data-rights
    >
      <h3 id={`dsr-${id}`} className="font-bold">
        {t.title}
      </h3>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <label className="mt-3 block text-sm">
        <span>{t.reason(DSR_REASON_MIN)}</span>
        <Textarea
          className="mt-1"
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!ok || busy} onClick={onExport}>
          {t.export}
        </Button>
      </div>
      <p className="mt-4 max-w-prose text-sm leading-6">{t.eraseLead}</p>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        {t.confirm}
      </label>
      <Button
        type="button"
        variant="destructive"
        className="mt-2"
        disabled={!ok || !confirm || busy}
        onClick={onErase}
      >
        {t.erase}
      </Button>
      {rows.length > 0 && (
        <>
          <h4 className="mt-4 text-sm font-bold">{t.history}</h4>
          <ul className="mt-2 space-y-1 text-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-2">
                <time className="tabular-nums text-muted-foreground" dateTime={r.at}>
                  {new Date(r.at).toLocaleString(locale === "ar" ? "ar" : "en")}
                </time>
                <span className="font-bold">{t.kinds[r.type] ?? r.type}</span>
                <span className="break-words">{r.reason}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
