# اختبارات المتصفّح محلّياً: البناء والخدمة والوصول واللقطات

## البناء الذرّي

`npm run build` يشغّل `scripts/build-atomic.mjs`: يكتب `vite build` في مجلّدٍ مؤقّت
(`.output.tmp-<pid>`) ثم يُنقل مكان `.output` بـ rename ومعه علامة `.build-complete`.
فلا يحذف بناءٌ متزامن `.output` تحت خادمٍ شغّال (كان ذلك يعيد 500 على `/try` و`/hall`).

## الخدمة

```sh
node scripts/serve-worker.mjs &      # يطبع العنوان ويكتبه في .serve-worker.url
PORT=4310 node scripts/serve-worker.mjs &
```

- يرفض البدء إن غاب `.output/server/index.mjs`، وينبّه إن غابت علامة الاكتمال.
- إن تغيّر `.output/server` بعد بنائه يعيد تشغيل نفسه على المنفذ نفسه، فلا يخدم خليطاً من بناءين.
- المنفذ 4173 افتراضاً؛ إن كان مشغولاً يذكر ذلك (`lsof -i :4173`) وينتقل إلى منفذٍ حرّ.
  أمّا `PORT` الصريح فيفشل بصوتٍ عالٍ إن كان مشغولاً.
- سكربتات e2e تقرأ العنوان بالترتيب: `BASE_URL`، ثم `PORT`، ثم `.serve-worker.url`، ثم 4173.

## الأدوات

```sh
npm run e2e:deps
export NODE_PATH="$PWD/.e2e/node_modules"
```

يركّب playwright@1.63.0 وaxe-core@4.10.2 وpngjs@7.0.0 وpixelmatch@5.3.0 (كما في
`PINNED` في `scripts/e2e-deps.mjs`)، ثم chromium من CLI النسخة المثبّتة نفسها، فلا
يُنزَّل متصفّحٌ لا يطابقها. في CI يركّب في `$RUNNER_TEMP/e2e`.

## الوصول والتباين

```sh
npm run build && (node scripts/serve-worker.mjs &) && npm run test:a11y
```

ينتظر الفحص `document.fonts.ready` وإطار رسمٍ واحد قبل axe، وانتقالات ألوان المظهر
معطّلة حتى الترطيب (`html:not([data-hydrated])` في `src/styles.css`)، فلا يُقاس لونٌ وسيط.

## اللقطات البصرية

```sh
npm run test:visual
```

- المراجع في `tests/visual/baselines` تأتي من عدّاء CI وحده. لا تُولَّد محلّياً:
  `--update` يُتجاهل خارج CI، والمرجع الغائب يُبلَّغ عنه ولا يُكتب.
- لتحديثها: شغّل مهمّة `visual` في CI (`VISUAL_SAVE_ALL=1`)، ونزّل ملف `visual-baselines`،
  وراجع اللقطات ثم انسخها إلى `tests/visual/baselines` في إيداعٍ مستقلّ.
- لقطاتٌ مرجعية غير متتبَّعة على جهازك (مثل `role-try-admin.*`) تُحذف ولا تُودَع.

## قبل الاعتماد

لا يُعتمد إصدارٌ حتى تمرّ في CI:

- مصفوفة اللقطات كاملة: 360 و1280 (ومعها 390) × العربية والإنجليزية × فاتح وداكن × كلّ الأدوار.
- مهمّة `trial-removal` (حذف وضع التجربة بأمرٍ واحد ثم البناء).
- مهمّة `a11y` على المظاهر الأربعة باللغتين.
