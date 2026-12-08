import { defineCopy } from "@/lib/locale";
import { SOURCES_ERRORS_COPY } from "./sources-errors.copy";

/** Copy that light modules need, apart from SOURCES_COPY (page budget). */
export const SOURCES_LINK_COPY = defineCopy("components/admin/data/sources-link", {
  ar: {
    ...SOURCES_ERRORS_COPY.ar,
    linkTitle: "طابور الربط",
    linkHint:
      "سجلٌّ لم يُعرف معرّفه بعد. اربطه بملفٍّ مقترح، أو أنشئ له ملفاً (للندوة وحدها)، أو تجاهله. بعد الربط تعتمد المزامنة على المعرّف لا على الاسم.",
    noLinks: "لا شيء بانتظار الربط.",
    candidates: "مرشّحون",
    noCandidates: "لا مرشّح بالاسم والميلاد.",
    linkTo: (code: string) => `اربط بـ ${code}`,
    create: "أنشئ ملفاً جديداً",
    ignore: "تجاهل",
    createAll: "أنشئ ملفات كل سجلّات الندوة بلا مرشّح",
    createdAll: (n: number) => `أُنشئ ${n} ملف «قيد المراجعة».`,
    createFailed: (n: number) => `تعذّر ${n} سجلّ: الاسم أو الجنس ناقص.`,
    done: "تم",
    yes: "نعم",
    no: "لا",
    roles: { wamy: "الندوة", office: "المكتب", platform: "المنصّة" },
    sourceRole: "المصدر",
  },
  en: {
    ...SOURCES_ERRORS_COPY.en,
    linkTitle: "Link queue",
    linkHint:
      "Records whose ID isn't known yet. Link to a suggested file, create one (WAMY only), or ignore. Once linked, sync relies on the ID, not the name.",
    noLinks: "Nothing awaiting a link.",
    candidates: "Candidates",
    noCandidates: "No candidate by name and birth date.",
    linkTo: (code: string) => `Link to ${code}`,
    create: "Create a new file",
    ignore: "Ignore",
    createAll: "Create files for every WAMY record without a candidate",
    createdAll: (n: number) => `${n} files created, under review.`,
    createFailed: (n: number) => `${n} records failed: missing name or gender.`,
    done: "Done",
    yes: "Yes",
    no: "No",
    roles: { wamy: "WAMY", office: "Office", platform: "Platform" },
    sourceRole: "Source",
  },
});
