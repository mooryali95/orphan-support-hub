#!/usr/bin/env bash
# تشغيل مجموعات فحص RLS على قاعدة نظيفة.
#
#   scripts/db-test.sh                 # يستخدم DATABASE_URL أو الافتراضي المحلي
#   DATABASE_URL=postgres://… scripts/db-test.sh
#
# يطبّق المحاكاة ثم كل الهجرات بترتيب المستودع، ثم ينفّذ سيناريوهات الاستغلال.
# يفشل عند أول خطأ، فصلاحيته كبوابة دمج مضمونة.
set -euo pipefail

DB="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
PSQL=(psql "$DB" -v ON_ERROR_STOP=1 --quiet --no-psqlrc)

echo "▸ فحص تفرّد أرقام الهجرات"
./scripts/check-migration-versions.sh

echo "▸ محاكاة بيئة Supabase"
"${PSQL[@]}" -f supabase/tests/harness.sql

echo "▸ تطبيق الهجرات بترتيب المستودع"
for f in $(ls supabase/migrations/*.sql | sort); do
  printf '  %s\n' "$(basename "$f")"
  # DROP ... IF EXISTS تُصدر NOTICE على قاعدة نظيفة؛ ضجيج لا قيمة له هنا
  "${PSQL[@]}" --set=client_min_messages=warning -f "$f"
done

# الهجرات لا تُعيد الترتيب بنفسها، فاكتشاف اعتماد سابق على لاحق يحتاج قاعدة
# نظيفة — وهذا ما يفعله هذا السكربت في كل تشغيل.

fail=0
# DB_TEST_ONLY_E2E=1: الهجرات ثم رحلة الدفع التجريبية وسباق التحويل وحدهما (مهمّة CI التي تملك node_modules).
if [ "${DB_TEST_ONLY_E2E:-0}" = 1 ]; then
  echo "▸ رحلة الدفع بالمزوّد التجريبي (scripts/e2e-fake-pay.ts)"
  DATABASE_URL="$DB" npx tsx scripts/e2e-fake-pay.ts
  echo "▸ أسماء دوالّ القاعدة ومُعاملاتها في src (scripts/check-rpc-names.mjs)"
  DATABASE_URL="$DB" node scripts/check-rpc-names.mjs
  echo "▸ سباق تحويل جهة الرعاية باتّصالين (scripts/e2e-transfer-race.ts)"
  DATABASE_URL="$DB" npx tsx scripts/e2e-transfer-race.ts
  exit $?
fi
# DB_TEST_SEEDS="من عدد": الهجرات ثم التتابعات العشوائية وحدها (حفظ المال، والكافل الواحد)، على مدىً أوسع ممّا في
# كلّ دمج (money-seeds.yml). ومئةُ بذرةٍ في الجلسة: ذاكرتها تكبر.
if [ -n "${DB_TEST_SEEDS:-}" ]; then
  read -r first count <<<"$DB_TEST_SEEDS"
  for ((at = first; at < first + count; at += 100)); do
    n=$((first + count - at < 100 ? first + count - at : 100))
    for suite in money-conservation child-places; do
      echo "▸ $suite: البذور $at إلى $((at + n - 1))"
      if ! out=$("${PSQL[@]}" -v first="$at" -v seeds="$n" -f "supabase/tests/$suite-verification.sql" 2>&1); then
        printf '%s\n' "$out" | grep -A40 -m1 -E 'FAIL|ERROR|البذرة' | cut -c1-2000 | sed 's/^/  ✗ /'
        fail=1
      fi
    done
  done
  exit "$fail"
fi
for suite in supabase/tests/phase0-verification.sql \
              supabase/tests/founder-admin-verification.sql \
              supabase/tests/payments-verification.sql \
              supabase/tests/phase2-verification.sql \
              supabase/tests/phase4-verification.sql \
              supabase/tests/phase7-verification.sql \
              supabase/tests/m5-verification.sql \
              supabase/tests/notification-prefs-verification.sql \
              supabase/tests/qualification-verification.sql \
              supabase/tests/email-outbox-verification.sql \
              supabase/tests/matching-verification.sql \
              supabase/tests/protection-verification.sql \
              supabase/tests/integration-verification.sql \
              supabase/tests/profile-verification.sql \
              supabase/tests/scopes-verification.sql \
              supabase/tests/mirror-verification.sql \
              supabase/tests/offices-verification.sql \
              supabase/tests/catalog-verification.sql \
              supabase/tests/ledger-verification.sql \
              supabase/tests/transfer-readers-verification.sql \
              supabase/tests/sponsorship-balance-verification.sql \
              supabase/tests/transfer-settings-verification.sql \
              supabase/tests/transfer-batches-verification.sql \
              supabase/tests/transfer-handover-verification.sql \
              supabase/tests/transfer-alerts-verification.sql \
              supabase/tests/transfer-review-verification.sql \
              supabase/tests/transfer-screens-verification.sql \
              supabase/tests/transfer-names-verification.sql \
              supabase/tests/transfer-evidence-verification.sql \
              supabase/tests/transfer-facts-verification.sql \
              supabase/tests/transfer-endings-verification.sql \
              supabase/tests/transfer-charge-stop-verification.sql \
              supabase/tests/money-places-verification.sql \
              supabase/tests/money-conservation-verification.sql \
              supabase/tests/one-funder-verification.sql \
              supabase/tests/child-places-verification.sql \
              supabase/tests/child-places-perf-verification.sql \
              supabase/tests/owner-summary-verification.sql \
              supabase/tests/sponsorship-amounts-verification.sql \
              supabase/tests/impact-report-months-verification.sql \
              supabase/tests/scoped-verification.sql \
              supabase/tests/feed-verification.sql \
              supabase/tests/inbox-verification.sql \
              supabase/tests/field-verification.sql \
              supabase/tests/donors-verification.sql \
              supabase/tests/admin-console-verification.sql \
              supabase/tests/mirror-sync-verification.sql \
              supabase/tests/golden-record-verification.sql \
              supabase/tests/golden-integrity-verification.sql \
              supabase/tests/country-staff-verification.sql \
              supabase/tests/golden-gate-verification.sql \
              supabase/tests/country-work-verification.sql \
              supabase/tests/sso-verification.sql \
              supabase/tests/security-hardening-verification.sql \
              supabase/tests/security-pass2-verification.sql \
              supabase/tests/trust-center-verification.sql \
              supabase/tests/trust-snapshots-verification.sql \
              supabase/tests/guardian-verification.sql \
              supabase/tests/geo-verification.sql \
              supabase/tests/geo-layers-verification.sql \
              supabase/tests/pledge-currency-verification.sql \
              supabase/tests/office-onboarding-verification.sql \
              supabase/tests/integrity-verification.sql \
              supabase/tests/receipts-verification.sql \
              supabase/tests/invoices-verification.sql \
              supabase/tests/sponsor-qualification-verification.sql \
              supabase/tests/ops-health-verification.sql \
              supabase/tests/journey-e2e-verification.sql \
              supabase/tests/ui-i18n-verification.sql \
              supabase/tests/audit-path-verification.sql \
              supabase/tests/profile-trust-verification.sql \
              supabase/tests/child-exposure-verification.sql \
              supabase/tests/reconcile-drizzle-verification.sql \
              supabase/tests/grants-verification.sql \
              supabase/tests/trust-accountability-verification.sql \
              supabase/tests/cohort-perf-verification.sql \
              supabase/tests/review-fixes-verification.sql \
              supabase/tests/care-org-onboarding-verification.sql \
              supabase/tests/intake-drafts-verification.sql \
              supabase/tests/admin-ops-verification.sql \
              supabase/tests/workspace-relations-verification.sql \
              supabase/tests/sponsorship-lifecycle-verification.sql \
              supabase/tests/child-exit-verification.sql \
              supabase/tests/currency-totals-verification.sql \
              supabase/tests/ops-hardening-verification.sql \
              supabase/tests/unified-currency-verification.sql \
              supabase/tests/admin-support-summary-verification.sql \
              supabase/tests/data-building-verification.sql \
              supabase/tests/operating-link-verification.sql \
              supabase/tests/child-updates-verification.sql \
              supabase/tests/child-updates-retention-verification.sql \
              supabase/tests/admin-pass2-verification.sql \
              supabase/tests/governance-verification.sql \
              supabase/tests/today-strip-verification.sql \
              supabase/tests/security-pass3-verification.sql \
              supabase/tests/staff-mfa-grace-verification.sql \
              supabase/tests/staff-mfa-grace-end-verification.sql \
              supabase/tests/retention-purge-verification.sql \
              supabase/tests/safeguarding-verification.sql \
              supabase/tests/guest-checkout-verification.sql \
              supabase/tests/guest-reminders-verification.sql \
              supabase/tests/guest-monthly-child-verification.sql \
              supabase/tests/guest-claim-cross-verification.sql \
              supabase/tests/guest-refund-notice-verification.sql \
              supabase/tests/account-support-checkout-verification.sql \
              supabase/tests/payment-routing-verification.sql \
              supabase/tests/payment-routing-enforcement-verification.sql \
              supabase/tests/payer-display-currency-verification.sql \
              supabase/tests/guest-reminder-origin-verification.sql \
              supabase/tests/platform-hold-control-verification.sql \
              supabase/tests/admin-guest-views-verification.sql \
              supabase/tests/admin-ops-tools-verification.sql \
              supabase/tests/contact-center-identity-verification.sql \
              supabase/tests/contact-center-consent-verification.sql \
              supabase/tests/contact-center-gate-verification.sql \
              supabase/tests/contact-center-admin-verification.sql \
              supabase/tests/contact-center-intake-verification.sql \
              supabase/tests/contact-center-tickets-verification.sql \
              supabase/tests/contact-center-inbox-ui-verification.sql \
              supabase/tests/contact-center-segments-verification.sql \
              supabase/tests/contact-center-templates-verification.sql \
              supabase/tests/contact-center-campaigns-verification.sql \
              supabase/tests/contact-center-journeys-verification.sql \
              supabase/tests/contact-center-analytics-rights-verification.sql \
              supabase/tests/launch-gaps-verification.sql \
              supabase/tests/child-access-log-verification.sql \
              supabase/tests/child-profile-access-verification.sql \
              supabase/tests/fund-levels-verification.sql \
              supabase/tests/fund-allocation-review-verification.sql \
              supabase/tests/fund-allocation-import-verification.sql \
              supabase/tests/country-children-verification.sql \
              supabase/tests/contact-center-polish-1-verification.sql \
              supabase/tests/registered-refunds-verification.sql \
              supabase/tests/launch-attest-verification.sql \
              supabase/tests/registered-refund-notice-verification.sql \
              supabase/tests/retention-schedule-verification.sql \
              supabase/tests/refund-ledger-verification.sql \
              supabase/tests/staff-mfa-readiness-verification.sql \
              supabase/tests/country-consistency-verification.sql \
              supabase/tests/provider-payment-refs-verification.sql \
              supabase/tests/sponsorship-billing-verification.sql \
              supabase/tests/provider-event-order-verification.sql \
              supabase/tests/late-events-verification.sql \
              supabase/tests/gift-dedications-verification.sql \
              supabase/tests/stable-lists-verification.sql \
              supabase/tests/quiet-holds-verification.sql \
              supabase/tests/silence-verification.sql \
              supabase/tests/notice-texts-verification.sql \
              supabase/tests/silence-sweep-verification.sql \
              supabase/tests/protection-traces-verification.sql \
              supabase/tests/notices-no-child-name-verification.sql; do
  echo "▸ $(basename "$suite")"
  # ROLLBACK في نهاية كل مجموعة، فلا تتسرّب حالة بينها.
  if out=$("${PSQL[@]}" -f "$suite" 2>&1); then
    printf '%s\n' "$out" | grep -E 'NOTICE: *(PASS|──)' | sed 's/^NOTICE: */  /' || true
    printf '  ✓ %s فحصاً\n' "$(printf '%s\n' "$out" | grep -c 'NOTICE: *PASS' || true)"
  else
    printf '%s\n' "$out" | grep -E 'FAIL|ERROR' | head -5 | sed 's/^/  ✗ /'
    fail=1
  fi
done

# رحلة الدفع التجريبية حين تتوفّر الحزم (محلياً)؛ في CI لها مهمّتها (DB_TEST_ONLY_E2E).
if [ -x node_modules/.bin/tsx ]; then
  # حالة الخروج من tsx نفسها، لا من مرشّح العرض.
  e2e_out=$(mktemp)
  for script in scripts/e2e-fake-pay.ts scripts/e2e-transfer-race.ts; do
    echo "▸ رحلةٌ على القاعدة ($script)"
    if ! DATABASE_URL="$DB" npx tsx "$script" >"$e2e_out" 2>&1; then fail=1; fi
    grep -E 'PASS|FAIL|✓|✗|Error' "$e2e_out" || true
  done
  rm -f "$e2e_out"
  echo "▸ أسماء دوالّ القاعدة ومُعاملاتها في src (scripts/check-rpc-names.mjs)"
  DATABASE_URL="$DB" node scripts/check-rpc-names.mjs || fail=1
fi

# ARC-01: types.ts مولَّدٌ من البثّ؛ ما يذكره ولا تُنشئه السلسلة انجراف.
echo "▸ انجراف المخطط (types.ts و drizzle/ مقابل السلسلة)"
DATABASE_URL="$DB" scripts/check-types-drift.sh || fail=1

exit "$fail"
