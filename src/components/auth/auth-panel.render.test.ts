import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AuthPanel } from "@/components/auth/AuthPanel";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: {} } }));

/** ما يرسله الخادم قبل أن تحيا الصفحة: ضغطةٌ عليه كانت تعيد تحميلها وتنسى «returnTo». */
describe("نموذج الدخول قبل أن تحيا الصفحة", () => {
  const html = renderToString(createElement(AuthPanel, {}));

  it("لا يقبل كتابةً ولا إرسالاً، ويقول إنه يتجهّز", () => {
    const from = html.indexOf("<fieldset");
    const form = html.slice(from, html.indexOf("</fieldset>"));
    expect(html.slice(from, html.indexOf(">", from))).toContain('disabled=""');
    expect(form).toContain('type="email"');
    expect(form).toMatch(/type="submit"[^>]*>[\s\S]*جارٍ التجهيز/);
    expect(form).not.toContain("أرسل الرمز");
  });

  it("ولا حقل ولا زرّ خارجه", () => {
    const outside = html.replace(/<fieldset[\s\S]*<\/fieldset>/, "");
    expect(outside).not.toMatch(/<(input|button|form)/);
  });
});
