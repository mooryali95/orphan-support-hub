import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { RefusalMore } from "@/components/admin/transfers/codes";
import type { TransferFailure, TransferResult } from "@/lib/transfers.functions";

/** ما تشترك فيه شاشات التحويل بلا رسم: الإرسال مرّةً واحدة، والطباعة، وشكل القائمة المنسدلة. */

export const SELECT =
  "mt-1 block min-h-11 w-full rounded-md border border-input bg-background px-3 text-body text-foreground";

export type Refused = { code: string; more: RefusalMore };
export const refusedBy = (r: TransferFailure): Refused => ({
  code: r.missing ? "failed" : r.error,
  more: r.more,
});

/**
 * خطوةٌ تُرسل إلى الخادم: مشغولٌ أو مرفوضٌ أو تمّ. الرفض يبقى حتى المحاولة التالية، وما كُتب
 * في الحقول لا يُمسّ.
 */
export function useSend() {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  const locked = useRef(false);
  const send = useCallback(async <T,>(call: () => Promise<TransferResult<T>>) => {
    if (locked.current) return null; // ضغطتان متتاليتان خطوةٌ واحدة
    locked.current = true;
    setBusy(true);
    setRefused(null);
    try {
      const res = await call();
      if (res.ok) return res.data;
      setRefused(refusedBy(res));
    } catch {
      setRefused({ code: "failed", more: {} });
    } finally {
      locked.current = false;
      setBusy(false);
    }
    return null;
  }, []);
  return { busy, refused, send, setRefused };
}

/**
 * يطبع ورقةً لا تظهر على الشاشة (`.print-doc` في styles/print.css): تُرسم، ثم يُفتح مربّع الطباعة،
 * ثم تُزال، ويعود التركيز إلى الزرّ.
 */
export function usePrintDoc(): { print: (doc: ReactNode) => void; doc: ReactNode } {
  const [doc, setDoc] = useState<ReactNode>(null);
  const from = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!doc) return;
    const done = () => {
      setDoc(null);
      from.current?.focus();
    };
    window.addEventListener("afterprint", done, { once: true });
    const id = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", done);
    };
  }, [doc]);
  return {
    print: (node) => {
      from.current = document.activeElement as HTMLElement | null;
      setDoc(node);
    },
    doc: doc
      ? createPortal(<div className="print-doc hidden print:block">{doc}</div>, document.body)
      : null,
  };
}
