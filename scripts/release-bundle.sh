#!/usr/bin/env bash
# يبني ملف نشرٍ واحداً من الهجرات التي لم تُطبَّق بعد.
#
#   scripts/release-bundle.sh 20260904100000      # كل ما بعد هذا الرقم
#
# الرقم = آخر version أظهره supabase/release/00-check-applied.sql.
# الناتج supabase/release/bundle-<from>.sql: معاملةٌ واحدة، كلّها أو لا شيء،
# وكل هجرة تُسجَّل في schema_migrations كي لا تُعاد.
#
# لا يحمل الملف أوامر psql (مثل `\set ON_ERROR_STOP on`): محرّر SQL في
# Lovable Cloud يُرسل النصّ إلى PostgreSQL كما هو فيرفضه من سطره الأول.
# والذرّية لا تحتاجها: خطأٌ داخل BEGIN يُبطل ما بعده ويصير COMMIT تراجعاً.
# ومن psql: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <الملف>
set -euo pipefail
since="${1:?مرّر آخر version مطبّق}"
out="supabase/release/bundle-after-${since}.sql"

{
  echo "-- ملف نشر كهاتين — كل الهجرات بعد ${since}"
  echo "-- يُولَّد آلياً؛ لا تعدّله يدوياً. أُنشئ: $(date -u +%Y-%m-%dT%H:%MZ)"
  echo "BEGIN;"
  prev=""
  for f in $(ls supabase/migrations/*.sql | sort); do
    v=$(basename "$f" | cut -d_ -f1)
    [[ "$v" > "$since" ]] || continue
    name=$(basename "$f" .sql | cut -d_ -f2-)
    echo ""
    echo "-- >>> migration ${v} ${name}"
    # الزوج الذي يحمل رقماً واحداً (docs/audit/migration-versions.ar.md): الجدول لا يقبل الرقم مرّتين،
    # فيُطبَّق الثاني ويُضاف اسمه إلى سطر الأوّل.
    if [[ "$v" == "$prev" ]]; then
      cat "$f"
      echo ""
      echo "UPDATE supabase_migrations.schema_migrations SET name = name || '+${name}' WHERE version = '${v}';"
      continue
    fi
    prev="$v"
    # هجرةٌ مسجّلة سلفاً توقف النشر بدل أن تُطبَّق مرتين.
    echo "DO \$guard\$ BEGIN"
    echo "  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '${v}') THEN"
    echo "    RAISE EXCEPTION 'الهجرة ${v} مطبّقة سلفاً — أعد التوليد برقمٍ أحدث';"
    echo "  END IF;"
    echo "END \$guard\$;"
    cat "$f"
    echo ""
    echo "INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('${v}', '${name}');"
  done
  echo ""
  echo "COMMIT;"
} > "$out"

echo "✓ ${out} ($(grep -c "^-- >>> migration" "$out") هجرة)"
