/**
 * ما تقدّمه المنصّة الآن — من مكانٍ واحد.
 *
 * اليوم: كفالةٌ شهرية لطفلٍ بعينه، ودعمٌ للتأهيل أو عينيّ لمكان (مجموعة، منطقة، دولة، مكتب)،
 * أو بتقدير الندوة (`wamy_general`). والنصّ يقول الأبواب الثلاثة كما تُعرض في الورقة نفسها.
 * وإن فُعّلت التبرّعات العامة يوماً يُغيَّر `donations` هنا فتتغيّر النصوص معها.
 */
import { defineCopy } from "@/lib/locale";

/** نصّ العرض للواجهة — في الفهرس فيُترجم لكل لغةٍ مفعّلة. */
export const OFFERING_COPY = defineCopy("config/offering", {
  ar: {
    title: "كفالةُ طفل، أو دعمٌ لمكانٍ تختاره",
    text: "الكفالة الشهرية لطفلٍ بعينه. والدعم، تأهيلاً أو عينياً، لمكانٍ تختاره.",
    later: "وإن تركت الوجهة للندوة صُرف حيث ترى الحاجة.",
  },
  en: {
    title: "A child's sponsorship, or support for a place you choose",
    text: "The monthly sponsorship is for one specific child. Support, for qualification or in kind, goes to a place you choose.",
    later: "If you leave the place to WAMY, it is spent where WAMY sees the need.",
  },
});

export const OFFERING = {
  donations: false,
  ...OFFERING_COPY.ar,
  en: OFFERING_COPY.en,
} as const;
