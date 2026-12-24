import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  ATTEST_ITEMS,
  LATEST_MIGRATION,
  launchReadiness,
  launchReady,
  RUNBOOK_STEP,
  type LaunchCheckId,
  type LaunchInput,
  type LaunchRow,
} from "./launch-readiness";

const route = (scope: string, currency: string, recurring = false) => ({
  scope,
  priority: 1,
  provider: "creem",
  method: "card",
  label_ar: "بطاقة",
  label_en: "Card",
  currency,
  min: null,
  max: null,
  recurring,
  enabled: true,
  env: "live" as const,
});

const local: Record<string, string> = { LK: "LKR", PK: "PKR" };

const ready: LaunchInput = {
  providers: [
    {
      id: "creem",
      test_only: false,
      stopped: false,
      secrets: [{ name: "CREEM_API_KEY", set: true }],
    },
    {
      id: "fake",
      test_only: true,
      stopped: false,
      secrets: [{ name: "PAYMENTS_FAKE_SECRET", set: false }],
    },
  ],
  routes: [route("DEFAULT", "USD", true), route("DEFAULT", "USD")],
  focus: ["LK", "PK"],
  sponsorshipAmounts: {
    LK: [{ currency: "USD", amount: 40 }],
    PK: [{ currency: "USD", amount: 35 }],
  },
  fx: [
    { base: "USD", quote: "LKR", fresh: true },
    { base: "USD", quote: "PKR", fresh: true },
  ],
  localCurrencyOf: (c) => local[c] ?? null,
  paymentsOnHold: false,
  emailOnHold: false,
  paymentsEnv: null,
  effectiveEnv: "live",
  baseUrlSet: true,
  emailAuth: [
    { record: "spf", state: "confirmed", domain: "mail.example.org" },
    { record: "dkim", state: "confirmed", domain: "mail.example.org" },
    { record: "dmarc", state: "confirmed", domain: "mail.example.org" },
  ],
  emailWebhookSecretSet: true,
  commsEnv: {
    COMMS_INBOUND_WEBHOOK_SECRET: true,
    COMMS_REPLY_ADDRESS: true,
    COMMS_CAPTCHA_SECRET: true,
    COMMS_CAPTCHA_SITE_KEY: true,
  },
  safeguardingOfficers: { active: 2, named: ["s***@example.org", "d***@example.org"] },
  schemaVersion: LATEST_MIGRATION,
  attestations: ATTEST_ITEMS.map((item) => ({
    item,
    state: "attested",
    by: "a***@example.org",
    at: "2026-12-01T10:00:00Z",
    drill_on: item === "backup_pitr" ? "2026-11-20" : null,
  })),
  opsEnv: {
    LOVABLE_CRON_SECRET: true,
    HEARTBEAT_URL_OPS: true,
    HEARTBEAT_URL_DISPATCH: true,
    HEARTBEAT_URL_RECONCILE: true,
    HEARTBEAT_URL_RETENTION: true,
    HEARTBEAT_URL_SECURITY: true,
    SENTRY_DSN: true,
  },
  jobAges: [
    { job: "ops", age_minutes: 30 },
    { job: "dispatch", age_minutes: 4 },
    { job: "reconcile", age_minutes: 50 },
    { job: "retention", age_minutes: 600 },
  ],
  today: "2026-12-04",
  staffMfa: { without_mfa: 0, grace_end: "2027-01-31", countries: [] },
  transfer: [{ country: "LK", fee_policy: "wamy_bears", missing: [] }],
  privacyContact: { contact: true, postal: true },
};

const byId = (input: LaunchInput) =>
  Object.fromEntries(launchReadiness(input).map((r) => [r.id, r])) as Record<
    LaunchCheckId,
    LaunchRow
  >;

