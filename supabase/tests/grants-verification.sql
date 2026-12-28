-- =====================================================================
-- الصلاحيات كما على البثّ — إثبات (DB-04 + DB-09)
-- ---------------------------------------------------------------------
-- قاعدة Supabase تمنح anon وauthenticated كلَّ شيء على أيّ جدولٍ أو
-- تسلسلٍ أو دالّةٍ تُنشأ في public. والمحاكاة (harness.sql) صارت تحمل
-- الصلاحيات الافتراضية نفسها، فما يمرّ هنا يمرّ هناك.
--
-- الفحص يقيس **الصلاحية** لا السياسة: سياسةٌ `FOR ALL` تسمح بالحذف،
-- فلا يحجبه إلا غيابُ المنح. وهذا بالضبط ما كان البثّ يفتقده.
-- =====================================================================

\set ON_ERROR_STOP on
BEGIN;

-- الفحص لا يقيس شيئاً إن لم تحمل المحاكاة الصلاحيات الافتراضية.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_default_acl d
      JOIN pg_namespace n ON n.oid = d.defaclnamespace
     WHERE n.nspname = 'public' AND d.defaclobjtype = 'r'
       AND d.defaclacl::text LIKE '%anon=%') THEN
    RAISE EXCEPTION 'FAIL — المحاكاة بلا صلاحيات Supabase الافتراضية: الفحص لا يقيس البثّ';
  END IF;
  RAISE NOTICE 'PASS — المحاكاة تحمل صلاحيات Supabase الافتراضية على public';
END $$;

-- لا TRUNCATE ولا REFERENCES ولا TRIGGER لأحدٍ من العموم على أيّ جدول.
DO $$
DECLARE _bad TEXT;
BEGIN
  SELECT string_agg(format('%s:%s:%s', c.relname, r.rol, p.priv), ', ')
    INTO _bad
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
   CROSS JOIN unnest(ARRAY['anon', 'authenticated']) r(rol)
   CROSS JOIN unnest(ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER']) p(priv)
   WHERE c.relkind IN ('r', 'p')
     AND has_table_privilege(r.rol, c.oid, p.priv);
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — صلاحياتٌ لم تقصدها الهجرات: %', left(_bad, 400);
  END IF;
  RAISE NOTICE 'PASS — DB-09: لا TRUNCATE ولا REFERENCES ولا TRIGGER للعموم';
END $$;

-- الزائر لا يكتب في أيّ جدول.
DO $$
DECLARE _bad TEXT;
BEGIN
  SELECT string_agg(format('%s:%s', c.relname, p.priv), ', ')
    INTO _bad
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
   CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) p(priv)
   WHERE c.relkind IN ('r', 'p')
     AND (has_table_privilege('anon', c.oid, p.priv)
          OR (p.priv <> 'DELETE' AND has_any_column_privilege('anon', c.oid, p.priv)));
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — الزائر يكتب: %', left(_bad, 400);
  END IF;
  RAISE NOTICE 'PASS — DB-09: الزائر لا يملك كتابةً على أيّ جدول';
END $$;

-- والمسجَّل لا يحذف إلا حيث قصدت الهجرات (سياسات الإدارة والمكاتب والاحتياج).
DO $$
DECLARE _bad TEXT;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
    INTO _bad
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
   WHERE c.relkind IN ('r', 'p')
     AND has_table_privilege('authenticated', c.oid, 'DELETE')
     AND c.relname NOT IN ('countries', 'institution_kinds', 'office_members',
                           'office_roles', 'offices', 'orphan_needs');
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — المسجَّل يحذف من: %', left(_bad, 400);
  END IF;
  RAISE NOTICE 'PASS — DB-04: المسجَّل لا يحذف إلا من الجداول الستّة المقصودة';
END $$;

-- الاستغلال نفسه: مالك الجهة يحذف تسجيلاً مموَّلاً وهوية الطفل.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('db400000-0000-4000-8000-000000000002', 'g-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('db400000-0000-4000-8000-00000000000a',
        'db400000-0000-4000-8000-000000000002', 'جهة الصلاحيات', 'approved');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, monthly_need, status)
VALUES ('db400000-0000-4000-8000-00000000000b', 'GR-1', 'طفل . ص',
        'db400000-0000-4000-8000-00000000000a', 'db400000-0000-4000-8000-000000000002',
        100, 'approved');
INSERT INTO public.orphan_private (orphan_id, full_name, national_id)
VALUES ('db400000-0000-4000-8000-00000000000b', 'Real Name', 'NID-9');

DO $$
DECLARE _t TEXT; _blocked INTEGER := 0;
BEGIN
  FOREACH _t IN ARRAY ARRAY['orphan_private', 'program_enrollments', 'enrollment_roles',
                            'progress_reports', 'orphan_documents', 'sponsorships'] LOOP
    BEGIN
      SET LOCAL ROLE authenticated;
      PERFORM set_config('request.jwt.claims',
        '{"sub":"db400000-0000-4000-8000-000000000002","role":"authenticated"}', true);
      EXECUTE format('DELETE FROM public.%I', _t);
      RESET ROLE;
      RAISE EXCEPTION 'FAIL — مالك الجهة يحذف من %', _t;
    EXCEPTION WHEN insufficient_privilege THEN
      RESET ROLE;
      _blocked := _blocked + 1;
    END;
  END LOOP;
  IF (SELECT count(*) FROM public.orphan_private
       WHERE orphan_id = 'db400000-0000-4000-8000-00000000000b') <> 1 THEN
    RAISE EXCEPTION 'FAIL — حُذفت هوية الطفل';
  END IF;
  RAISE NOTICE 'PASS — DB-04: مالك الجهة لا يحذف الهوية ولا التسجيل ولا الأدوار ولا التقارير (% جداول)', _blocked;
END $$;

-- رقم الفاتورة لا يُحرق من الخارج، وتسلسلاته مغلقة.
DO $$
BEGIN
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM public.next_invoice_no(now());
    RESET ROLE;
    RAISE EXCEPTION 'FAIL — الزائر يحرق أرقام الفواتير';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM nextval('public.invoice_seq');
    RESET ROLE;
    RAISE EXCEPTION 'FAIL — المسجَّل يستهلك تسلسل الفواتير';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
  RAISE NOTICE 'PASS — DB-09: next_invoice_no وتسلسلها مغلقان على العموم';
END $$;

DO $$
DECLARE _bad TEXT;
BEGIN
  SELECT string_agg(format('%s:%s', c.relname, r.rol), ', ')
    INTO _bad
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
   CROSS JOIN unnest(ARRAY['anon', 'authenticated']) r(rol)
   WHERE c.relkind = 'S'
     AND (has_sequence_privilege(r.rol, c.oid, 'UPDATE')
          OR has_sequence_privilege(r.rol, c.oid, 'SELECT')
          OR (has_sequence_privilege(r.rol, c.oid, 'USAGE')
              AND NOT (r.rol = 'authenticated' AND c.relname = 'orphan_code_seq')));
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — تسلسلاتٌ مفتوحة: %', _bad;
  END IF;
  RAISE NOTICE 'PASS — DB-09: التسلسلات مغلقة إلا رمز الملفّ للمسجَّل (يستهلكه start_orphan_draft)';
