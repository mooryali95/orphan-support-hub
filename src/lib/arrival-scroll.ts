/**
 * القارئ الذي سبق الصفحةَ بالتمرير يبقى حيث هو. الموجّه يردّ الشاشة إلى أعلاها بعد أوّل رسمٍ في
 * المتصفّح، وعلى هاتفٍ بطيء يكون القارئ قد نزل وضغط بطاقة طفل: تقفز الصفحة من تحت إصبعه ولا تصل
 * ضغطته إلى شيء. وفي وصولٍ جديد بلا وسمٍ في الرابط لا موضع يُستعاد، فلا يُمسّ. وإعادة التحميل
 * والعودة والوسم كما كانت: الموجّه يعيد الموضع المحفوظ.
 */
export function keepReaderInPlace(): (at: { location: { hash: string } }) => boolean {
  let arrived = typeof window === "undefined";
  return ({ location }) => {
    if (arrived) return true;
    arrived = true;
    const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (visit?.type !== "navigate" || location.hash !== "") return true;
    // تمريرٌ سبق الموجّه لم يسمعه، فلا يحفظه: نُسمعه إيّاه ليعود القارئ إلى موضعه بعد «رجوع»
    if (window.scrollY > 0) document.dispatchEvent(new Event("scroll"));
    return false;
  };
}
