/**
 * خطّ المنصّة الواحد: IBM Plex Sans Arabic (OFL) للعناوين والمتن، عربيّاً ولاتينيّاً،
 * بأوزان 400 و600 و700 فقط (500 يقع على 400، وما فوق 500 على 600/700).
 * من أصلنا لا من Google Fonts: لا اتصال بأصلٍ غريب قبل أوّل رسم، والملفّات ببصمة
 * في اسمها فتُخزَّن سنة.
 *
 * ملفّ «الأساس» (‎-core، نحو 20KB) حروف العربية اليومية وتشكيلها وأرقامها؛ والملفّ
 * الكامل باقٍ خلفه بمداه الأصلي لا يُنزَّل إلا لحرفٍ خارج الأساس (أردية مثلاً).
 * عند تداخل المديين يغلب التعريف الأخير، فالأساس يُكتب بعد الكامل.
 */
import plex400Ar from "@/assets/fonts/plex-400-ar.woff2?url";
import plex400Core from "@/assets/fonts/plex-400-ar-core.woff2?url";
import plex400Lat from "@/assets/fonts/plex-400-lat.woff2?url";
import plex600Ar from "@/assets/fonts/plex-600-ar.woff2?url";
import plex600Core from "@/assets/fonts/plex-600-ar-core.woff2?url";
import plex600Lat from "@/assets/fonts/plex-600-lat.woff2?url";
import plex700Ar from "@/assets/fonts/plex-700-ar.woff2?url";
import plex700Core from "@/assets/fonts/plex-700-ar-core.woff2?url";
import plex700Lat from "@/assets/fonts/plex-700-lat.woff2?url";

export const FONT_FAMILY = "IBM Plex Sans Arabic";

const ARABIC =
  "U+0600-06FF,U+0750-077F,U+0870-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";
/** ما اقتُطع في ملفّات ‎-core (انظر src/assets/fonts/NOTICE.txt). */
const CORE_ARABIC =
  "U+060C,U+061B,U+061F,U+0621-063A,U+0640-0655,U+0660-066D,U+0670-0671,U+067E,U+0686,U+0698,U+06A4,U+06A9,U+06AF,U+06CC,U+06D4,U+06F0-06F9,U+200C-200E,U+FDF2,U+FDFA-FDFD";
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";

const face = (family: string, weight: string, url: string, range: string) =>
  `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(${url}) format("woff2");unicode-range:${range}}`;

/**
 * بديلان بمقاييس Plex المقيسة (fontTools: ascent 1085، descent 415، lineGap 0 من 1000):
 * اللاتيني على Arial/Helvetica بتعديل الحجم 103% (فالصعود 108.5/1.03)، والعربي على خطّ عربيّ
 * من النظام، لأنّ Arial لا يحمل العربية في كثير من الأنظمة، فلا يقفز السطر حين يصل الخطّ.
 */
const FALLBACK =
  `@font-face{font-family:"Plex Fallback";src:local("Noto Sans Arabic"),local("Segoe UI"),local("Geeza Pro"),local("Tahoma");size-adjust:100%;ascent-override:108.5%;descent-override:41.5%;line-gap-override:0%;unicode-range:${ARABIC}}` +
  '@font-face{font-family:"Plex Fallback";src:local("Arial"),local("Helvetica"),local("Liberation Sans");size-adjust:103%;ascent-override:105.3%;descent-override:40.3%;line-gap-override:0%}';

/**
 * تعريفات الخطوط — تُضمَّن في <head> فلا طلب إضافي لها.
 * في اليمينية تؤخذ المسافة من ملفّ الأساس العربي نفسه فلا يُنزَّل اللاتيني لأجلها.
 */
export function fontFaceCss(dir: "rtl" | "ltr"): string {
  const core = dir === "rtl" ? `U+0020,U+00A0,${CORE_ARABIC}` : CORE_ARABIC;
  const weights: [string, string, string, string][] = [
    ["400", plex400Ar, plex400Lat, plex400Core],
    ["600", plex600Ar, plex600Lat, plex600Core],
    ["700", plex700Ar, plex700Lat, plex700Core],
  ];
  return (
    FALLBACK +
    weights
      .flatMap(([w, ar, lat, c]) => [
        face(FONT_FAMILY, w, ar, ARABIC),
        face(FONT_FAMILY, w, lat, LATIN),
        face(FONT_FAMILY, w, c, core),
      ])
      .join("")
  );
}

/**
 * ما يُحمَّل مسبقاً: وزن المتن ووزن العناوين بحروف لغة الصفحة فقط.
 */
export function fontPreloads(dir: "rtl" | "ltr"): string[] {
  return dir === "rtl" ? [plex400Core, plex600Core] : [plex400Lat, plex600Lat];
}
