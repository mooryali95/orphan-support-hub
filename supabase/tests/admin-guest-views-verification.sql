-- قراءات الإدارة لدعم الضيف وطابور البريد — إثبات: للمشرف وحده، بريدٌ مقنّع، بلا طفل،
-- وسجلّا الإقرار والردّ لا يُعدَّلان ولا يضيعان حين يعود البند إلى الطابور
\set ON_ERROR_STOP on
BEGIN;
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
UPDATE public.platform_settings SET email_on_hold = true WHERE id;
INSERT INTO auth.users (id, email) VALUES
  ('d5a00000-0000-4000-8000-000000000001', 'views-admin@example.test'),
  ('d5a00000-0000-4000-8000-000000000002', 'views-sponsor@example.test');
INSERT INTO public.user_roles (user_id, role) VALUES ('d5a00000-0000-4000-8000-000000000001', 'admin');

DO $$
DECLARE _g UUID; _g2 UUID; _r JSONB; _ok BOOLEAN; _rcpt TEXT; _n INTEGER;
  _cur TEXT := public.unified_currency(); _fn TEXT;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 100, _cur, 'LK', repeat('f1', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'av_1');
  PERFORM public.record_guest_payment(_g, 'creem', 'av_1', 'ord_av1', 'cus_av1', NULL, 'viewer.payer@example.test', 100, _cur, now());
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 50, _cur, 'LK', repeat('f2', 32), NULL);
  PERFORM public.attach_guest_checkout(_g2, 'creem', 'av_2');
  PERFORM public.record_guest_payment(_g2, 'creem', 'av_2', 'ord_av2', 'cus_av2', NULL, 'second.payer@example.test', 50, _cur, now());
  SELECT receipt_no INTO _rcpt FROM public.guest_supports WHERE id = _g;
  INSERT INTO public.notifications (user_id, recipient_email, title, body, email_state, email_error, email_attempts)
  VALUES (NULL, 'failed.person@example.test', 'سرّيّ', 'نصٌّ سرّيّ', 'failed', 'smtp 550', 3);

  -- غير المشرف مرفوض في الأربع
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d5a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  FOREACH _fn IN ARRAY ARRAY['admin_notifications_queue()', 'admin_guest_review_history()',
                             'admin_guest_unclaimed()', format('admin_guest_receipt_search(%L)', _rcpt)] LOOP
    _ok := false;
    BEGIN EXECUTE 'SELECT public.' || _fn;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المشرف قرأ %', _fn; END IF;
  END LOOP;
  _ok := false;
  BEGIN PERFORM 1 FROM public.guest_review_log; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قراءة مباشرة لسجلّ الإقرار'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — القراءات للمشرف وحده، والسجلّان بلا قراءة مباشرة';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d5a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);

  _r := public.admin_notifications_queue();
  IF NOT (_r->>'email_on_hold')::boolean OR (_r->>'held')::int < 1
     OR (_r->'counts'->>'failed')::int < 1 THEN RAISE EXCEPTION 'FAIL — عدّ الطابور: %', _r; END IF;
  IF _r::text LIKE '%سرّيّ%' OR _r::text LIKE '%failed.person@%' OR _r::text NOT LIKE '%f•••@example.test%' THEN
    RAISE EXCEPTION 'FAIL — الطابور كشف نصّاً أو بريداً: %', _r->'failures';
  END IF;
  RAISE NOTICE 'PASS — الطابور: عددٌ ومحجوزٌ وإخفاقٌ بلا نصّ، والبريد مقنّع';

  _r := public.admin_guest_unclaimed();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_r) e WHERE (e->>'id')::uuid = _g) THEN
    RAISE EXCEPTION 'FAIL — المدفوع غير المربوط غائب'; END IF;
  IF _r::text LIKE '%viewer.payer@%' OR _r::text LIKE '%orphan%'
     OR NOT (_r->0 ? 'claim_deadline') OR NOT (_r->0 ? 'sub_stop_state') THEN
    RAISE EXCEPTION 'FAIL — قائمة غير المربوط: %', _r->0; END IF;
  RAISE NOTICE 'PASS — غير المربوط بمهلته وحالة إيقافه، بلا طفلٍ ولا بريدٍ كامل';

  _r := public.admin_guest_receipt_search(lower(_rcpt));
  IF jsonb_array_length(_r) <> 1 OR (_r->0->>'id')::uuid <> _g THEN RAISE EXCEPTION 'FAIL — البحث: %', _r; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_guest_receipt_search('G-%');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — بحثٌ بحرف بدل قُبل'; END IF;
  RAISE NOTICE 'PASS — البحث برقم الإيصال يجد الدعم ويرفض حروف البدل';

  -- إقرارٌ ثم ردٌّ جزئيّ يعيده للطابور ثم إقرارٌ ثانٍ: السجلّ يحفظ الاثنين والردّ
  RESET ROLE;
  PERFORM public.mark_guest_payment(_g, 'refunded', 30);
  SET LOCAL ROLE authenticated;
  PERFORM public.admin_guest_review_resolve(_g, 'acknowledge', 'رُدّ جزءٌ بطلب الداعم');
  RESET ROLE;
  PERFORM public.mark_guest_payment(_g, 'refunded', 100);
  SET LOCAL ROLE authenticated;
  PERFORM public.admin_guest_review_resolve(_g, 'acknowledge', 'رُدّ الباقي');
  _r := public.admin_guest_review_history();
  SELECT count(*) INTO _n FROM jsonb_array_elements(_r) e WHERE (e->'support'->>'id')::uuid = _g;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — الإقراران: %', _r; END IF;
  IF _r->0->>'note' <> 'رُدّ الباقي' OR jsonb_array_length(_r->0->'refunds') <> 2
     OR NOT (_r->0->'refunds'->1->>'full')::boolean
     OR _r->0->>'reviewer_hint' <> 'v•••@example.test' THEN
    RAISE EXCEPTION 'FAIL — تاريخ الإقرار: %', _r->0; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — تاريخ الإقرار بملاحظاته وتاريخ الردّ لا يضيعان';

  _ok := false;
  BEGIN DELETE FROM public.guest_review_log; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف سجلّ الإقرار'; END IF;
  _ok := false;
  BEGIN UPDATE public.guest_refund_events SET refunded_total = 0; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدّل سجلّ الردّ'; END IF;
  RAISE NOTICE 'PASS — السجلّان إلحاقٌ فقط';
END $$;
ROLLBACK;
