/** بطاقة الدليل تقول ما بقي بعد من يدفع الآن، والمحجوز لا يُعرض للكفالة. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import type { OrphanCardRow } from "@/integrations/supabase/types.extra";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));
vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));

const { OrphanCard } = await import("./OrphanCard");

const card = (over: Partial<OrphanCardRow>) =>
  renderToStaticMarkup(
    createElement(OrphanCard, {
      orphan: {
        id: "1",
        code: "C-1",
        display_name: "سلمى",
        gender: "female",
        country: "SN",
        region: null,
        education_stage: null,
        age_band: "age_6_11",
        monthly_need: 100,
        funded_monthly: 0,
        currency: "USD",
        status: "approved",
        org_id: null,
        created_at: "2026-01-01",
        gap: 100,
        building: false,
        waiting_days: 1,
        ...over,
      },
    }),
  ).replace(/<[^>]+>/g, " ");

it("طفلٌ يدفع له كافلٌ الآن: محجوزٌ، وزرّه يفتح ملفّه لا كفالته", () => {
  const held = card({ gap: 0, reserved: true });
  expect(held).toContain("محجوزٌ الآن");
  expect(held).toContain("اطّلع على الملف");
  expect(held).not.toMatch(/بحاجة لكافل|اكفل|متبقٍّ/);
  // وما بقي منه بعد من يدفع بعضَه الآن هو ما تقوله القاعدة، لا الحاجة كلّها
  const part = card({ gap: 40 });
  expect(part).toMatch(/40.*متبقٍّ شهرياً/s);
  expect(part).toContain("بحاجة لكافل");
  expect(card({ gap: 0, funded_monthly: 100, status: "fully_sponsored" })).toContain(
    "اكتملت الكفالة",
  );
});
