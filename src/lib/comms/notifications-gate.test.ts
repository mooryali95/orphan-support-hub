import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * بوابة واحدة: لا كتابة في notifications إلا عبر notify أو cc_enqueue، أو مسارات
 * الضيف المسماة صراحة (لها حدودها). القاعدة يثبّتها contact-center-gate-verification.sql
 * على الدوال الحية؛ وهذا يثبّت المصدر: الكود والهجرات الجديدة.
 */
const INSERT_SQL = /insert\s+into\s+(public\.)?notifications\b/i;

// هجرات سبقت البوابة أو عرّفت مساراتها المسموحة. لا يُضاف إليها شيء.
const ALLOWED_MIGRATIONS = new Set([
  "20260825100000_phase4_impact_loop.sql",
  "20260827101314_c33cba26-a35e-4456-ae07-d5c6f1fd8aad.sql",
  "20260828110000_notification_prefs_and_unsubscribe.sql",
  "20261211100000_guest_supports.sql",
  "20261212100000_guest_reminders.sql",
  "20261219100000_guest_monthly_child.sql",
  "20261220100000_guest_claim_cross_email.sql",
  "20261222130000_guest_refund_visibility.sql",
  "20261222140000_guest_reminder_one_per_run.sql",
  "20261223103000_contact_center_send_gate.sql",
  // يعيد تعريف cc_enqueue نفسها (البوابة) ليقبل عنوان العميل المحتمل؛ لا كاتب جديد.
  "20261224103000_contact_center_inbox_ui.sql",
]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("single send gate", () => {
  it("no migration writes notifications outside the gate", () => {
    const offenders = readdirSync("supabase/migrations").filter(
      (f) =>
        !ALLOWED_MIGRATIONS.has(f) &&
        INSERT_SQL.test(readFileSync(join("supabase/migrations", f), "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("no app or script code inserts into notifications directly", () => {
    const files = [...walk("src"), ...walk("scripts")].filter(
      (f) => /\.(ts|tsx|mjs|js)$/.test(f) && !/\.test\.tsx?$/.test(f),
    );
    const offenders = files.filter((f) => {
      const s = readFileSync(f, "utf8");
      return (
        /from\(\s*["']notifications["']\s*\)\s*\.\s*(insert|upsert)/.test(s) || INSERT_SQL.test(s)
      );
    });
    expect(offenders).toEqual([]);
  });
});
