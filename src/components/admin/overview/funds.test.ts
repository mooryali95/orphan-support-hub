import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { AdminOverview } from "@/lib/admin.functions";
import { supportRows } from "@/lib/admin-overview";
import { sampleOverview } from "@/lib/admin-overview-sample";
import { LocaleProvider, type Locale } from "@/lib/locale";

import { COPY } from "./copy";
import { Hero } from "./ManagementOverview";
import { SupportPanel } from "./panels";

/**
 * جواب `admin_overview()` عن شهرٍ مغلقٍ بعشرة أطفال، كما يثبته SB-03 في
 * `supabase/tests/sponsorship-balance-verification.sql`: ضيفٌ ربط شهره، وردٌّ جزئيّ، ورسوم،
 * وتخصيصٌ من سجلّ الدعم. الرأس ولوحة العملات يعرضان منه الرقم نفسه.
 */
const CLOSED_MONTH: AdminOverview["money_by_currency"] = [
  {
    currency: "LKR",
    received: 15000.5,
    refunded: 0,
    disputed: 0,
    fees: 450.25,
    sent: 14550.25,
    came_back: 0,
    allocated: 0,
    allocated_draft: 0,
    unsettled: 0,
    undisbursed: 0,
    owed: { children: 0, promised: 0, outside: 0, fees: 0, refunds: 0, lost: 0 },
    collected: 15000.5,
    disbursed: 14550.25,
    pending: 0,
    failed: 0,
  },
  {
    currency: "USD",
    received: 670.01,
    refunded: 260,
    disputed: 60,
    fees: 12.09,
    sent: 248.42,
    came_back: 24.5,
    allocated: 50,
    allocated_draft: 0,
    unsettled: 150,
    undisbursed: 64,
    owed: { children: 70, promised: 10, outside: 0, fees: 6.09, refunds: 5.41, lost: 4.5 },
    collected: 350.01,
    disbursed: 223.92,
    pending: 0,
    failed: 100,
  },
];

const rows = supportRows({
  ...sampleOverview(Date.UTC(2026, 11, 20)).overview,
  orphans_by_currency: [],
  committed_by_currency: [{ currency: "USD", amount: 200 }],
  money_by_currency: CLOSED_MONTH,
});
const noop = () => {};
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "|")
    .replace(/[\u2066-\u2069\u200e\u200f\u061c]/g, "")
    .replace(/\u2212/g, "-");
/** الأرقام المكتوبة، بإشاراتها */
const numbers = (html: string) =>
  [...text(html).matchAll(/([-+]?)[^\d|+-]*([\d,]+\.\d\d)/g)].map(
    ([, sign, n]) => Number(n!.replace(/,/g, "")) * (sign === "-" ? -1 : 1),
  );
const render = (locale: Locale, node: ReactElement) =>
  renderToStaticMarkup(h(LocaleProvider, { locale, children: node }));