describe("launchReadiness", () => {
  it("is ready when everything is set, ignoring test-only providers", () => {
    const rows = launchReadiness(ready);
    expect(rows.every((r) => r.status === "ok")).toBe(true);
    expect(launchReady(rows)).toBe(true);
  });

  it("names missing secrets by name only", () => {
    const r = byId({
      ...ready,
      providers: [
        {
          id: "creem",
          test_only: false,
          stopped: false,
          secrets: [{ name: "CREEM_API_KEY", set: false }],
        },
      ],
    });
    expect(r.provider_keys).toMatchObject({
      status: "missing",
      items: ["creem: CREEM_API_KEY"],
      step: 2,
    });
  });

  it("flags core countries without a route or without a recurring route", () => {
    const r = byId({ ...ready, routes: [route("LK", "LKR")] });
    expect(r.focus_routes).toMatchObject({ status: "missing", items: ["PK"] });
    expect(r.focus_recurring).toMatchObject({ status: "missing", items: ["LK", "PK"] });
  });

  it("requires a fresh rate for each route currency that differs from the local one", () => {
    const r = byId({ ...ready, fx: [{ base: "USD", quote: "LKR", fresh: false }] });
    expect(r.fx_rates).toMatchObject({ status: "missing", items: ["USD→LKR", "USD→PKR"] });
    const own = byId({
      ...ready,
      routes: [route("LK", "LKR", true), route("PK", "PKR", true)],
      fx: [],
    });
    expect(own.fx_rates.status).toBe("ok");
  });

  it("ignores disabled or test routes", () => {
    const r = byId({ ...ready, routes: [{ ...route("DEFAULT", "USD", true), env: "test" }] });
    expect(r.focus_routes.status).toBe("missing");
  });

  it("reports holds, env and base url", () => {
    const r = byId({
      ...ready,
      paymentsOnHold: true,
      emailOnHold: null,
      paymentsEnv: "test",
      effectiveEnv: "test",
      baseUrlSet: false,
    });
    expect(r.payment_hold.status).toBe("missing");
    expect(r.email_hold.status).toBe("unknown");
    expect(r.payments_env.status).toBe("missing");
    expect(r.base_url.status).toBe("missing");
  });

  it("flags an unknown PAYMENTS_ENV value instead of counting it as live", () => {
    expect(byId({ ...ready, paymentsEnv: "tset" }).payments_env.status).toBe("missing");
    expect(byId({ ...ready, paymentsEnv: "live" }).payments_env.status).toBe("ok");
    expect(byId({ ...ready, paymentsEnv: null }).payments_env.status).toBe("ok");
  });

  it("follows the effective mode: test outside production is not ready", () => {
    expect(byId({ ...ready, paymentsEnv: "live", effectiveEnv: "test" }).payments_env.status).toBe(
      "missing",
    );
  });

  it("names core countries without a published sponsorship amount, on runbook step 25", () => {
    const r = byId({ ...ready, sponsorshipAmounts: { LK: [{ currency: "USD", amount: 40 }] } });
    expect(r.sponsorship_amount).toMatchObject({ status: "missing", items: ["PK"], step: 25 });
    // a published DEFAULT covers every core country
    expect(
      byId({ ...ready, sponsorshipAmounts: { DEFAULT: [{ currency: "USD", amount: 30 }] } })
        .sponsorship_amount.status,
    ).toBe("ok");
    expect(byId({ ...ready, sponsorshipAmounts: null }).sponsorship_amount.status).toBe("unknown");
  });

  it("says unknown rather than ready when reads fail", () => {
    const rows = launchReadiness({ ...ready, providers: null, routes: null, fx: null });
    expect(launchReady(rows)).toBe(false);
    expect(rows.filter((r) => r.status === "unknown").map((r) => r.id)).toEqual([
      "provider_keys",
      "focus_routes",
      "focus_recurring",
      "fx_rates",
    ]);
  });

  it("names country team members without a second factor before the grace end", () => {
    const r = byId({
      ...ready,
      staffMfa: { without_mfa: 2, grace_end: "2027-01-31", countries: ["SN"] },
    }).staff_mfa;
    expect(r.status).toBe("missing");
    expect(r.items).toEqual(["without_mfa=2", "grace_end=2027-01-31", "SN"]);
    expect(r.step).toBe(24);
    expect(byId({ ...ready, staffMfa: null }).staff_mfa.status).toBe("unknown");
  });

  it("names the transfer step with nobody left to do it, and never calls an unread check ready", () => {
    const gap = byId({
      ...ready,
      transfer: [
        { country: "LK", fee_policy: "wamy_bears", missing: ["approver"] },
        { country: "PK", fee_policy: "deducted", missing: [] },
      ],
    });
    expect(gap.transfer_people).toMatchObject({ status: "missing", items: ["LK: approver"] });
    expect(gap.transfer_people.step).toBe(26);
    expect(gap.transfer_fee_policy).toMatchObject({
      status: "ok",
      items: ["LK: wamy_bears", "PK: deducted"],
      step: 27,
    });
    const none = byId({ ...ready, transfer: [] });
    expect(none.transfer_people).toMatchObject({
      status: "missing",
      items: ["no_transfer_setting"],
    });
    expect(none.transfer_fee_policy.status).toBe("missing");
    const unread = byId({ ...ready, transfer: null });
    expect(unread.transfer_people.status).toBe("unknown");
    expect(unread.transfer_fee_policy.status).toBe("unknown");
  });

  it("needs the privacy contact and the controller's postal address", () => {
    const r = byId({ ...ready, privacyContact: { contact: true, postal: false } }).privacy_contact;
    expect(r.status).toBe("missing");
    expect(r.items).toEqual(["owner.postalAddress"]);
  });

  it("maps every row to a numbered step that exists in the runbook", () => {
    const doc = readFileSync("docs/launch-runbook.ar.md", "utf8");
    for (const step of new Set(Object.values(RUNBOOK_STEP))) {
      expect(doc).toMatch(new RegExp(`^## ${step}\\. `, "m"));
    }
  });

  it("server function checks is_admin before any privileged read", () => {
    const src = readFileSync("src/lib/launch-readiness.functions.ts", "utf8");
    expect(src.indexOf('rpc("is_admin")')).toBeGreaterThan(0);
    expect(src.indexOf('rpc("is_admin")')).toBeLessThan(src.indexOf("admin_payment_overview"));
    expect(src).not.toMatch(/process\.env\[[^\]]*(KEY|SECRET)/);
  });
});

