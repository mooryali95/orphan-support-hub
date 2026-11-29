import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * رابطٌ قصير لسجلّ التبرّعات: يحوّل إلى سجلّ السنة الجارية (خلف الدخول)، فلا ينكسر رابطٌ مشارَك.
 */
export const Route = createFileRoute("/statement")({
  beforeLoad: () => {
    throw redirect({
      to: "/statements/$year",
      params: { year: String(new Date().getUTCFullYear()) },
      replace: true,
    });
  },
});
