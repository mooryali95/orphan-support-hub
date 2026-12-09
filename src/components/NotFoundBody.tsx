import { Link } from "@tanstack/react-router";

import { defineCopy, useCopy } from "@/lib/locale";
import { NOT_FOUND_ACTIONS } from "@/lib/not-found";
import { TRIAL_ENABLED, trialRoute } from "@/lib/trial-gate";

const NOT_FOUND = defineCopy("components/NotFoundBody", {
  ar: {
    title: "هذه الصفحة غير موجودة",
    text: "الرابط الذي فتحته غير صحيح أو تم نقل الصفحة.",
    home: "العودة للرئيسية",
    hall: "القاعة الحيّة",
    try: "جرّب المنصّة",
  },
  en: {
    title: "This page does not exist",
    text: "The link you opened is wrong, or the page has moved.",
    home: "Back to home",
    hall: "The live hall",
    try: "Try the platform",
  },
});
const ACTION =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-md px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const PRIMARY = `${ACTION} bg-primary text-primary-foreground hover:bg-primary/90`;
const SECONDARY = `${ACTION} border border-input bg-background text-foreground hover:bg-accent`;

/** جسم صفحة 404 (الرأس والتذييل في الجذر): الرئيسية والقاعة والتجربة خلف بوابتها. */
export default function NotFoundBody() {
  const c = useCopy(NOT_FOUND);
  return (
    <div className="max-w-md text-center">
      <p aria-hidden="true" className="text-7xl font-bold text-muted-foreground">
        404
      </p>
      <h1 className="text-h1 mt-4 font-semibold text-foreground">{c.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{c.text}</p>
      <div className={NOT_FOUND_ACTIONS} data-testid="not-found-actions">
        <Link to="/" className={PRIMARY}>
          {c.home}
        </Link>
        <Link to="/hall" search={{ live: 1 }} className={SECONDARY}>
          {c.hall}
        </Link>
        {TRIAL_ENABLED ? (
          <Link to={trialRoute("/try")} className={SECONDARY}>
            {c.try}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
