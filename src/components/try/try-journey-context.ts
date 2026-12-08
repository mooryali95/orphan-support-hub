import { createContext, useContext } from "react";

import type { TrialProposal } from "@/lib/try-handoff";

export type TryJourneyState = {
  /** ما اختاره الزائر في التجربة، مقترحاتٍ (الأحدث أوّلاً) */
  proposals: TrialProposal[];
  /** له عطاءٌ محاكى واحد على الأقل */
  has: boolean;
  /** داخلٌ بحسابٍ حقيقي */
  registered: boolean;
  /** عُرفت حال الدخول (قبلها لا تُعرض دعوةٌ قد تنقلب) */
  ready: boolean;
  /** قُرئت سجلّات التجربة من المتصفّح (قبلها القائمة الفارغة لا تعني «لا سجلّات») */
  loaded: boolean;
  /** يفتح نافذة التسجيل فوق الصفحة (غلاف التجربة يحملها مرّةً واحدة) */
  register: () => void;
};

/*
 * السياق هنا بلا مزوّده: المزوّد في غلاف التجربة (`TryShell`) لأنه يحمل الدخول ونافذته، وهذه
 * الوحدة تستوردها صفحات التجربة كلّها، فتبقى خفيفةً ولا تجرّ الدخول إلى حزمها.
 */
export const TryJourneyContext = createContext<TryJourneyState>({
  proposals: [],
  has: false,
  registered: false,
  ready: false,
  loaded: false,
  register: () => {},
});

export const useTryJourney = () => useContext(TryJourneyContext);
