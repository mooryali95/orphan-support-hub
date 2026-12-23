import { defineCopy } from "@/lib/locale";

export const GUARDIAN_COPY = defineCopy("components/guardian/GuardianBoard", {
  ar: {
    title: "مساحة ولي الأمر",
    intro: "أين وصل من ترعاهم، وما المطلوب منك.",
    langGroup: "لغة بطاقات الأطفال",
    childrenH: "من ترعاهم",
    filesH: "الملفّات وتغطيتها",
    emptyH: "لا ملفات مرتبطة بحسابك",
    emptyP:
      "تربط الإدارة حسابك بملف من تحت رعايتك بعد التحقّق من الوصاية. راجع الجهة الميدانية التي رفعت الملفّ.",
    failed: "تعذّرت قراءة ملفّاتك",
    failedText: "الملفّات غائبة الآن، وليست فارغة.",
    retry: "أعد المحاولة",
    monthly: (funded: string, need: string) => `${funded} من ${need} شهرياً`,
    coverage: (name: string) => `تغطية احتياج ${name} الشهري`,
    status: {
      draft: "مسودة",
      submitted: "بانتظار المراجعة",
      under_review: "قيد المراجعة",
      approved: "معتمد",
      rejected: "مرفوض",
      fully_sponsored: "اكتملت الكفالة",
      archived: "مؤرشف",
    } as Record<string, string>,
  },
  en: {
    title: "Guardian space",
    intro: "Where the children in your care stand, and what is asked of you.",
    langGroup: "Language of the child cards",
    childrenH: "Children in your care",
    filesH: "Files and their coverage",
    emptyH: "No files linked to your account",
    emptyP:
      "The administration links your account to a file in your care after verifying guardianship. Contact the field organization that uploaded the file.",
    failed: "Your files could not be read",
    failedText: "The files are missing right now, not empty.",
    retry: "Try again",
    monthly: (funded: string, need: string) => `${funded} of ${need} monthly`,
    coverage: (name: string) => `Coverage of ${name}'s monthly need`,
    status: {
      draft: "Draft",
      submitted: "Awaiting review",
      under_review: "Under review",
      approved: "Approved",
      rejected: "Rejected",
      fully_sponsored: "Fully sponsored",
      archived: "Archived",
    } as Record<string, string>,
  },
});
