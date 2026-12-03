-- أدوات الإدارة: نسخ الطرق إلى دول بأربع أعين، وتمييز سعر الصرف المزروع، وتقارير المكاتب — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('aa700000-0000-4000-8000-000000000001', 'ops-admin-a@example.test', now()),
  ('aa700000-0000-4000-8000-000000000002', 'ops-admin-b@example.test', now()),
  ('aa700000-0000-4000-8000-000000000003', 'ops-user@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('aa700000-0000-4000-8000-000000000001', 'admin'),
  ('aa700000-0000-4000-8000-000000000002', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
INSERT INTO public.offices (id, name, country_code) VALUES
  ('aa710000-0000-4000-8000-000000000001', 'مكتب الاختبار', 'LK');

DO $$
DECLARE _set UUID; _ok BOOLEAN; _n INTEGER; _r JSONB; _rep UUID; _cur TEXT := public.unified_currency(); _g UUID;
BEGIN
  -- مستخدمٌ عادي لا ينسخ ولا يقرأ التقارير
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"aa700000-0000-4000-8000-000000000003","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.admin_office_reports(NULL, 10);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مستخدمٌ قرأ تقارير المكاتب'; END IF;

  -- المشرف أ: مسودة، طرق مصر، ثم نسخها إلى ثلاث دول
  PERFORM set_config('request.jwt.claims', '{"sub":"aa700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _set := public.admin_payment_draft_open();
  PERFORM public.admin_payment_routes_save(_set, 'EG', '[
    {"provider":"creem","method":"card","label_ar":"بطاقة","label_en":"Card","currency":"USD","recurring":true}]'::jsonb);
  _ok := false;
  BEGIN PERFORM public.admin_payment_routes_copy(_set, 'EG', ARRAY['LK','EG']);
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نُسخ نطاقٌ إلى نفسه'; END IF;
  _n := public.admin_payment_routes_copy(_set, 'EG', ARRAY['LK','PK','TH','LK']);
  IF _n <> 3 THEN RAISE EXCEPTION 'FAIL — عدد الدول المنسوخة %', _n; END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.payment_routes WHERE set_id = _set AND scope IN ('LK','PK','TH') AND recurring) <> 3 THEN
    RAISE EXCEPTION 'FAIL — لم تُنسخ الطرق';
  END IF;
  IF (SELECT count(*) FROM public.payment_config_audit WHERE set_id = _set AND action = 'routes_copy') <> 3 THEN
    RAISE EXCEPTION 'FAIL — النسخ بلا تدقيق لكل دولة';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM public.admin_payment_draft_submit(_set);
  _ok := false;
  BEGIN PERFORM public.admin_payment_publish(_set, 'نشر بعد النسخ');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'same_approver'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الناسخ اعتمد نسخته'; END IF;
  -- ما ليس مسودة لا يُنسخ إليه
  _ok := false;
  BEGIN PERFORM public.admin_payment_routes_copy(_set, 'EG', ARRAY['SN']);
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نسخٌ في نسخةٍ مرسلة'; END IF;
  RAISE NOTICE 'PASS — النسخ إلى دول في المسودة وحدها، مدقَّق، والناسخ لا يعتمد';

  -- المشرف ب ينشر
  PERFORM set_config('request.jwt.claims', '{"sub":"aa700000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  PERFORM public.admin_payment_publish(_set, 'اعتمادٌ من غير الناسخ');

  -- السعر المزروع معلَّم
  _r := public.admin_fx_overview();
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'rates') x
              WHERE x->>'source' = 'seed:indicative' AND (x->>'seed')::boolean IS NOT TRUE) THEN
    RAISE EXCEPTION 'FAIL — السعر المزروع بلا علامة: %', _r;
  END IF;
  PERFORM public.admin_set_fx_rate('USD', 'LKR', 300, CURRENT_DATE, 'نشرة البنك المركزي');
  _r := public.admin_fx_overview();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'rates') x
                  WHERE x->>'quote' = 'LKR' AND (x->>'seed')::boolean = false) THEN
    RAISE EXCEPTION 'FAIL — السعر الحقيقي عُلِّم مزروعاً: %', _r;
  END IF;
  RAISE NOTICE 'PASS — أسعار الصرف المزروعة معلَّمة';
  RESET ROLE;

  -- تقرير مرفوع وضيفٌ ينتظر تذكير أول تقرير
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('b2', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_ops1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_ops1', 'ord_ops1', 'cus_ops1', NULL, 'ops@example.test', 25, _cur, now());
  INSERT INTO public.office_reports (office_id, author_id, title, status)
  VALUES ('aa710000-0000-4000-8000-000000000001', 'aa700000-0000-4000-8000-000000000003', 'تقرير الشهر', 'submitted')
  RETURNING id INTO _rep;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"aa700000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  _r := public.admin_office_reports('submitted', 10);
  IF jsonb_array_length(_r) <> 1 OR _r->0->>'country' <> 'LK' OR (_r->0->>'waiting_guests')::int <> 1
     OR _r->0 ? 'body' THEN
    RAISE EXCEPTION 'FAIL — قائمة التقارير: %', _r;
  END IF;
  PERFORM public.admin_review_office_report(_rep, true);
  IF (SELECT status FROM public.office_reports WHERE id = _rep) <> 'published' THEN
    RAISE EXCEPTION 'FAIL — لم يُنشر التقرير';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — الإدارة ترى التقارير وتنشرها، مع عدد الضيوف المنتظرين';
END $$;
ROLLBACK;
