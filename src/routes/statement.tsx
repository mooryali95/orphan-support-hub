import { createFileRoute, redirect } from "@tanstack/react-router";

import { riyadhToday } from "@/lib/format";

/**
 * رابطٌ قصير لسجلّ التبرّعات: يحوّل إلى سجلّ السنة الجارية (خلف الدخول)، فلا ينكسر رابطٌ مشارَك.
 */
export const Route = createFileRoute("/statement")({
  beforeLoad: () => {
    throw redirect({
      to: "/statements/$year",
      params: { year: riyadhToday().slice(0, 4) },
      replace: true,
    });
  },
});
