import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  TEMPLATE_VARS,
  checkTemplate,
  previewText,
  templateError,
  toneOf,
  usedVars,
  type TemplateDraft,
} from "./templates";

const SQL = readFileSync("supabase/migrations/20261225102000_contact_center_templates.sql", "utf8");

const base: TemplateDraft = {
  key: "thanks",
  purpose: "impact",
  minLevel: "anonymous",
  vars: ["countryName"],
  subjectAr: "شكراً لك",
  bodyAr: "وصل دعمك إلى {{countryName}} وهذا تقرير قصير.",
  subjectEn: "Thank you",
  bodyEn: "Your support reached {{ countryName }}; here is a short note.",
};

describe("campaign templates", () => {
  it("mirrors cc_template_vars", () => {
    const rows = [...SQL.matchAll(/^\s*\('([a-zA-Z]+)', '([a-z_]+)', (true|false)\)[,;]$/gm)];
    expect(
      Object.fromEntries(rows.map((m) => [m[1], { level: m[2], child: m[3] === "true" }])),
    ).toEqual(TEMPLATE_VARS);
  });

  it("accepts a valid draft and finds its variables", () => {
    expect(checkTemplate(base)).toBeNull();
    expect(usedVars(base.bodyAr, base.bodyEn)).toEqual(["countryName"]);
  });

  it("refuses unknown, undeclared and malformed variables", () => {
    expect(checkTemplate({ ...base, vars: ["countryName", "secretField"] })).toBe("unknown_var");
    expect(checkTemplate({ ...base, vars: [] })).toBe("undeclared_var");
    expect(checkTemplate({ ...base, bodyEn: base.bodyEn + " {{ bad-var }}" })).toBe("bad_text");
  });

  it("keeps child variables to service and impact at authorized sponsor level", () => {
    const child = {
      ...base,
      vars: ["childName"],
      bodyAr: "تقرير عن {{childName}} جاهز للقراءة.",
      bodyEn: "A report about {{childName}} is ready.",
    };
    expect(
      checkTemplate({ ...child, purpose: "fundraising", minLevel: "authorized_sponsor" }),
    ).toBe("bad_level");
    expect(checkTemplate({ ...child, purpose: "fundraising", minLevel: "anonymous" })).toBe(
      "child_var_purpose",
    );
    expect(checkTemplate(child)).toBe("level_too_low");
    expect(checkTemplate({ ...child, minLevel: "authorized_sponsor" })).toBeNull();
  });

  it("refuses a variable above the template level, partner included", () => {
    const named = {
      ...base,
      vars: ["recipientName"],
      bodyAr: "أهلاً {{recipientName}}، شكراً لدعمك.",
      bodyEn: "Hello {{recipientName}}, thank you.",
    };
    expect(checkTemplate(named)).toBe("level_too_low");
    expect(checkTemplate({ ...named, minLevel: "partner" })).toBe("level_too_low");
    expect(checkTemplate({ ...named, minLevel: "member" })).toBeNull();
  });

  it("refuses bad keys, levels and lengths", () => {
    expect(checkTemplate({ ...base, key: "Thanks!" })).toBe("bad_key");
    expect(checkTemplate({ ...base, minLevel: "staff" })).toBe("bad_level");
    expect(checkTemplate({ ...base, subjectEn: "x" })).toBe("bad_text");
  });

  it("runs the tone checker over all four texts", () => {
    expect(toneOf(base)).toEqual([]);
    expect(toneOf({ ...base, subjectEn: "Last chance" }).map((f) => f.category)).toEqual([
      "urgency",
    ]);
  });

  it("previews variables as visible placeholders and maps errors", () => {
    expect(previewText("أهلاً {{ recipientName }}")).toBe("أهلاً [recipientName]");
    expect(templateError("four_eyes")).toBe("four_eyes");
    expect(templateError("something else")).toBe("failed");
  });
});
