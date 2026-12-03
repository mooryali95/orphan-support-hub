-- الردّ للضيف: الإيصال يقول ما رُدّ، وبريدٌ واحدٌ لكلّ حدث ردّ، بلا طفل،
-- ولا شيء أثناء حجب البريد أو لبريدٍ أوقف الرسائل — إثبات
\set ON_ERROR_STOP on
BEGIN;
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;

DO $$
DECLARE
  _g UUID; _g2 UUID; _g3 UUID; _r JSONB; _n INTEGER;
  _cur TEXT := public.unified_currency();
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 100, _cur, 'LK', repeat('e1', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'rf_1');
  PERFORM public.record_guest_payment(_g, 'creem', 'rf_1', 'ord_rf1', 'cus_rf1', NULL, 'refund@example.test', 100, _cur, now());

  _r := public.public_guest_receipt(_g, repeat('e1', 32));
  IF _r->>'refund_state' <> 'none' OR (_r->>'refunded_amount')::numeric <> 0
     OR NOT (_r->>'receipt_emailed')::boolean THEN
    RAISE EXCEPTION 'FAIL — إيصالٌ بلا ردّ: %', _r;
  END IF;

  -- ردٌّ جزئيّ: يبقى مدفوعاً، ورسالةٌ واحدة، وإعادة الحدث لا تضيف رسالة
  PERFORM public.mark_guest_payment(_g, 'refunded', 30);
  _r := public.public_guest_receipt(_g, repeat('e1', 32));
  IF _r->>'status' <> 'paid' OR _r->>'refund_state' <> 'partial'
     OR (_r->>'refunded_amount')::numeric <> 30 THEN
    RAISE EXCEPTION 'FAIL — الردّ الجزئيّ في الإيصال: %', _r;
  END IF;
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND guest_mail = 'refund';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — رسائل الردّ الجزئيّ: %', _n; END IF;
  UPDATE public.guest_supports SET updated_at = now() WHERE id = _g;
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND guest_mail = 'refund';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL — تحديثٌ بلا ردّ أرسل رسالة'; END IF;
  IF NOT (public.public_guest_receipt(_g, repeat('e1', 32))->>'receipt_emailed')::boolean THEN
    RAISE EXCEPTION 'FAIL — receipt_emailed تغيّر';
  END IF;
  RAISE NOTICE 'PASS — الردّ الجزئيّ يظهر في الإيصال وتصله رسالةٌ واحدة';

  -- ردٌّ كامل بعده: حدثٌ آخر برسالةٍ أخرى، والحالة مردود
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL);
  _r := public.public_guest_receipt(_g, repeat('e1', 32));
  IF _r->>'status' <> 'refunded' OR _r->>'refund_state' <> 'full'
     OR (_r->>'refunded_amount')::numeric <> 100 THEN
    RAISE EXCEPTION 'FAIL — الردّ الكامل في الإيصال: %', _r;
  END IF;
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND guest_mail = 'refund';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — رسائل الردّين: %', _n; END IF;
  -- ردٌّ مكرّرٌ بعد الكامل يُتجاهل
  PERFORM public.mark_guest_payment(_g, 'refunded', NULL);
  SELECT count(*) INTO _n FROM public.notifications WHERE entity_id = _g AND guest_mail = 'refund';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — ردٌّ مكرّر أرسل رسالة'; END IF;
  -- لا طفل ولا اسم: النصّ يحمل المبلغ والإيصال وحدهما
  IF EXISTS (SELECT 1 FROM public.notifications
              WHERE entity_id = _g AND guest_mail = 'refund'
                AND (user_id IS NOT NULL OR link <> '/support/thanks?g=' || _g::text
                     OR body !~ 'رددنا' OR body !~ 'refunded')) THEN
    RAISE EXCEPTION 'FAIL — شكل رسالة الردّ';
  END IF;
  RAISE NOTICE 'PASS — الردّ الكامل حدثٌ ثانٍ برسالته، والتكرار بلا أثر';

  -- أثناء حجب البريد: لا رسالة
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 50, _cur, 'LK', repeat('e2', 32), NULL);
  PERFORM public.attach_guest_checkout(_g2, 'creem', 'rf_2');
  PERFORM public.record_guest_payment(_g2, 'creem', 'rf_2', 'ord_rf2', 'cus_rf2', NULL, 'held@example.test', 50, _cur, now());
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  PERFORM public.mark_guest_payment(_g2, 'refunded', 10);
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g2 AND guest_mail = 'refund') THEN
    RAISE EXCEPTION 'FAIL — رسالة ردٍّ أثناء الحجب';
  END IF;
  RAISE NOTICE 'PASS — لا رسالة ردٍّ أثناء حجب البريد';

  -- بريدٌ أوقف الرسائل: لا رسالة
  _g3 := public.create_guest_support('in_kind', 'country', 'LK', 40, _cur, 'LK', repeat('e3', 32), NULL);
  PERFORM public.attach_guest_checkout(_g3, 'creem', 'rf_3');
  PERFORM public.record_guest_payment(_g3, 'creem', 'rf_3', 'ord_rf3', 'cus_rf3', NULL, 'stop@example.test', 40, _cur, now());
  INSERT INTO public.guest_mail_optouts (email) VALUES ('stop@example.test');
  PERFORM public.mark_guest_payment(_g3, 'refunded', NULL);
  IF EXISTS (SELECT 1 FROM public.notifications WHERE entity_id = _g3 AND guest_mail = 'refund') THEN
    RAISE EXCEPTION 'FAIL — رسالة ردٍّ لبريدٍ أوقف الرسائل';
  END IF;
  RAISE NOTICE 'PASS — لا رسالة ردٍّ لبريدٍ في guest_mail_optouts';
END $$;
ROLLBACK;
