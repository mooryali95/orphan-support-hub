# الملف التعريفي لمنصّة كهاتين

مصدر الملف المنشور في `public/brand/kahatayn-profile.pdf`، ويُنزَّل من التذييل ومن صفحة «كيف تعمل الكفالة».

## إعادة البناء

يحتاج Python 3 وNode مع Playwright ومتصفّح Chromium مثبّتين:

```bash
PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers docs/profile/go.sh
```

`build.py` يبني `profile.html` (مع `figures.py` و`style.css`)، ثم `render.cjs` يطبعه PDF إلى `public/brand/` ويُحذف الملف الوسيط. يمكن تمرير مسار Playwright عبر `PW`.

## القواعد

- لا صور أطفال إطلاقاً، ولا أسماء أو بيانات تدلّ على طفل.
- أرقامٌ حقيقية فقط؛ ما لم يتوفّر رقمٌ موثّق لا يُخترع.
- الرابط والبريد والعنوان واسم المالك تُقرأ من `src/config/brand.json` (`owner`)، وتبقى عناصر نائبة حتى تُعتمد، ولا تُكتب يدوياً.
- الخطوط من `src/assets/fonts` (IBM Plex Sans Arabic)، وشعار الندوة من `public/brand/wamy-logo.png` على لوحته الفاتحة دون تعديل، وعلامة كهاتين من `KahataynMark.tsx`.
- لا خلفيات نسيجية أو مرشّحات نقطية: تحوّل الصفحات إلى صور وتضخّم الحجم. يبقى الملف دون 2MB.
- بعد إعادة البناء حدّث الحجم المعروض في `src/lib/profile-pdf.ts`.
