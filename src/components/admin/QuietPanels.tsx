import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/QuietPanels", {
  ar: { nothing: "لا شيء الآن في:", sep: "، ", end: "." },
  en: { nothing: "Nothing right now in:", sep: ", ", end: "." },
});

type Report = (name: string, empty: boolean) => void;
const Quiet = createContext<Report | null>(null);

/**
 * لوحةٌ قُرئت فوُجدت خاوية: تُسمّى في السطر الجامع ولا تُرسم (`true`). ما يُحمَّل أو تعذّرت قراءته
 * ليس فراغاً فلا يُمرَّر `empty` له. وخارج `QuietPanels` تبقى اللوحة كما هي.
 */
export function useQuietWhenEmpty(name: string, empty: boolean): boolean {
  const report = useContext(Quiet);
  useEffect(() => {
    if (!report || !empty) return;
    report(name, true);
    return () => report(name, false);
  }, [report, name, empty]);
  return report !== null && empty;
}

/** لوحاتٌ متتابعة تحت عملٍ مفتوح: الخاوي منها سطرٌ واحد في أوّلها، فلا يزاحم ما ينتظر. */
export function QuietPanels({ children }: { children: ReactNode }) {
  const c = useCopy(COPY);
  const [names, setNames] = useState<string[]>([]);
  const report = useCallback<Report>(
    (name, empty) =>
      setNames((v) =>
        empty ? [...v.filter((x) => x !== name), name] : v.filter((x) => x !== name),
      ),
    [],
  );
  return (
    <Quiet value={report}>
      {names.length > 0 && (
        <p className="text-small leading-7 text-muted-foreground" data-quiet-panels>
          {c.nothing} {names.join(c.sep)}
          {c.end}
        </p>
      )}
      {children}
    </Quiet>
  );
}