describe.each(["ar", "en"] as const)("أموال الكفالات التي لم تُصرف (%s)", (locale) => {
  const t = COPY[locale];
  const hero = render(locale, h(Hero, { rows, summary: null, active: 9, tag: null }));
  const panel = render(
    locale,
    h(SupportPanel, {
      rows,
      activeSponsorships: 9,
      awaitingPayment: 0,
      summary: null,
      absent: true,
      period: 12,
      onPeriod: noop,
      onRetry: noop,
      tag: null,
    }),
  );
  const heroOf = (cur: string) =>
    numbers(hero.split(`data-hero-funds="${cur}"`)[1]!.split("</bdi>")[0]!);
  const statement = (cur: string) => panel.split(`data-funds="${cur}"`)[1]!.split("</dl>")[0]!;

  it("الرأس يقول رقم لوحة العملات نفسه: 64.00 دولاراً ولا روبية", () => {
    for (const [cur, left] of [
      ["USD", 64],
      ["LKR", 0],
    ] as const) {
      expect(heroOf(cur), cur).toEqual([left]);
      expect(numbers(statement(cur)).at(-1), cur).toBe(left);
    }
  });

  it("الأجزاء بجواره بإشاراتها، يجمعها القارئ إليه", () => {
    expect(numbers(statement("USD"))).toEqual([670.01, -260, -60, -12.09, -248.42, 24.5, -50, 64]);
    // الصفر لا يُكتب: لا ردّ ولا نزاع في الروبية
    expect(numbers(statement("LKR"))).toEqual([15000.5, -450.25, -14550.25, 0]);
    for (const cur of ["USD", "LKR"]) {
      const parts = numbers(statement(cur));
      const sum = parts.slice(0, -1).reduce((a, n) => a + n, 0);
      expect(Math.round(sum * 100) / 100).toBe(parts.at(-1));
    }
  });

  it("وتحته ما يُرسل للأطفال وما على الندوة أن تضيفه، ومجموعهما الرقم نفسه", () => {
    const owed = panel.split('data-funds-owed="true"')[1]!.split("</dl>")[0]!;
    expect(owed).toContain(t.owedLine.children);
    expect(owed).toContain(t.owedLine.add);
    // للأطفال، ثم الموعود بردّه، ثم الأجزاء الثلاثة، ثم ما تضيفه الندوة.
    const n = numbers(owed);
    expect([...n].sort((a, b) => a - b)).toEqual([4.5, 5.41, 6.09, 10, 16, 70]);
    expect(70 + 10 - 16).toBe(64);
    // عملةٌ لا يلزم الندوةَ فيها شيء: لا سطرين يكرّران الرقم.
    expect(panel.split('data-funds="LKR"')[1]!.split("data-funds=")[0]).not.toContain(
      "data-funds-owed",
    );
  });

  it("باقي نصيبٍ عاد سطرٌ وحده باسمه: ليس ممّا يُرسل للأطفال ولا ممّا ضاع، وبه يكتمل الجمع", () => {
    const back = (owed: object, undisbursed: number) =>
      render(
        locale,
        h(SupportPanel, {
          rows: supportRows({
            ...sampleOverview(Date.UTC(2026, 11, 20)).overview,
            orphans_by_currency: [],
            committed_by_currency: [],
            money_by_currency: [
              {
                ...CLOSED_MONTH[1]!,
                currency: "KWD",
                undisbursed,
                owed: { ...CLOSED_MONTH[1]!.owed!, promised: 0, ...owed },
              },
            ],
          }),
          activeSponsorships: 9,
          awaitingPayment: 0,
          summary: null,
          absent: true,
          period: 12,
          onPeriod: noop,
          onRetry: noop,
          tag: null,
        }),
      )
        .split('data-funds-owed="true"')[1]
        ?.split("</dl>")[0];
    const money = (html: string | undefined) =>
      [...text(html ?? "").matchAll(/\d+\.\d+/g)].map(([n]) => Number(n));
    // ألفُ الدينار لا يُقرَّب في مجموع ما على الندوة.
    const shown = back({ fees: 0, refunds: 0, lost: 1.125, rest_back: 3.375 }, 72.25);
    expect(shown).toContain(t.owedLine.rest);
    expect(money(shown)).toEqual([70, 3.375, 1.125, 1.125]);
    // ولو ساوى ما على الندوة ما عاد: السطران يُكتبان، ولا يُخفيهما أن الرقم لم يتغيّر.
    expect(back({ fees: 0, refunds: 0, lost: 3, rest_back: 3 }, 70)).toContain(t.owedLine.rest);
  });

  it("اسمه ما هو: لا يُسمّى رصيداً ولا خزينة، ويُقال إنه ليس حساباً بنكياً وما لم يُعرف رسمه", () => {
    expect(hero).toContain(t.funds);
    expect(panel).toContain(t.funds);
    expect(text(hero)).not.toMatch(/رصيد|خزينة|balance|treasury/i);
    expect(panel).toContain(t.fundsNote);
    expect(text(panel)).toContain("150.00");
    expect(panel).not.toContain(t.fundsNegative);
  });
});