describe("mail domain authentication and bounce webhook", () => {
  it("a revoked or absent confirmation is missing, a failed read is unknown", () => {
    const r = byId({
      ...ready,
      emailAuth: [
        { record: "spf", state: "confirmed", domain: "mail.example.org" },
        { record: "dkim", state: "revoked", domain: "mail.example.org" },
      ],
    });
    expect(r.email_spf.status).toBe("ok");
    expect(r.email_dkim.status).toBe("missing");
    expect(r.email_dmarc.status).toBe("missing");
    expect(byId({ ...ready, emailAuth: null }).email_spf.status).toBe("unknown");
  });
  it("names the webhook secret by name only", () => {
    const r = byId({ ...ready, emailWebhookSecretSet: false });
    expect(r.email_webhook.status).toBe("missing");
    expect(r.email_webhook.items).toEqual(["COMMS_EMAIL_WEBHOOK_SECRET"]);
  });
});

describe("contact center launch gaps", () => {
  it("names each missing comms variable by name only, on its own runbook step", () => {
    const r = byId({ ...ready, commsEnv: { COMMS_REPLY_ADDRESS: true } });
    expect(r.comms_reply_address.status).toBe("ok");
    for (const [id, name, step] of [
      ["comms_inbound_secret", "COMMS_INBOUND_WEBHOOK_SECRET", 15],
      ["comms_captcha_secret", "COMMS_CAPTCHA_SECRET", 16],
      ["comms_captcha_site_key", "COMMS_CAPTCHA_SITE_KEY", 16],
    ] as const) {
      expect(r[id]).toMatchObject({ status: "missing", items: [name], step });
    }
    expect(r.comms_reply_address.step).toBe(15);
  });
  it("treats absent comms input as missing, never ready", () => {
    const { commsEnv: _c, ...rest } = ready;
    expect(launchReady(launchReadiness(rest))).toBe(false);
  });
  it("needs two active safeguarding officers, so one covers for the other", () => {
    expect(byId(ready).safeguarding_officer).toMatchObject({
      status: "ok",
      items: ["s***@example.org", "d***@example.org"],
      step: 17,
    });
    expect(
      byId({ ...ready, safeguardingOfficers: { active: 1, named: ["s***@example.org"] } })
        .safeguarding_officer,
    ).toMatchObject({ status: "missing", items: ["1/2", "s***@example.org"] });
    expect(
      byId({ ...ready, safeguardingOfficers: { active: 0, named: [] } }).safeguarding_officer
        .status,
    ).toBe("missing");
    expect(byId({ ...ready, safeguardingOfficers: null }).safeguarding_officer.status).toBe(
      "unknown",
    );
  });
});