END $$;

-- جداول live-part4 السبعة عشر: لا شيء للزائر في الجهات المانحة والمكاتب والتعهّدات.
DO $$
DECLARE _t TEXT; _bad TEXT := '';
BEGIN
  FOREACH _t IN ARRAY ARRAY['donor_entities', 'donor_members', 'office_members', 'office_reports',
                            'support_pledges', 'pledge_deliveries', 'guardian_e_consents',
                            'mirror_sync_state', 'mirror_groups', 'orphan_trait_scores'] LOOP
    IF has_table_privilege('anon', ('public.' || _t)::regclass,
                           'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_any_column_privilege('anon', ('public.' || _t)::regclass, 'SELECT,INSERT,UPDATE') THEN
      _bad := _bad || _t || ' ';
    END IF;
  END LOOP;
  IF _bad <> '' THEN
    RAISE EXCEPTION 'FAIL — الزائر يملك صلاحيةً على: %', _bad;
  END IF;
  IF has_table_privilege('authenticated', 'public.donor_entities', 'INSERT,DELETE')
     OR has_table_privilege('authenticated', 'public.support_pledges', 'INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'FAIL — المسجَّل يكتب مباشرةً في الجهات المانحة أو التعهّدات';
  END IF;
  RAISE NOTICE 'PASS — DB-09: منح live-part4 صار هجرة — الزائر بلا صلاحية على جداول الإصدار';
END $$;

-- والدوالّ: ما قصدته الهجرات للمسجَّل وحده لا يصل الزائر عبر المنح الافتراضي.
DO $$
DECLARE _f TEXT; _bad TEXT := '';
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'public.owns_org(uuid)', 'public.can_manage_orphan(uuid)', 'public.sponsors_orphan(uuid)',
    'public.can_view_orphan_detail(uuid)', 'public.my_orphan_scopes(uuid)',
    'public.request_orphan_access(uuid,text)', 'public.org_orphans()',
    'public.orphan_progress_reports(uuid)'] LOOP
    IF has_function_privilege('anon', _f::regprocedure, 'EXECUTE') THEN
      _bad := _bad || _f || ' ';
    END IF;
  END LOOP;
  IF _bad <> '' THEN
    RAISE EXCEPTION 'FAIL — الزائر ينفّذ دوالّ المسجَّلين: %', _bad;
  END IF;
  -- وما قُصد للعموم يبقى لهم: الدليل والخارطة لا يُغلقان.
  IF NOT has_function_privilege('anon', 'public.geo_stats()', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.orphan_view(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — أُغلق ما قُصد للزائر (الخارطة أو صفحة الطفل)';
  END IF;
  RAISE NOTICE 'PASS — DB-09: دوالّ المسجَّلين مغلقةٌ على الزائر، ودوالّ الدليل مفتوحة';
END $$;

-- =====================================================================
-- لقطة التصنيف — كلّ كائنٍ جديد يفشل هنا حتى يُصنَّف (مراجعة المرحلة صفر)
-- ---------------------------------------------------------------------
-- الفحوص أعلاه تلتقط أنماطاً بعينها (TRUNCATE، كتابة الزائر، الحذف،
-- التسلسلات) وقائمةً ثابتة من الدوالّ. فدالّةٌ `SECURITY DEFINER` جديدة
-- يُبقيها المنح الافتراضي مفتوحةً للزائر، أو جدولٌ جديد يُبقي SELECT/
-- INSERT/UPDATE للعموم معتمداً على RLS وحدها، كانا يمرّان. واللقطتان هنا
-- تُغلقان ذلك: أيّ فرقٍ — زيادةً أو نقصاً — يفشل ويُسمّى، فتُصنِّف الهجرة
-- الجديدة كائنها صراحةً (بالسحب والمنح)، ثم تُحدَّث اللقطة في المراجعة نفسها.
-- =====================================================================

-- دوالّ DEFINER التي ينفّذها الزائر — كلٌّ منها مقصودٌ له.
DO $$
DECLARE _allowed TEXT[] := ARRAY[
    -- ما يقرؤه الزائر: الدليل والخارطة والصفحة والكتالوج والترجمة
    'enrollment_supervisor_standing(uuid)',
    'child_offer(uuid,text)', -- ما بقي من حاجة طفلٍ منشور وهل يحجزه أحد (بلا من ولا لماذا، ولا يتغيّر بتجميدٍ ولا بحجز مال)
    'geo_stats()',
    'list_orphan_cards(text,text,text,text,text,text,boolean,text,text,integer,integer,uuid)',
    'orphan_filter_options()',
    'orphan_funding_state(uuid)',
    'orphan_program_plan(uuid)',
    'orphan_qualification(uuid)',
    'orphan_view(uuid)',
    'public_operating_links()', -- مجاميع الدول المتّصلة بالتشغيل لمنصة الرؤية (بلا صفوف)
    'public_focus_countries()', -- رموز الدول الأساسية للوضع الحقيقي (بلا أعداد)
    'public_checkout_options(text)', -- طرق الدفع المنشورة لدولة الكافل (بلا أسرار ولا حساب)
    'public_sponsorship_amount(text)', -- مبلغ الكفالة الشهري الساري لدولة الطفل وإلا DEFAULT (بلا كاتب ولا سجلّ)
    'public_fx_quote(text,text)', -- أحدث سعر صرفٍ للزوج فقط لعرض المقابل بعملة بلد الكافل (بلا مصدر ولا كاتب)
    'public_fund_offices(text)', -- مكاتب الندوة النشطة الحقيقية في دولة: المعرّف والاسم لاختيار المستوى
    'public_offices_map()', -- مكاتب الندوة على الخريطة: الاسم والدولة والمدينة والفئة ووسم التجريبي (بلا أعضاء)
    'public_ui_locales()',
    'public_verification(uuid)', -- شارة الكافل: درجةٌ من ثلاث وشهر آخر تحقّق لملفٍّ منشور (بلا حقول ولا أسباب)
    'published_regions()',
    'published_ui_messages(text)',
    'sponsorship_pay_options(uuid)', -- عملات الدفع لملفٍّ منشور وسعرها المعروض (بلا بيانات طفل)
    'suggest_orphans_for_amount(numeric,uuid,integer)',
    'support_catalog(text)',
    'trait_model(text)',
    'transfer_support_open(uuid)', -- هل يُقبل مالٌ جديد لهذا الطفل حيث يُرسَل: نعم أو لا بلا سبب
    -- دوالّ مُشغّلات: لا تُستدعى إلا مُشغّلاً، فالتنفيذ المباشر يُرفض
    'anchor_invoice()',
    'block_sponsorship_in_emergency()',
    'guard_locked_money()',
    'guard_locked_orphan()',
    'guard_locked_scores()',
    'issue_invoice()',
    'lock_on_disbursement()',
    'lock_on_pledge()',
    'lock_on_sponsorship()',
    'ui_translation_log()',
    -- مساعداتٌ تُستدعى من سياسات أو دوالّ العموم، ولا تُعيد بيانات طفل
    'brand_name()',
    'resolve_country_code(text)',
    'unlock_context_allows(uuid,text)',
    'unsubscribe_by_token(uuid)'];
  _now TEXT[]; _extra TEXT; _gone TEXT;
BEGIN
  SELECT array_agg(p.oid::regprocedure::text ORDER BY 1) INTO _now
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  SELECT string_agg(f, ', ') INTO _extra FROM unnest(_now) f WHERE f <> ALL (_allowed);
  SELECT string_agg(f, ', ') INTO _gone FROM unnest(_allowed) f WHERE f <> ALL (_now);
  IF _extra IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — دالّة DEFINER مفتوحةٌ للزائر ولم تُصنَّف: %', _extra
      USING HINT = 'اسحبها من anon (REVOKE ALL ... FROM PUBLIC, anon) أو أضفها إلى القائمة بسبب.';
  END IF;
  IF _gone IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — دالّةٌ مقصودةٌ للزائر أُغلقت أو غاب اسمها: %', _gone;
  END IF;
  RAISE NOTICE 'PASS — DB-09: دوالّ DEFINER التي ينفّذها الزائر هي المصنَّفة وحدها (% دالّة)', cardinality(_now);
END $$;

-- صلاحيات anon وauthenticated على كلّ جدولٍ في public، جدولاً وعموداً.
-- السطر: الجدول|الدور|صلاحيات الجدول|صلاحيات الأعمدة حيث لا صلاحية جدول.
-- جدولٌ لا سطر له لا يملك العموم عليه شيئاً.
DO $$
DECLARE _expected TEXT[] := ARRAY[
    'access_request_messages|authenticated|SELECT|',
    'access_scope_packages|authenticated|SELECT|',
    'admin_test_accounts|authenticated|SELECT|',
    'access_scopes|authenticated|SELECT|',
    'api_clients|authenticated|SELECT|',
    'api_import_jobs|authenticated|SELECT|',
    'audit_log|authenticated|SELECT|',
    'care_organizations|anon||SELECT(about,city,id,logo_url,name,region,status)',
    'care_organizations|authenticated|INSERT,SELECT,UPDATE|',
    'countries|anon|SELECT|',
    'countries|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'country_data_sources|authenticated|SELECT|',
    'country_staff|authenticated|SELECT|',
    'data_alerts|authenticated|SELECT|',
    'data_conflicts|authenticated|SELECT|',
    'data_retention_policy|authenticated|SELECT|',
    'desk_drafts|authenticated|SELECT|',
    'dispatch_runs|authenticated|SELECT|',
    'donor_entities|authenticated|SELECT,UPDATE|',
    'donor_members|authenticated|SELECT|',
    'enrollment_roles|authenticated|SELECT|',
    'enrollment_units|authenticated|SELECT|',
    'field_authority|authenticated|SELECT|',
    'guardian_e_consents|authenticated|SELECT|',
    'institution_kinds|anon|SELECT|',
    'institution_kinds|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'integrity_discrepancies|authenticated|SELECT|',
    -- بلا البصمتين: بصمة سطرٍ حُجب فاعله تكشفه لمن يجرّب الأسماء (20261230430000).
    'integrity_log|authenticated||SELECT(actor,at,detail,id,kind,orphan_id,source)',
    'mirror_batches|authenticated|SELECT|',
    'mirror_groups|authenticated|SELECT|',
    'mirror_sync_state|authenticated|SELECT|',
    'money_issues|authenticated|SELECT|',
    'notification_prefs|authenticated|INSERT,SELECT,UPDATE|',
    'notifications|authenticated|SELECT|UPDATE(read_at)',
    'office_members|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'office_reports|authenticated|SELECT|',
    'office_roles|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'offices|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'operating_platforms|authenticated|INSERT,SELECT,UPDATE|',
    'ops_runs|authenticated|SELECT|',
    'orphan_access_requests|authenticated|SELECT|',
    'orphan_documents|authenticated|INSERT,SELECT,UPDATE|',
    'orphan_field_history|authenticated|SELECT|',
    'orphan_field_observations|authenticated|SELECT|',
    'orphan_field_state|authenticated|SELECT|',
    'orphan_locks|authenticated|SELECT|',
    'orphan_needs|authenticated|DELETE,INSERT,SELECT,UPDATE|',
    'orphan_pending_edits|authenticated|SELECT|',
    'orphan_private|authenticated|INSERT,SELECT,UPDATE|',
    'orphan_profile_sections|authenticated|SELECT|',
    'orphan_source_links|authenticated|SELECT|',
    'orphan_trait_scores|authenticated|SELECT|',
    'orphans|anon||SELECT(code,country,country_code,created_at,currency,display_name,funded_monthly,gender,id,monthly_need,status)',
    'orphans|authenticated|INSERT,UPDATE|SELECT(approved_at,code,country,country_code,created_at,currency,display_name,funded_monthly,gender,id,monthly_need,photo_consent,rejection_code,rejection_reason,status,updated_at)',
    'payment_events|authenticated|SELECT|',
    'platform_settings|authenticated|SELECT|',
    'pledge_deliveries|authenticated|SELECT|',
    'profiles|authenticated|INSERT,SELECT,UPDATE|',
    'program_enrollments|anon|SELECT|',
    'program_enrollments|authenticated|INSERT,SELECT,UPDATE|',
    'program_units|anon|SELECT|',
    'program_units|authenticated|SELECT|',
    'programs|anon|SELECT|',
    'programs|authenticated|SELECT|',
    'progress_reports|authenticated|INSERT,SELECT,UPDATE|',
    'qualification_concepts|anon|SELECT|',
    'qualification_concepts|authenticated|SELECT|',
    'qualification_traits|anon|SELECT|',
    'qualification_traits|authenticated|SELECT|',
    'retention_purge_config|authenticated|SELECT|',
    'retention_purge_runs|authenticated|SELECT|',
    'source_link_queue|authenticated|SELECT|',
    'sponsorship_payments|authenticated|SELECT|',
    'sponsorship_refund_events|authenticated|SELECT|',
    'sponsorships|authenticated|INSERT,SELECT,UPDATE|',
    'sso_identities|authenticated|SELECT|',
    'supervisor_profiles|authenticated|SELECT|',
    'support_pledges|authenticated|SELECT|',
    'timeline_events|authenticated|SELECT|',
    'trait_assessments|authenticated|SELECT|',
    'trait_definitions|anon|SELECT|',
    'trait_definitions|authenticated|SELECT|',
    'trait_dimensions|anon|SELECT|',
    'trait_dimensions|authenticated|SELECT|',
    'trait_score_revisions|authenticated|SELECT|',
    'trust_snapshots|authenticated|SELECT|',
    'ui_locale_reviewers|authenticated|SELECT|',
    'ui_locales|authenticated|SELECT|',
    'unlock_requests|authenticated|SELECT|',
    'user_roles|authenticated|SELECT|'];
  _now TEXT[]; _extra TEXT; _gone TEXT;
BEGIN
  WITH roles AS (SELECT unnest(ARRAY['anon', 'authenticated']) AS rol),
  tbl AS (
    SELECT c.relname, r.rol,
           (SELECT string_agg(p, ',' ORDER BY p)
              FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
             WHERE has_table_privilege(r.rol, c.oid, p)) AS tpriv,
           (SELECT string_agg(x, ';' ORDER BY x) FROM (
              SELECT p || '(' || string_agg(a.attname, ',' ORDER BY a.attname) || ')' AS x
                FROM unnest(ARRAY['SELECT','INSERT','UPDATE']) p
                JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
               WHERE NOT has_table_privilege(r.rol, c.oid, p)
                 AND has_column_privilege(r.rol, c.oid, a.attname, p)
               GROUP BY p) s) AS cpriv
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     CROSS JOIN roles r
     WHERE c.relkind IN ('r', 'p')
  )
  SELECT array_agg(relname || '|' || rol || '|' || COALESCE(tpriv, '') || '|' || COALESCE(cpriv, '')
                   ORDER BY relname, rol)
    INTO _now
    FROM tbl WHERE tpriv IS NOT NULL OR cpriv IS NOT NULL;

  SELECT string_agg(x, E'\n  ') INTO _extra FROM unnest(_now) x WHERE x <> ALL (_expected);
  SELECT string_agg(x, E'\n  ') INTO _gone FROM unnest(_expected) x WHERE x <> ALL (_now);
  IF _extra IS NOT NULL OR _gone IS NOT NULL THEN
    RAISE EXCEPTION E'FAIL — صلاحيات الجداول تخالف اللقطة.\n زائدٌ أو تغيّر:\n  %\n غائب:\n  %',
      COALESCE(_extra, '—'), COALESCE(_gone, '—')
      USING HINT = 'صنِّف الجدول الجديد: REVOKE ALL ... FROM anon, authenticated ثم امنح المقصود، وحدّث اللقطة.';
  END IF;
  RAISE NOTICE 'PASS — DB-04/DB-09: صلاحيات العموم على الجداول مطابقةٌ للّقطة سطراً سطراً (% سطراً)',
    cardinality(_now);
END $$;

-- DB-10: دوالّ DEFINER التي ينفّذها المسجَّل هي هذه القائمة وحدها. دالّةٌ جديدة
-- مفتوحةٌ له تُضاف هنا بسبب (نداءٌ من العميل أو سياسة)، أو تُسحب منه.
DO $$
DECLARE _allowed TEXT[] := ARRAY[
    'admin_access_requests(text)',
    'admin_add_person(jsonb,boolean,boolean)',
    'admin_alert_resolve(uuid,text,text)',
    'admin_alerts(text,integer,jsonb)',
    'admin_api_clients()',
    'admin_apply_unlock(uuid)',
    'admin_approve_unlock(uuid)',
    'admin_approved_orgs()',
    'admin_archive_child(uuid,text,text)',
    'admin_assign_office_member(uuid,text,text)',
    'admin_audit_log(text,text,text,uuid,timestamp with time zone,timestamp with time zone,timestamp with time zone,uuid,integer)',
    'admin_conflict_reject(uuid,text)',
    'admin_conflict_resolve(uuid,text,jsonb)',
    'admin_conflicts(text,integer,jsonb)',
    'admin_conflicts_resolve_bulk(uuid[],text)',
    'admin_country_source_preview(text,text)',
    'admin_child_overview(uuid)',
    'admin_children_search(text,text,text,text,integer,integer)',
    'admin_country_source_set(text,text,text,integer)',
    'admin_data_health()',
    'admin_data_overview()',
    'admin_decision_context(text,uuid)',
    'admin_decision_inbox()',
    'admin_decision_log(uuid,text,timestamp with time zone,text,integer)',
    'admin_email_auth_overview()',
    'admin_email_auth_set(text,text,text,text)',
    'admin_enable_locale(text,text,text,text)',
    'admin_export(text)',
    'admin_find_persons(text,text,integer)',
    'admin_fx_overview()',
    'admin_golden_import(text,text,text,jsonb)',
    'admin_grant_payload(uuid)',
    'admin_group_members(uuid)',
    'admin_groups(text)',
    'admin_guest_claim_transfer_log(integer,timestamp with time zone,uuid)',
    'admin_guest_claim_transfers(integer)',
    'admin_guest_receipt_search(text)',
    'admin_guest_review_history(timestamp with time zone,integer)',
    'admin_guest_review_queue()',
    'admin_guest_review_resolve(uuid,text,text)',
    'admin_guest_unclaimed(integer)',
    'admin_hold_approve_lift(uuid,text)',
    'admin_hold_overview()',
    'admin_hold_reapply(text,text)',
    'admin_hold_request_lift(text,text)',
    'admin_hold_withdraw(uuid,text)',
    'admin_import_persons(jsonb,boolean)',
    'admin_integrity_queue()',
    'admin_launch_attest(text,text,text,date)',
    'admin_launch_attest_overview()',
    'admin_link_create_unmatched(text)',
    'admin_link_queue(text,integer,jsonb)',
    'admin_link_resolve(uuid,text,uuid)',
    'admin_list(text,text,integer,integer)',
    'admin_locale_reviewers(text)',
    'admin_mirror_status()',
    'admin_money_issue_dispute_won(uuid,text)',
    'admin_notifications_queue()',
    'admin_office_reports(text,integer)',
    'admin_offices_overview()',
    'admin_ops_job_ages()',
    'admin_orphan_freeze(uuid,text,text)', -- المدير يجمّد برمز سبب؛ والحقيقة لمسؤول الحماية وحده
    'admin_orphan_unfreeze(uuid)',
    'admin_overview()',
    'admin_payment_draft_discard(uuid)',
    'admin_payment_draft_open()',
    'admin_payment_draft_return(uuid,text)',
    'admin_payment_draft_submit(uuid)',
    'admin_payment_overview()',
    'admin_payment_provider_stop(text,boolean,text)',
    'admin_payment_publish(uuid,text)',
    'admin_payment_routes_copy(uuid,text,text[])',
    'admin_payment_routes_save(uuid,text,jsonb)',
    'admin_sponsorship_amount_draft(text,text,numeric,date,text,text)',
    'admin_sponsorship_amount_edit(uuid,numeric,date,text,text)',
    'admin_sponsorship_amount_overview()',
    'admin_sponsorship_amount_publish(uuid,text)',
    'admin_sponsorship_amount_retire(uuid,text)',
    'admin_sponsorship_amount_submit(uuid)',
    'admin_queue_counts(text)',
    'admin_records(text,text,text,integer,integer)',
    'admin_regions(text)',
    'admin_reject_unlock(uuid,text)',
    'admin_remove_group_member(uuid)',
    'admin_request_unlock(uuid,text,jsonb,text,text)',
    'admin_resolve_discrepancy(uuid,boolean,text)',
    'admin_resolve_money_issue(uuid,text)',
    'admin_retention_schedule()',
    'admin_review_office_report(uuid,boolean)',
    'admin_safeguarding_officer_decide(uuid,boolean,text)', -- مديرٌ غير الطالب وغير المعنيّ، بمستوى aal2
    'admin_safeguarding_officer_ready()',
    'admin_safeguarding_officer_set(uuid,boolean,text)',
    'admin_safeguarding_officers()',
    'admin_save_group(uuid,text,text,text,text,text)',
    'admin_save_region(uuid,text,text,text,text,boolean,integer,boolean)',
    'admin_schema_version()',
    'admin_search(text,integer)',
    'admin_security_switches(uuid)',
    'admin_seed_regions(text,jsonb)',
    'admin_set_country_emergency(text,boolean,text)',
    'admin_set_fx_max_age(integer)',
    'admin_set_fx_rate(text,text,numeric,date,text,boolean)',
    'admin_set_group_member(uuid,uuid,boolean,text,boolean)',
    'admin_set_locale_reviewer(text,text,boolean)',
    'admin_set_locale_status(text,text)',
    'admin_set_platform_org(text,uuid)',
    'admin_set_pledge_status(uuid,text,text)',
    'admin_set_source(text,text,boolean,boolean)',
    'admin_sources_overview()',
    'admin_sponsorship_dispute_won(uuid,text)',
    'admin_sso_set_disabled(boolean)',
    'admin_staff_mfa_grace_set(text,uuid,date)',
    'admin_staff_mfa_readiness()',
    'admin_supervisors()',
    'admin_support_summary(integer)',
    'admin_today_strip(text)',
    'admin_trust_aging(integer)',
    'admin_trust_decisions(text,text,timestamp with time zone,uuid,integer)',
    'admin_trust_overview()',
    'admin_trust_team()',
    'admin_trust_weekly(text)',
    'admin_update_office(uuid,text,text,text,boolean,boolean)',
    'admin_weekly_summary()',
    'amend_orphan_access(uuid,text[],text)',
    'assign_enrollment_role(uuid,text,text,text,text,text)',
    'attach_care_org_document(uuid,text,text,text,text,integer)',
    'brand_name()',
    'can_manage_orphan(uuid)',
    'can_upload_child_update(text)', -- سياسة رفع تحديثات الطفل في storage
    'can_view_child_update(text)', -- سياسة قراءة تحديثات الطفل في storage
    'can_view_orphan_photo(text)',
    'cc_analytics(text,integer)',
    'cc_attribute_catalog_list()',
    'cc_campaign_approve(uuid,text)',
    'cc_campaign_cancel(uuid,text)',
    'cc_campaign_list()',
    'cc_campaign_options()',
    'cc_campaign_pause(uuid,text)',
    'cc_campaign_preview(uuid)',
    'cc_campaign_resume(uuid,text)',
    'cc_campaign_return(uuid,text)',
    'cc_campaign_save(uuid,text,text,uuid,uuid,integer,integer,integer,numeric,numeric,timestamp with time zone)',
    'cc_campaign_submit(uuid)',
    'cc_consent_set(uuid,text,text,integer,text,text)',
    'cc_consent_text_approve(uuid)',
    'cc_consent_text_current(text,text)',
    'cc_consent_text_draft(text,text,text,text,timestamp with time zone)',
    'cc_contact_consent(uuid)',
    'cc_contact_get(uuid)',
    'cc_contact_mark_sample(uuid,boolean,text)',
    'cc_contact_reveal(uuid,text)',
    'cc_contact_sample_state(uuid)',
    'cc_contact_search(text,text,text,integer)',
    'cc_contact_tickets(uuid)',
    'cc_contact_timeline(uuid,integer)',
    'cc_dsr_erase(uuid,text,boolean)',
    'cc_dsr_export(uuid,text)',
    'cc_dsr_list(uuid)',
    'cc_is_safeguarding_officer()',
    'cc_journey_approve(uuid,text,boolean)',
    'cc_journey_list()',
    'cc_journey_return(uuid,text)',
    'cc_journey_save(text,text,text,text,jsonb)',
    'cc_journey_submit(uuid)',
    'cc_merge_decide(uuid,boolean)',
    'cc_merge_proposals_open()',
    'cc_merge_propose(uuid,uuid,text)',
    'cc_merge_undo(uuid,text)',
    'cc_note_add(uuid,text)',
    'cc_reply_send(uuid,text)',
    'cc_safeguarding_escalate(uuid,text,text,text)',
    'cc_safeguarding_erasure_settle(uuid,boolean,text)',
    'cc_saved_reply_archive(uuid)',
    'cc_saved_reply_list()',
    'cc_saved_reply_save(uuid,text,text,text,text)',
    'cc_segment_archive(uuid)',
    'cc_segment_freeze(uuid)',
    'cc_segment_list()',
    'cc_segment_preview(uuid)',
    'cc_segment_save(uuid,text,text,text,jsonb,text[])',
    'cc_service_templates_list()',
    'cc_suppression_add(text,text,text,text)',
    'cc_template_approve(uuid,text,boolean)',
    'cc_template_check(text,text,text[],text,text,text,text)',
    'cc_template_list()',
    'cc_template_return(uuid,text)',
    'cc_template_save(text,text,text,text[],text,text,text,text)',
    'cc_template_submit(uuid)',
    'cc_ticket_assign(uuid,uuid)',
    'cc_ticket_close(uuid,text)',
    'cc_ticket_flag_safeguarding(uuid,text)',
    'cc_ticket_get(uuid)',
    'cc_ticket_list(text,integer)',
    'cc_ticket_merge(uuid,uuid)',
    'cc_ticket_note(uuid,text)',
    'cc_ticket_reply(uuid,text,text)',
    'cc_ticket_set_priority(uuid,text)',
    'cc_ticket_set_status(uuid,text)',
    'certify_supervisor(uuid,text,integer,text)',
    'certify_supervisor_by_email(text,text,integer,text)',
    'child_access_summary(uuid)',
    'child_update_children(text,text)',
    'child_update_create(uuid,text,text,text,text,boolean,integer,text)',
    'child_update_queue(text,integer,jsonb)',
    'child_update_review(uuid,text,text)',
    'claim_guest_support(text)',
    'claim_guest_support_cross(text,text,boolean)',
    'confirm_manual_transfer(uuid,numeric,text,date,text,boolean,text)',
    'country_can(text,text)',
    'country_child_file(uuid)',
    'country_staff_list(text)',
    'country_staff_set(text,text,text)',
    'create_api_client(text,uuid,text[],text,text,text,text)',
    'create_api_client(text,uuid,text[],text,text,text,text,text)',
    'create_support_pledge(text,text,text,numeric,text,text,text,integer,text)',
    'decide_enrollment_role(uuid,text,integer,text)',
    'decide_orphan_access(uuid,text,text[],text,integer)',
    'desk_draft_delete(text,uuid)',
    'desk_draft_list(text)',
    'desk_draft_save(text,jsonb,uuid)',
    'desk_duplicate_hints(text,text)',
    'donor_entity_dashboard(uuid)',
    'donor_entity_pledges(uuid)',
    'donor_members_list(uuid)',
    'donor_set_member(uuid,text,text)',
    'enrollment_has_consent(uuid)', -- يناديه المُشغِّل INVOKER guard_enrollment_stage
    'enrollment_supervisor(uuid)',
    'enrollment_supervisor_standing(uuid)',
    'fx_convert(text,text,numeric)', -- يناديه المُشغِّل INVOKER guard_sponsorship_insert عند إدراج الكافل كفالته؛ سعرٌ واحد لزوجٍ بالحقول التي يكتبها في صفّه
    'geo_stats()',
    'get_orphan_intake(uuid)',
    'guardian_children_overview()',
    'guardian_consent_enrollment(uuid)',
    'guardian_orphans()',
    'guardian_set_photo_consent(uuid,text)',
    'has_orphan_scope(uuid,text)',
    'integrity_verify()',
    'is_admin()',
    'is_donor_member(uuid)',
    'list_orphan_cards(text,text,text,text,text,text,boolean,text,text,integer,integer,uuid)',
    'lookup_payment(text)',
    'moderate_sponsor_message(uuid,boolean)',
    'my_access_requests()',
    'my_care_org_kyc()',
    'my_child_updates(uuid)',
    'my_comm_prefs()',
    'my_country_access()',
    'my_donor_invitations()',
    'my_gift_dedications()',
    'my_journey_feed(integer)',
    'my_monthly_digest()',
    'my_office_report_months()',
    'my_payer_country()',
    'my_pledges()',
    'my_review_locales()',
    'my_supervised_enrollments()',
    'my_supervisor_today()',
    'my_workspaces()',
    'office_dashboard(uuid)',
    'office_open_pledges(uuid)',
    'office_permission(uuid,text)',
    'ops_health()',
    'org_incoming_pledges(uuid)',
    'org_orphans()',
    'orphan_filter_options()',
    'orphan_funding_state(uuid)',
    'orphan_group(uuid)',
    'orphan_in_my_org(uuid,uuid)', -- تناديه create_orphan_intake وsave_orphan_draft (INVOKER)
    'orphan_journey(uuid)',
    'orphan_object_is_frozen(text,text)',
    'orphan_profile(uuid)',
    'orphan_profile_completeness(uuid)',
    'orphan_program_plan(uuid)',
    'orphan_progress_reports(uuid)',
    'orphan_qualification(uuid)',
    'orphan_reports(uuid)',
    'orphan_view(uuid)',
    'owns_org(uuid)',
    'owns_sponsorship(uuid)',
    -- تحويل جهات الرعاية (20261230202000): كلٌّ يفحص الاسم والدور والعامل الثاني بنفسه
    'admin_transfer_setting_propose(text,uuid,text,text,date,uuid[],uuid[],uuid[],integer,text)',
    'admin_transfer_setting_decide(uuid,boolean,text,boolean)',
    'admin_transfer_settings()',
    'transfer_settlement_import(jsonb,text,boolean)',
    'admin_transfer_settlement_void(uuid,text)',
    'transfer_batch_prepare(text,uuid,text,date)',
    'transfer_batch_submit(uuid,text)',
    'transfer_batch_return(uuid,text)',
    'transfer_batch_cancel(uuid,text)',
    'transfer_batch_authorise(uuid,text)',
    'transfer_batch_record(uuid,text,numeric,date,text)',
    'transfer_batch_not_sent(uuid,text)',
    'admin_transfer_exclusion_set(text,uuid,text,text)',
    'admin_transfer_exclusion_lift(uuid,text)',
    'admin_transfer_moved_decide(uuid,uuid[],boolean,text)', -- مشرفٌ بمستوى aal2 ليس صاحب أيٍّ من الجهتين، بسببٍ مكتوب
    'admin_charge_hold_context(uuid)', -- مشرفٌ بمستوى aal2: ما دُفع ولم يُرسل، بلا سببٍ ولا كافل (20261230300000)
    'admin_charge_hold_decide(uuid,text,text,text)', -- مشرفٌ بمستوى aal2 وملاحظة، وبصمةُ ما رآه
    'admin_refund_ask_again(uuid,text)', -- مشرفٌ بمستوى aal2 ليس صاحب الجهة، بسببٍ مكتوب: يُسأل قرارُ الكفالة ثانيةً ولا يتغيّر شيءٌ بعد (20261230300000)
    'admin_money_issue_kind(uuid)', -- المشرف وحده: نوع البند كما يُعرض، بشرحه وأزراره (20261230420000)
    'admin_bank_refund_context(uuid)', -- مشرفٌ بمستوى aal2: ما يُردّ باليد بتحويلٍ بنكي
    'admin_bank_refund_record(uuid,date,text,text,numeric)', -- مشرفٌ بمستوى aal2 ومرجعٌ وملاحظة
    'admin_bank_refund_decide(uuid,boolean,text,uuid)', -- مشرفٌ آخر بمستوى aal2 وملاحظة
    'admin_transfer_exclusions(text)',
    'transfer_batches_list(text)',
    'transfer_batch_get(uuid)',
    'org_transfer_batches()',
    'org_batch_received(uuid,date,numeric,text)',
    'org_slip_upload_path(uuid,text)',
    'org_mark_handover(uuid,date,numeric,text,text,text)',
    'org_add_handover(uuid,date,numeric,text,text)', -- أسرةٌ سُلّم لها ثانيةً بإيصالٍ ثانٍ
    'org_undo_handover(uuid)', -- تسليمٌ كُتب خطأً ولم يُؤكَّد
    'org_rest_problem(uuid,text)', -- أسرةٌ أخذت بعض نصيبها وتعذّر الباقي
    'org_batch_late(uuid,date,numeric)', -- وصل الباقي بعد الإغلاق
    'transfer_slip_open_part(uuid)', -- إيصال تسليمٍ سبق، بفحص transfer_slip_open نفسه
    'transfer_slip_open(uuid)',
    'transfer_confirm_delivery(uuid,text,numeric,date)',
    'transfer_slip_refuse(uuid,text)', -- المؤكِّد: الإيصال لا يطابق فيعود الصفّ إلى الجهة
    'transfer_family_wait(uuid,text)',
    'transfer_return_propose(uuid,date,text,numeric,text)',
    'transfer_remainder_propose(uuid,date,text,text,numeric)',
    'transfer_return_decide(uuid,boolean,text)',
    'transfer_received_accept(uuid,text,text)',
    'transfer_shortfall_propose(uuid,text,numeric)',
    'admin_transfer_readiness()',
    'transfer_support_open(uuid)',
    -- قراءات شاشات التحويل (20261230210000)
    'transfer_batch_screen(uuid)',
    'transfer_turns()',
    'admin_transfer_settlements(text[])',
    'org_transfer_screen()',
    'transfer_batch_log(uuid)', -- مشرفٌ بمستوى aal2 لا يملك الجهة، بلا ما كُتب للحماية
    'admin_transfer_export(text,date,date)', -- مشرفٌ بمستوى aal2: سطور التحويلات برمز الملفّ
    -- أسماء ورموز لمديرٍ بمستوى aal2 (20261230220000)
    'admin_transfer_settings_screen()',
    'admin_transfer_holds_screen(text)',
    'admin_safeguarding_candidates()',
    'owns_org_folder(text)',
    'payment_hold_state()',
    'post_access_message(uuid,text)',
    'prune_intake_documents(uuid,uuid,text[])', -- تناديه create_orphan_intake وintake_write_details (INVOKER)، ويفحص ملكية الجهة
    'public_checkout_options(text)',
    'public_sponsorship_amount(text)',
    'public_focus_countries()',
    'public_fx_quote(text,text)',
    'public_offices_map()',
    'public_operating_links()',
    'public_ui_locales()',
    'public_verification(uuid)',
    'published_regions()',
    'published_ui_messages(text)',
    'record_enrollment_consent(uuid,text)',
    'record_photo_consent(uuid,text,uuid,text)',
    'record_pledge_delivery(uuid,uuid,text,text,text)',
    'record_trait_assessment(uuid,jsonb,text,text)',
    'record_unit_progress(uuid,uuid,text,text,text)',
    'register_care_organization(jsonb)',
    'register_donor_entity(text,text,text)',
    'remove_care_org_document(uuid)',
    'request_orphan_access(uuid,text)',
    'request_orphan_access(uuid,text,text)',
    'resolve_country_code(text)', -- يناديه المُشغِّل INVOKER sync_orphan_country_code وdata_entry_check_person
    'respond_donor_invitation(uuid,boolean)',
    'review_organization(uuid,text,text)',
    'review_orphan(uuid,text,rejection_code,text)',
    'review_orphan_edit(uuid,text,text)',
    'review_progress_report(uuid,text,text)',
    'revoke_api_client(uuid)',
    'revoke_orphan_access(uuid,text)',
    'revoke_supervisor(uuid,text)',
    'save_office_report(uuid,text,text,jsonb,text[],date,date,text,uuid,boolean)',
    'save_orphan_profile_section(uuid,text,jsonb,text)',
    'set_enrollment_stage(uuid,text)',
    'set_my_comm_prefs(text,boolean,integer)',
    'set_my_gift_dedication(text,uuid,text)', -- صاحب الكفالة أو التعهّد وحده
    'set_my_payer_country(text)',
    'sponsor_cancel_sponsorship(uuid,text,text)',
    'sponsor_change_amount(uuid,numeric)',
    'sponsor_messages_for_review()',
    'sponsor_pause_sponsorship(uuid,integer)',
    'sponsor_qualification(uuid)',
    'sponsor_resume_sponsorship(uuid)',
    'sponsors_orphan(uuid)',
    'sponsorship_ledger(uuid)',
    'sponsorship_pay_options(uuid)',
    'submit_progress_report(jsonb)',
    'suggest_orphans_for_amount(numeric,uuid,integer)',
    'suggest_orphans_for_sponsor(numeric,text,integer)',
    'support_catalog(text)',
    'system_health()',
    'trait_model(text)',
    'ui_translation_publish(text,text[])',
    'ui_translation_review(text,text[])',
    'ui_translation_save(text,jsonb,boolean)',
    'ui_translation_unpublish(text,text[])',
    'ui_translations_for(text)',
    'unlock_context_allows(uuid,text)', -- يناديه المُشغِّل INVOKER guard_orphan_locks
    'unsubscribe_by_token(uuid)',
    'verify_document(uuid,boolean,text)',
    'verify_ledger_receipt(uuid,text,text)',
    'can_view_orphan_detail(uuid)', -- صلة الكافل بالملفّ لنفسه (child-exposure CP-12)
    'in_orphan_circle(uuid)', -- هل المستدعي في دائرة الطفل، لنفسه فقط
    'my_mfa_requirement()', -- متطلّب العامل الثاني للمستدعي نفسه
    'my_orphan_scopes(uuid)', -- نطاقات المستدعي على ملفّ، لنفسه فقط
    'orphan_messages(uuid)', -- رسائل الكفلاء المعتمدة بلا أسمائهم، لمن يدير الملفّ (can_manage_orphan)
    'set_pledge_entity(uuid,uuid)', -- ربط تعهّد المستدعي بجهةٍ يملكها
    'end_enrollment_role(uuid,text)', -- إنهاء دورٍ في دائرة الطفل بفحص المستدعي (trust-accountability)
    -- ملفّ الطفل بالإفصاح الديناميكيّ (20261228117000): كلّها تفحص المستدعي بنفسها
    'admin_child_profile_decide(uuid,boolean,text,timestamp with time zone,text[])',
    'admin_child_profile_grant(uuid,text,text,timestamp with time zone,text,text[])',
    'admin_child_profile_revoke(uuid,text)',
    'admin_child_profile_section_set(text,text,text)',
    'admin_child_profile_state(uuid,text,text,text,boolean)',
    'admin_viewer_tag_set(text,text,boolean,text)',
    'child_profile_entry_add(uuid,text,text,date)', -- فريق الدولة (رفع) أو المشرف
    'child_profile_request(uuid,text,text)', -- الكافل النشط لنفسه
    'child_profile_view(uuid)', -- الأقسام الممنوحة للمستدعي وحده
    -- قرارات المالك على ملفّ الطفل وتطابق دولة الإدخال (20261228120000)
    'admin_child_profile_photo_settle(uuid,boolean,text)', -- العين الثانية على الصور، مشرف aal2 غير المقترح
    'admin_child_profile_proposals(uuid)', -- اقتراحات الصور المعلّقة، مشرف aal2
    'admin_child_profile_renew(uuid,timestamp with time zone,text)', -- تجديد المنح، مشرف aal2
    'admin_intake_country_exception_set(uuid,text,boolean,text)', -- استثناء دولة الإدخال، مشرف aal2 بسبب
    'child_profile_entries_list(uuid)', -- إدخالات الملفّ لفريق الدولة (country_can read، النصّ لمن يرفع)
    'child_profile_entry_settle(uuid,boolean,text)', -- حسم الإدخال الحرج، مشرف الدولة غير كاتبه
    'intake_country_exception_live(uuid,text)', -- يناديه intake_country (INVOKER) بجلسة الجهة
    -- مستويات الصندوق وسجلّ التخصيص (20261228118000)
    'admin_fund_allocation_record(text,uuid,text,text,uuid,uuid,text,text,text,numeric,text,date,text)',
    'admin_fund_allocation_void(uuid,text)',
    'my_fund_allocations()', -- صرف ما دعمه المستدعي وحده (المعتمد وحده)
    -- صدق الدفعة والبطاقة المتعثّرة (20261230100000)
    'my_giving_state()', -- كفالات المستدعي وحده: المعرّف والشهر المتعثّر، بلا رقم عميلٍ ولا اسم طفل
    -- طفلٌ واحد وكافلٌ واحد لكلّ جزء (20261230400000)
    'child_offer(uuid,text)', -- ما بقي من حاجة طفلٍ منشور قبل اختيار المبلغ
    'my_requests()', -- طلبات المستدعي وحده التي لم تبدأ، حالٌ واحدة لكلٍّ منها
    'admin_transfer_recording_withdraw(uuid,text)', -- مشرفٌ بمستوى aal2 وسبب: ما سجّله مديرٌ ولم يؤكّده الثاني
    'admin_awaiting_transfers()', -- المشرف وحده: من ينتظر تحويلاً، والمسجَّل أوّلاً
    'admin_request_end(uuid,text)', -- مشرفٌ بمستوى aal2 وسبب: طلبٌ لم يُدفع ولا صفحة له مفتوحة
    'admin_doubled_first_charges()', -- مشرفٌ بمستوى aal2، قراءةٌ لا تصحّح شيئاً
    -- أربع أعين على التخصيص وتمرير المستوى (20261228119000): كلّها تفحص المستدعي بنفسها
    'admin_fund_allocation_approve(uuid,text)', -- مشرفٌ غير المسجِّل، aal2
    'admin_fund_allocations_list(text)', -- المشرف وحده، بلا طفل والمسجِّل مقنّع
    'admin_fund_sources(text)', -- country_can read، بلا متبرّع ولا طفل
    'set_my_pledge_fund_level(uuid,text,uuid)', -- صاحب التعهّد المعلّق وحده
    'public_fund_offices(text)', -- مكاتب نشطة حقيقية: المعرّف والاسم
    -- الاستيراد والتقرير (20261228121000): كلّها تفحص المستدعي بنفسها
    'admin_fund_allocation_import(text,jsonb,boolean)', -- المشرف aal2 أو country_can upload، مسوّدات فقط
    'fund_allocation_report(text)', -- المشرف aal2 أو مشرف الدولة (manage)، خلايا مخفيّة للفريق
    'admin_fund_allocation_report_export(text)', -- المشرف aal2، مسجَّل
    -- الحماية والإشعارات (20261230120000)
    'my_sponsorship_exit_reason(uuid)', -- سبب خروج الطفل لصاحب الكفالة وحده، رمزاً
    'orphan_currency_locked(uuid)', -- يناديه المُشغِّل INVOKER guard_orphan_currency؛ لا يُجيب إلا من يدير الملف
    'write_audit(text,text,uuid,jsonb)'
  ];
  _now TEXT[]; _extra TEXT; _gone TEXT;
BEGIN
  SELECT array_agg(p.oid::regprocedure::text ORDER BY 1) INTO _now
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  SELECT string_agg(f, ', ') INTO _extra FROM unnest(_now) f WHERE f <> ALL (_allowed);
  SELECT string_agg(f, ', ') INTO _gone FROM unnest(_allowed) f WHERE f <> ALL (_now);
  IF _extra IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — دالّة DEFINER مفتوحةٌ للمسجَّل ولم تُصنَّف: %', _extra
      USING HINT = 'اسحبها (REVOKE ALL ... FROM PUBLIC, anon, authenticated) أو أضفها إلى القائمة بسبب.';
  END IF;
  IF _gone IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — دالّةٌ مقصودةٌ للمسجَّل أُغلقت أو غاب اسمها: %', _gone;
  END IF;
  RAISE NOTICE 'PASS — DB-10: دوالّ DEFINER التي ينفّذها المسجَّل هي المصنَّفة وحدها (% دالّة)', cardinality(_now);
END $$;

-- DB-10: الدوالّ الجديدة لا تُمنح لأحدٍ ضمناً، إلا service_role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_default_acl d
              WHERE d.defaclobjtype = 'f' AND d.defaclacl::text ~ '(^|[{,])(anon|authenticated|)=X') THEN
    RAISE EXCEPTION 'FAIL — الصلاحيات الافتراضية تمنح تنفيذ الدوالّ للعموم';
  END IF;
  CREATE FUNCTION public.zz_grants_probe() RETURNS INT LANGUAGE sql SECURITY DEFINER
    SET search_path = public AS 'SELECT 1';
  IF has_function_privilege('authenticated', 'public.zz_grants_probe()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.zz_grants_probe()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.zz_grants_probe()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — دالّةٌ جديدة مُنحت ضمناً للعموم';
  END IF;
  RAISE NOTICE 'PASS — DB-10: الدالّة الجديدة لا ينفّذها anon ولا authenticated حتى تُمنح صراحةً';
END $$;

-- DB-11 (20261228108000): ما لا يناديه العميل سُحب، وما يحتاجه المسجَّل باقٍ.
DO $$
DECLARE _f TEXT; _ok BOOLEAN;
BEGIN
  FOREACH _f IN ARRAY ARRAY['public.orphan_trust(uuid)',
      'public.unified_currency()','public.staff_mfa_ok(text,date)','public.cohort_is_safe(uuid)',
      'public.pledge_in_office(uuid,uuid)','public.cc_backfill()'] LOOP
    IF has_function_privilege('authenticated', _f, 'EXECUTE') OR has_function_privilege('anon', _f, 'EXECUTE')
       OR NOT has_function_privilege('service_role', _f, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL — DB-11: % ما زالت مفتوحة أو أُغلقت عن service_role', _f;
    END IF;
  END LOOP;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.unified_currency();
    _ok := false;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — DB-11: المسجَّل نفّذ unified_currency'; END IF;
  BEGIN
    PERFORM public.orphan_trust(gen_random_uuid());
    _ok := false;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — DB-11: المسجَّل نفّذ orphan_trust'; END IF;
  -- الباقي لمستدعيه: المُشغِّل INVOKER يحتاج fx_convert، والصفحة العامة تمرّ عبر orphan_view.
  PERFORM * FROM public.fx_convert('USD', 'SAR', 1);
  PERFORM public.orphan_view(gen_random_uuid());
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM public.orphan_view(gen_random_uuid());
  RESET ROLE;
  RAISE NOTICE 'PASS — DB-11: المسحوبة ترفض المسجَّل، وfx_convert وorphan_view تعملان لمستدعيهما';
END $$;

ROLLBACK;
