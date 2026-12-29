/** الزرّ المضغوط زال بعد أن أدّى عمله: يعود التركيز إلى صفّه، بلا تمرير. */
export function refocus(id: string) {
  setTimeout(() => {
    const el = document.getElementById(id);
    if (!el || el.contains(document.activeElement)) return;
    el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  }, 50);
}
