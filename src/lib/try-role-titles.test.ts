import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ROLE_PATH } from "@/lib/try-roles";

// كلّ واجهة دورٍ تحت «جرّب» تعلن عنوانها في ملفّ المسار غير الكسول، فيرسمه الخادم
// والمتصفّح متطابقين من التحميل البارد، ولا يرجع إلى «جرّب المنصّة» العامّ.
const ROUTES = [...Object.values(ROLE_PATH), "/try/country", "/try/journey"];

describe("try role titles", () => {
  for (const path of ROUTES) {
    it(`${path} has a server head title`, () => {
      const file = `src/routes/${path.slice(1).replace(/\//g, ".")}.tsx`;
      expect(existsSync(file)).toBe(true);
      const src = readFileSync(file, "utf8");
      expect(src).toMatch(/head:\s*\(/);
      expect(src).toMatch(/pageTitle\(/);
      expect(src).toMatch(/match\.context\.locale/);
    });
  }
});
