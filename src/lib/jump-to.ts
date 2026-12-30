/**
 * ينقل القارئ إلى قسمٍ في الصفحة نفسها: التمرير إلى رأسه ثم التركيز عليه، فتتبعه لوحة المفاتيح
 * وقارئ الشاشة كما تتبعه العين. الرقم في رأس اللوحة يصير بذلك باباً إلى ما يعدّه.
 */
export function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start" });
}
