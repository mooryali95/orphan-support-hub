import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search, children }: { to: string; search: object; children: ReactNode }) =>
    createElement("a", { href: to, "data-search": JSON.stringify(search) }, children),
}));

const { MailStoppedDoor, MailStoppedLine } = await import("./MailStopped");

describe("من لا نراسل عنوانه", () => {
  it("يُقال له إن البريد لا يصله وإن إيصاله باقٍ، ولا يُقال لماذا", () => {
    const html = renderToStaticMarkup(createElement(MailStoppedLine, { to: "b•••@example.test" }));
    expect(html).toContain("لا نرسل بريداً إلى b•••@example.test");
    expect(html).toContain("إيصالك باقٍ في هذه الصفحة");
    expect(html).not.toMatch(/محو|حذف|شكوى|ارتد/);
  });

  it("بابُه الدخولُ المعتاد ثم العودة إلى إيصاله", () => {
    const html = renderToStaticMarkup(createElement(MailStoppedDoor, { guestId: "g-1" }));
    expect(html).toContain('href="/auth"');
    expect(html).toContain("/support/thanks?g=g-1");
  });

  it("صفحة الشكر لا تعرض عليه رمزاً نرسله ولا ربطاً يحتاج رسالة", () => {
    const src = readFileSync(new URL("../../routes/support_.thanks.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/\{signedIn \? null : receipt\.mail_stopped \? \(\s*<MailStoppedDoor/);
    expect(src).toContain("mismatch && token && !cross && !receipt.mail_stopped");
    expect(src).toContain('stage !== "signin" && !receipt.mail_stopped');
    expect(src).toContain("{receipt?.mail_stopped && <MailStoppedLine");
  });
});
