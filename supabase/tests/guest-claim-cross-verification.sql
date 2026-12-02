-- ربط دعم الضيف بحسابٍ ببريدٍ مختلف: ثلاثة إثباتاتٍ معاً، ومرّةً واحدة — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('a7c00000-0000-4000-8000-000000000001', 'work@example.test', now()),
  ('a7c00000-0000-4000-8000-000000000002', 'home@example.test', now()),
  ('a7c00000-0000-4000-8000-000000000003', 'staff@example.test', now()),
  ('a7c00000-0000-4000-8000-000000000004', 'other@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('a7c00000-0000-4000-8000-000000000003', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';

DO $$
DECLARE
  _g UUID; _r JSONB; _b JSONB; _ok BOOLEAN; _i INTEGER;
  _h TEXT := repeat('d1', 32);
  _h2 TEXT := repeat('d2', 32);
  _cur TEXT := public.unified_currency();
  _home CONSTANT TEXT := '{"sub":"a7c00000-0000-4000-8000-000000000002","role":"authenticated"}';
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', _h, NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_x1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_x1', 'ord_x1', 'cus_x1', NULL, 'work@example.test', 25, _cur, now());

  -- لا يصل غير الخادم إلى الجدولين ولا إلى بدء الإثبات
  _ok := false;
  BEGIN SET LOCAL ROLE authenticated; PERFORM 1 FROM public.guest_claim_email_proofs;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مستخدمٌ قرأ الإثباتات'; END IF;
  _ok := false;
  BEGIN SET LOCAL ROLE authenticated; PERFORM public.guest_claim_proof_begin(_h, 'a7c00000-0000-4000-8000-000000000002');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مستخدمٌ بدأ إثباتاً مباشرة'; END IF;
  RAISE NOTICE 'PASS — الإثبات للخادم وحده';

  -- بريدٌ مختلف بلا إثبات يُرفض، والربط العادي ما زال يرفضه
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', _home, true);
  _r := public.claim_guest_support_cross(_h, '123456', true);
  RESET ROLE;
  IF _r->>'code' <> 'proof_required' THEN RAISE EXCEPTION 'FAIL — ربطٌ بلا إثبات: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support(_h);
  RESET ROLE;
  IF _r->>'code' <> 'email_mismatch' THEN RAISE EXCEPTION 'FAIL — ربطٌ عاديّ ببريدٍ آخر: %', _r; END IF;
  UPDATE public.guest_claim_tokens SET attempts = 0 WHERE token_hash = _h;
  RAISE NOTICE 'PASS — بريدٌ مختلف بلا إثبات يُرفض';

  -- الحساب المرفوع يُرفض، والبريد المطابق يعود إلى مساره
  IF public.guest_claim_proof_begin(_h, 'a7c00000-0000-4000-8000-000000000003')->>'code' <> 'elevated_account' THEN
    RAISE EXCEPTION 'FAIL — حسابٌ مرفوع بدأ إثباتاً';
  END IF;
  IF public.guest_claim_proof_begin(_h, 'a7c00000-0000-4000-8000-000000000001')->>'code' <> 'same_email' THEN
    RAISE EXCEPTION 'FAIL — البريد المطابق في المسار العابر';
  END IF;
  RAISE NOTICE 'PASS — المرفوع مرفوض والمطابق في مساره';

  -- بلا موافقة لا ربط
  _b := public.guest_claim_proof_begin(_h, 'a7c00000-0000-4000-8000-000000000002');
  IF _b->>'code' <> 'ok' OR _b->>'pin' !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'FAIL — بدء الإثبات: %', _b; END IF;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support_cross(_h, _b->>'pin', false);
  RESET ROLE;
  IF _r->>'code' <> 'consent_required' THEN RAISE EXCEPTION 'FAIL — ربطٌ بلا موافقة: %', _r; END IF;

  -- فشل الإرسال يردّ الحصّة
  IF NOT public.guest_claim_proof_send_failed((_b->>'proof_id')::uuid) THEN RAISE EXCEPTION 'FAIL — ردّ الحصّة'; END IF;
  IF EXISTS (SELECT 1 FROM public.guest_claim_sends WHERE id = (_b->>'send_id')::uuid) THEN
    RAISE EXCEPTION 'FAIL — بقي الإرسال الفاشل محسوباً';
  END IF;
  RAISE NOTICE 'PASS — الموافقة لازمة وفشل الإرسال لا يُحسب';

  -- رمزٌ خاطئ يُحسب، ثم الصحيح يربط مرّةً واحدة
  _b := public.guest_claim_proof_begin(_h, 'a7c00000-0000-4000-8000-000000000002');
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support_cross(_h, CASE WHEN _b->>'pin' = '000000' THEN '000001' ELSE '000000' END, true);
  RESET ROLE;
  IF _r->>'code' <> 'bad_code' THEN RAISE EXCEPTION 'FAIL — رمزٌ خاطئ: %', _r; END IF;
  IF (SELECT attempts FROM public.guest_claim_tokens WHERE token_hash = _h) <> 1 THEN
    RAISE EXCEPTION 'FAIL — الرمز الخاطئ لم يُحسب';
  END IF;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support_cross(_h, _b->>'pin', true);
  RESET ROLE;
  IF NOT (_r->>'ok')::boolean OR _r->>'code' <> 'claimed' THEN RAISE EXCEPTION 'FAIL — الربط العابر: %', _r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.guest_supports WHERE id = _g
                   AND claimed_by = 'a7c00000-0000-4000-8000-000000000002' AND claim_channel = 'cross_email') THEN
    RAISE EXCEPTION 'FAIL — الدعم لم يُربط بالحساب';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.guest_claim_transfers WHERE guest_support_id = _g
                   AND payer_hint = 'w•••@example.test' AND account_hint = 'h•••@example.test') THEN
    RAISE EXCEPTION 'FAIL — لا سجلّ للربط العابر';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE recipient_email = 'work@example.test'
                   AND entity = 'guest_claim_transfer' AND link IS NULL) THEN
    RAISE EXCEPTION 'FAIL — لا إشعار لبريد الدفع';
  END IF;
  IF EXISTS (SELECT 1 FROM public.guest_claim_email_proofs WHERE token_hash = _h AND consumed_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL — بقي إثباتٌ حيّ';
  END IF;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support_cross(_h, _b->>'pin', true);
  RESET ROLE;
  IF _r->>'code' <> 'used' THEN RAISE EXCEPTION 'FAIL — ربطٌ مرّتين: %', _r; END IF;
  _ok := false;
  BEGIN UPDATE public.guest_claim_transfers SET payer_hint = 'x' WHERE guest_support_id = _g;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — سجلّ الربط قابلٌ للتعديل'; END IF;
  RAISE NOTICE 'PASS — الربط العابر مرّةً واحدة، مسجَّلٌ ومُشعَر';

  -- سجلّ نقل الدعم للإدارة: مقنّعٌ، بلا بريدٍ صريح، وللمشرف وحده
  _ok := false;
  BEGIN SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims', _home, true);
    PERFORM 1 FROM public.admin_guest_claim_transfer_log(10);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المشرف قرأ سجلّ النقل'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"a7c00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
  IF NOT EXISTS (SELECT 1 FROM public.admin_guest_claim_transfer_log(10)
                  WHERE payer_hint = 'w•••@example.test' AND account_hint = 'h•••@example.test'
                    AND kind = 'one_off' AND amount = 25 AND currency = _cur AND receipt_no IS NOT NULL) THEN
    RESET ROLE; RAISE EXCEPTION 'FAIL — سجلّ النقل ناقص';
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_guest_claim_transfer_log(10) l
              WHERE l.payer_hint LIKE '%work@%' OR l.account_hint LIKE '%home@%') THEN
    RESET ROLE; RAISE EXCEPTION 'FAIL — بريدٌ صريح في السجلّ';
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_guest_claim_transfer_log(10, now() + interval '1 day', NULL) a
              JOIN public.admin_guest_claim_transfer_log(10, '-infinity'::timestamptz, NULL) b ON true) THEN
    RESET ROLE; RAISE EXCEPTION 'FAIL — المؤشّر لا يحدّ الصفحة';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — سجلّ النقل مقنّعٌ للمشرف وحده';

  -- خمسة أخطاءٍ تُقفل الرابط
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', _h2, NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_x2');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_x2', 'ord_x2', 'cus_x2', NULL, 'work2@example.test', 25, _cur, now());
  _b := public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000004');
  IF _b->>'code' <> 'ok' THEN RAISE EXCEPTION 'FAIL — بدء الإثبات الثاني: %', _b; END IF;
  FOR _i IN 1..5 LOOP
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims', '{"sub":"a7c00000-0000-4000-8000-000000000004","role":"authenticated"}', true);
    _r := public.claim_guest_support_cross(_h2, CASE WHEN _b->>'pin' = '000000' THEN '000001' ELSE '000000' END, true);
    RESET ROLE;
  END LOOP;
  IF _r->>'code' <> 'locked' THEN RAISE EXCEPTION 'FAIL — لم يُقفل بعد خمسة: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  _r := public.claim_guest_support_cross(_h2, _b->>'pin', true);
  RESET ROLE;
  IF _r->>'code' <> 'locked' THEN RAISE EXCEPTION 'FAIL — الرمز الصحيح بعد الإقفال: %', _r; END IF;
  RAISE NOTICE 'PASS — الإقفال بعد خمسة أخطاء';

  -- ثلاثة إثباتاتٍ لكلّ حسابٍ في اليوم
  UPDATE public.guest_claim_tokens SET attempts = 0 WHERE token_hash = _h2;
  DELETE FROM public.guest_claim_sends WHERE token_hash = _h2;
  PERFORM public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000004');
  DELETE FROM public.guest_claim_sends WHERE token_hash = _h2;
  PERFORM public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000004');
  IF public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000004')->>'code' <> 'account_limited' THEN
    RAISE EXCEPTION 'FAIL — تجاوز حدّ الحساب اليوميّ';
  END IF;
  RAISE NOTICE 'PASS — حدّ الحساب اليوميّ';

  -- إثباتٌ من حسابٍ آخر لا يُبطل إثبات هذا الحساب
  DELETE FROM public.guest_claim_sends WHERE token_hash = _h2;
  DELETE FROM public.guest_claim_email_proofs WHERE token_hash = _h2;
  _b := public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000004');
  DELETE FROM public.guest_claim_sends WHERE token_hash = _h2;
  PERFORM public.guest_claim_proof_begin(_h2, 'a7c00000-0000-4000-8000-000000000002');
  IF (SELECT consumed_at FROM public.guest_claim_email_proofs WHERE id = (_b->>'proof_id')::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — حسابٌ آخر أبطل الإثبات';
  END IF;
  RAISE NOTICE 'PASS — الإبطال لكلّ حسابٍ وحده';

  -- حسابٌ بتحقّقٍ ثنائي يحتاج aal2
  INSERT INTO auth.mfa_factors (user_id, status) VALUES ('a7c00000-0000-4000-8000-000000000004', 'verified');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"a7c00000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}', true);
  _r := public.claim_guest_support_cross(_h2, _b->>'pin', true);
  RESET ROLE;
  IF _r->>'code' <> 'mfa_required' THEN RAISE EXCEPTION 'FAIL — ربطٌ بجلسة aal1: %', _r; END IF;
  RAISE NOTICE 'PASS — aal2 لمن فعّل التحقّق الثنائي';

  -- الإثبات المؤكَّد بلا العلامة المحلّية لا يفتح الربط العاديّ
  UPDATE public.guest_claim_email_proofs SET verified_at = now() WHERE id = (_b->>'proof_id')::uuid;
  IF public.guest_cross_proof_live(_g, 'a7c00000-0000-4000-8000-000000000004') THEN
    RAISE EXCEPTION 'FAIL — إثباتٌ حيّ بلا علامة';
  END IF;
  RAISE NOTICE 'PASS — العلامة المحلّية شرطٌ للإثبات الحيّ';
END $$;
DO $$ BEGIN RAISE NOTICE '── جميع فحوص الربط ببريدٍ مختلف اجتازت ──'; END $$;
ROLLBACK;
