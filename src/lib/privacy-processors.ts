/**
 * Processors the code actually uses, for the privacy notice. Each one names its
 * role and what it receives; keep this list in step with the adapters
 * (payments registry, send-email, the AI gateway, captcha, WAMY SSO, hosting).
 */
export type Processor = {
  key: string;
  ar: { name: string; role: string };
  en: { name: string; role: string };
};

export const PROCESSORS: readonly Processor[] = [
  {
    key: "hosting",
    ar: {
      name: "Lovable وSupabase",
      role: "استضافة المنصّة وقاعدة البيانات والدخول وحفظ الملفّات.",
    },
    en: { name: "Lovable and Supabase", role: "hosting, database, sign in and file storage." },
  },
  {
    key: "payment",
    ar: {
      name: "Creem (مزوّد الدفع)",
      role: "يعالج الدفع على صفحته، ولا نحفظ نحن بيانات البطاقة.",
    },
    en: {
      name: "Creem (payment provider)",
      role: "processes payments on its own page; we never store card data.",
    },
  },
  {
    key: "email",
    ar: { name: "خدمة البريد عبر Lovable", role: "إرسال الإيصالات والإشعارات إلى بريدك." },
    en: {
      name: "Email service through Lovable",
      role: "sends receipts and notifications to your email.",
    },
  },
  {
    key: "ai",
    ar: {
      name: "بوابة الذكاء الاصطناعي عبر Lovable",
      role: "تجيب على أسئلة المساعد في الجلسة، ولا تصلها بيانات طفلٍ سرّية. قد تُعالَج الأسئلة لدى مزوّد النموذج خارج بلدك؛ نحن لا نحفظها، وما يحتفظ به المزوّد مؤقتاً يتبع شروطه، وهذا البند قيد المراجعة القانونية.",
    },
    en: {
      name: "AI gateway through Lovable",
      role: "answers assistant questions in the session; no private child data is sent. Questions may be processed by the model provider outside your country; we do not store them, anything the provider keeps briefly follows its own terms, and this item is under legal review.",
    },
  },
  {
    key: "captcha",
    ar: { name: "Cloudflare Turnstile", role: "يتحقّق أنّ نموذج التواصل يرسله إنسان." },
    en: { name: "Cloudflare Turnstile", role: "checks that the contact form is sent by a person." },
  },
  {
    key: "sso",
    ar: {
      name: "دخول الندوة الموحّد (WAMY SSO)",
      role: "يُدخل فرق الندوة إلى المنصّة بهويّتهم لديها، ولا يمنح صلاحية بذاته.",
    },
    en: {
      name: "WAMY single sign on",
      role: "signs WAMY teams in with their WAMY identity; it grants no role by itself.",
    },
  },
];