describe("routes count only on a ready provider", () => {
  it("does not count a route whose provider is stopped", () => {
    const rows = byId({
      ...ready,
      providers: [{ ...ready.providers![0]!, stopped: true }, ready.providers![1]!],
    });
    expect(rows.focus_routes.status).toBe("missing");
    expect(rows.focus_routes.items).toEqual(["LK", "PK"]);
  });
  it("does not count a route whose provider keys are not set", () => {
    const rows = byId({
      ...ready,
      providers: [
        { ...ready.providers![0]!, secrets: [{ name: "CREEM_API_KEY", set: false }] },
        ready.providers![1]!,
      ],
    });
    expect(rows.focus_routes.status).toBe("missing");
    expect(rows.focus_recurring.status).toBe("missing");
  });
  it("does not count a route on an unknown or test-only provider", () => {
    const fakeRoute = { ...ready.routes![0]!, provider: "fake" };
    const rows = byId({ ...ready, routes: [fakeRoute] });
    expect(rows.focus_routes.status).toBe("missing");
  });
  it("is unknown when providers could not be read", () => {
    expect(byId({ ...ready, providers: null }).focus_routes.status).toBe("unknown");
  });
});

describe("hold rows name a pending lift request", () => {
  it("marks a held hold with a pending request", () => {
    const rows = byId({
      ...ready,
      paymentsOnHold: true,
      pendingLift: { payments: true, email: false },
    });
    expect(rows.payment_hold).toMatchObject({ status: "missing", items: ["lift_requested"] });
    expect(rows.email_hold).toMatchObject({ status: "ok", items: [] });
  });
});

describe("migrations, attestations and scheduled jobs", () => {
  // applied file by file, the schema changes and its version does not: the step then waits for a version that never comes
  it("both runbooks apply a release with the one bundle that records the version they ask for", () => {
    const launch = readFileSync("docs/launch-runbook.ar.md", "utf8");
    const at = launch.indexOf("### إصدارٌ يحمل هجرات المال");
    const step = launch.slice(at, launch.indexOf("\n## 24.", at));
    const other = readFileSync("docs/runbook.ar.md", "utf8");
    const apply = / {3}FROM=[\s\S]*?bundle-after-\$FROM\.sql"\n/.exec(step)![0];
    expect(apply).toContain('scripts/release-bundle.sh "$FROM"');
    expect(other).toContain(apply.trimEnd());
    expect(step).toContain(`يعيد هذا \`${LATEST_MIGRATION}\``);
    for (const doc of [step, other]) expect(doc).not.toMatch(/psql -1/);
    // the hourly run is called by its own path and secret name
    expect(step).toContain('"$PUBLIC_BASE_URL/api/payments/reconcile"');
    expect(step).toContain("Bearer $LOVABLE_CRON_SECRET");
  });

  it("LATEST_MIGRATION is the newest migration file in the repository", () => {
    const newest = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.slice(0, 14))
      .sort()
      .at(-1);
    expect(LATEST_MIGRATION).toBe(newest);
  });
  it("a database behind the build is missing, an unreadable version is unknown", () => {
    expect(byId({ ...ready, schemaVersion: "20261101000000" }).migrations_applied.status).toBe(
      "missing",
    );
    expect(byId({ ...ready, schemaVersion: null }).migrations_applied.status).toBe("unknown");
  });
  it("an attestation shows who and when; a revoked or absent one is missing", () => {
    const r = byId({
      ...ready,
      attestations: [{ item: "smtp", state: "revoked" }],
    });
    expect(byId(ready).smtp).toMatchObject({
      status: "ok",
      items: ["a***@example.org", "2026-12-01"],
    });
    expect(r.smtp.status).toBe("missing");
    expect(r.otp_template.status).toBe("missing");
    expect(byId({ ...ready, attestations: null }).photo_consent.status).toBe("unknown");
  });
  it("an old restore drill makes backups missing", () => {
    const att = ready.attestations!.map((a) =>
      a.item === "backup_pitr" ? { ...a, drill_on: "2026-06-01" } : a,
    );
    expect(byId({ ...ready, attestations: att }).backup_pitr.status).toBe("missing");
  });
  it("names missing scheduler env vars and fails stale or never run jobs", () => {
    const r = byId({
      ...ready,
      opsEnv: { LOVABLE_CRON_SECRET: false, HEARTBEAT_URL_OPS: true },
      jobAges: [
        { job: "dispatch", age_minutes: 90 },
        { job: "ops", age_minutes: null },
      ],
    });
    expect(r.cron_secret.status).toBe("missing");
    expect(r.heartbeats.items).not.toContain("HEARTBEAT_URL_OPS");
    expect(r.heartbeats.items).toContain("HEARTBEAT_URL_SECURITY");
    expect(r.error_reporter.status).toBe("missing");
    expect(r.job_dispatch.status).toBe("missing");
    expect(r.job_ops).toMatchObject({ status: "missing", items: ["never"] });
    expect(byId({ ...ready, jobAges: null }).job_reconcile.status).toBe("unknown");
  });
});
