// قاعدةٌ بديلة للقطات البصرية: سجلّ المكاتب الذي تزرعه الهجرات نفسها
// (tests/visual/offices.json)، وقائمة جهاتٍ فارغة، وخطأ 503 لكلّ ما عداهما. فلا تتغيّر
// لقطةٌ لأنّ القاعدة الحيّة توقّفت أو تغيّر ما فيها.
//
// يحمّله خادم اللقطات قبل العامل (`node --import`)، فيجيب عن طلبات SUPABASE_URL وحده ويبقى
// العنوان وسياسة الأمان كما في الإنتاج. ويُعاد أخذ السجلّ من قاعدةٍ بُنيت بالهجرات:
//   psql "$DB" -XqAt -c "select jsonb_pretty(to_jsonb(public_offices_map()))" > tests/visual/offices.json
import { readFileSync } from "node:fs";

const offices = readFileSync(new URL("../tests/visual/offices.json", import.meta.url), "utf8");

/** [الحالة، الجسم] لمسارٍ من مسارات القاعدة. */
export function answer(path) {
  if (path === "/rest/v1/rpc/public_offices_map") return [200, offices];
  if (path === "/rest/v1/care_organizations") return [200, "[]"];
  return [503, '{"message":"not part of the visual run"}'];
}

/** يلفّ `fetch`: ما كان للقاعدة يُجاب من هنا، وما عداه يمضي كما هو. */
export function standIn(realFetch, origin = () => process.env.SUPABASE_URL) {
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!origin() || url.origin !== new URL(origin()).origin) return realFetch(input, init);
    const [status, body] = answer(url.pathname);
    return Promise.resolve(
      new Response(body, { status, headers: { "content-type": "application/json" } }),
    );
  };
}

if (process.env.VISUAL_BACKEND === "1") globalThis.fetch = standIn(globalThis.fetch);
