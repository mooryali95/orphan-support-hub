import { describe, expect, it } from "vitest";

import {
  campaignActions,
  campaignBreach,
  campaignError,
  checkCampaign,
  holdoutSize,
  quietAt,
  type CampaignDraft,
} from "@/lib/contact-center/campaigns";

const now = new Date("2026-12-10T10:00:00Z");
const ok: CampaignDraft = {
  nameAr: "دعوة التعليم",
  nameEn: "",
  snapshotId: "00000000-0000-4000-8000-000000000001",
  templateId: "00000000-0000-4000-8000-000000000002",
  holdoutPct: 10,
  batchSize: 200,
  batchMinutes: 15,
  complaintPct: 0.3,
  bouncePct: 3,
  startsAt: "2026-12-10T12:00:00Z",
};
const ctx = {
  snapshotPurpose: "fundraising",
  template: { purpose: "fundraising", vars: ["countryName"] },
  now,
};

describe("checkCampaign (مرآة cc_campaign_check)", () => {
  it("يقبل إعداداً سليماً", () => {
    expect(checkCampaign(ok, ctx)).toBeNull();
  });
  it("يرفض الجدول الماضي، وغرض الخدمة، والقالب غير المعتمد أو بغرض آخر", () => {
    expect(checkCampaign({ ...ok, startsAt: "2026-12-09T00:00:00Z" }, ctx)).toBe("bad_schedule");
    expect(checkCampaign(ok, { ...ctx, snapshotPurpose: "service" })).toBe("bad_purpose");
    expect(checkCampaign(ok, { ...ctx, template: null })).toBe("template_not_approved");
    expect(checkCampaign(ok, { ...ctx, template: { purpose: "impact" } })).toBe("purpose_mismatch");
    expect(checkCampaign(ok, { ...ctx, snapshotPurpose: null })).toBe("bad_snapshot");
  });
  it("لا متغير في الحملة غير اسم البلد", () => {
    expect(
      checkCampaign(ok, {
        ...ctx,
        template: { purpose: "fundraising", vars: ["countryName", "amount"] },
      }),
    ).toBe("unsupported_var");
  });
  it("يرفض النسب والمعدلات خارج حدودها", () => {
    for (const bad of [
      { holdoutPct: 51 },
      { holdoutPct: 2.5 },
      { batchSize: 0 },
      { batchMinutes: 4 },
      { complaintPct: 6 },
      { bouncePct: 0 },
      { nameAr: "x" },
      { nameEn: "y" },
    ])
      expect(checkCampaign({ ...ok, ...bad }, ctx)).toBe("bad_config");
  });
});

describe("quietAt (مرآة cc_quiet_at)", () => {
  it("من 21:00 إلى 08:00 بتوقيت البلد", () => {
    expect(quietAt(["Asia/Colombo"], new Date("2026-12-10T16:00:00Z"))).toBe(true);
    expect(quietAt(["Asia/Colombo"], new Date("2026-12-10T05:00:00Z"))).toBe(false);
    expect(quietAt(["Asia/Colombo"], new Date("2026-12-10T02:30:00Z"))).toBe(false);
    expect(quietAt(["Asia/Colombo"], new Date("2026-12-10T02:29:00Z"))).toBe(true);
  });
  it("البلد متعدد المناطق هادئ إن هدأت أيّ منطقة منه، وغير المعروف بتوقيت الرياض", () => {
    const us = ["America/New_York", "America/Los_Angeles"];
    expect(quietAt(us, new Date("2026-12-10T15:00:00Z"))).toBe(true);
    expect(quietAt(us, new Date("2026-12-10T18:00:00Z"))).toBe(false);
    expect(quietAt(null, new Date("2026-12-10T19:00:00Z"))).toBe(true);
    expect(quietAt([], new Date("2026-12-10T10:00:00Z"))).toBe(false);
  });
});

describe("campaignBreach (مرآة cc_campaign_breach)", () => {
  const base = { complaintPct: 0.3, bouncePct: 3, complaints: 0, hardBounces: 0 };
  it("المقام لا يقلّ عن ١٠٠", () => {
    expect(campaignBreach({ ...base, enqueued: 2, complaints: 1 })).toBe("complaints");
    expect(campaignBreach({ ...base, enqueued: 1000, complaints: 3 })).toBeNull();
    expect(campaignBreach({ ...base, enqueued: 1000, complaints: 4 })).toBe("complaints");
    expect(campaignBreach({ ...base, enqueued: 100, hardBounces: 4 })).toBe("hard_bounces");
  });
  it("ما أُقرّ عند الاستئناف لا يُعدّ", () => {
    expect(campaignBreach({ ...base, enqueued: 10, complaints: 1, ackComplaints: 1 })).toBeNull();
  });
});

describe("المجموعة الضابطة والأفعال والأخطاء", () => {
  it("حجم الضابطة floor", () => {
    expect(holdoutSize(6, 50)).toBe(3);
    expect(holdoutSize(9, 10)).toBe(0);
    expect(holdoutSize(1000, 0)).toBe(0);
  });
  it("المنشئ والمحرّر لا يعتمدان ولا يستأنفان", () => {
    expect(campaignActions({ status: "in_review", mine: true }).approve).toBe(false);
    expect(campaignActions({ status: "in_review", mine: false }).approve).toBe(true);
    expect(campaignActions({ status: "paused", mine: true }).resume).toBe(false);
    expect(campaignActions({ status: "running", mine: true }).edit).toBe(false);
    expect(campaignActions({ status: "completed", mine: false }).cancel).toBe(false);
  });
  it("رمز غير معروف يصير failed", () => {
    expect(campaignError("four_eyes")).toBe("four_eyes");
    expect(campaignError("boom")).toBe("failed");
  });
});
