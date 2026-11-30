#!/usr/bin/env bash
# يفشل إذا تشاركت هجرتان رقم إصدار واحداً (البادئة الرقمية قبل «_»).
# الزوج 20261123200000 مطبَّق سابقاً ولا يُعاد تسميته؛ موثَّق في
# docs/audit/migration-versions.ar.md ومستثنى هنا وحده.
set -euo pipefail
cd "$(dirname "$0")/.."
ALLOWED="20261123200000"
dups=$(ls supabase/migrations/*.sql | xargs -n1 basename | cut -d_ -f1 | sort | uniq -d)
bad=0
for v in $dups; do
  if [ "$v" = "$ALLOWED" ] && [ "$(ls supabase/migrations/${v}_*.sql | wc -l)" -eq 2 ]; then
    continue
  fi
  echo "رقم إصدار مكرّر في الهجرات: $v" >&2
  ls supabase/migrations/${v}_*.sql >&2
  bad=1
done
exit $bad
