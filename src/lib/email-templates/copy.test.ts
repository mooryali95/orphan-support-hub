import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { authEmailLocale, EMAIL_COPY, emailLocale } from "./copy";
import { NotificationEmail } from "./notification";

describe("email locale", () => {
  it("reads the recipient locale, Arabic by default", () => {
    expect(emailLocale("en")).toBe("en");
    expect(emailLocale("en-GB")).toBe("en");
    expect(emailLocale("ar")).toBe("ar");
    expect(emailLocale("sq")).toBe("ar");
    expect(emailLocale(undefined)).toBe("ar");
  });

  it("reads lang from the auth link's return address", () => {
    const back = encodeURIComponent("https://site.example/orphans?lang=en");
    expect(authEmailLocale(`https://auth.example/verify?token=t&redirect_to=${back}`)).toBe("en");
    expect(authEmailLocale("https://auth.example/verify?token=t")).toBe("ar");
    expect(authEmailLocale("not a url")).toBe("ar");
    expect(authEmailLocale(null)).toBe("ar");
  });

  it("gives every notification kind a frame in both languages", () => {
    expect(Object.keys(EMAIL_COPY.en.kinds).sort()).toEqual(
      Object.keys(EMAIL_COPY.ar.kinds).sort(),
    );
  });

  // a notice may stay Arabic inside an English frame, and the reverse: its text takes its own direction
  it("lets a notice's title and body take the direction of their own text", () => {
    const html = renderToStaticMarkup(
      createElement(NotificationEmail, {
        siteName: "Site",
        siteUrl: "https://app.example",
        kind: "other",
        title: "رددنا إليك 20.00 USD",
        body: "شكراً لك.",
        locale: "en",
      }),
    );
    expect(html).toMatch(/dir="auto"[^>]*>رددنا إليك/);
    expect(html).toMatch(/dir="auto"[^>]*>شكراً لك/);
  });

  // the label and the button must match what the notice says: a sponsorship that ended has no
  // payment to fix, and a declined charge is not a payment to make from the email
  it("labels a payment notice by its event, not only by its kind", () => {
    const html = (kind: string, entity?: string) =>
      renderToStaticMarkup(
        createElement(NotificationEmail, {
          siteName: "Site",
          siteUrl: "https://app.example",
          kind,
          entity,
          title: "عنوان",
          link: "/dashboard",
        }),
      );
    expect(html("payment_failed", "sponsorship")).toContain("لم يكتمل الدفع");
    expect(html("payment_failed", "sponsorship")).toContain("افتح «أثري»");
    expect(html("payment_failed", "sponsorship_ended")).toContain("انتهت كفالتك");
    expect(html("payment_failed", "sponsorship_ended")).not.toContain("لم يكتمل الدفع");
    expect(html("other", "sponsorship_provider_ended")).toContain("انتهت كفالتك");
    expect(html("other", "sponsorship_dispute_ended")).toContain("انتهت كفالتك");
    expect(html("other")).not.toContain("انتهت كفالتك");
  });
});
