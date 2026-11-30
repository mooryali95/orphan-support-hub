import { createFileRoute, redirect } from "@tanstack/react-router";

/** في التجربة: الرابط القصير يفتح سجلّ السنة الجارية بكفالات الجلسة النموذجية. */
export const Route = createFileRoute("/try/statement")({
  beforeLoad: () => {
    throw redirect({
      to: "/try/statements/$year",
      params: { year: String(new Date().getUTCFullYear()) },
      replace: true,
    });
  },
});
