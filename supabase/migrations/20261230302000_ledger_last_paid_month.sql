-- =====================================================================
-- كلُّ شهرٍ مدفوعٍ يظهر في سجلّ الكفالة، ولو كان بعد الشهر الذي انتهت فيه
-- =====================================================================
-- خصمٌ يقع في آخر ثلاثة أيّامٍ من شهرٍ دُفع يُقيَّد للشهر الذي يليه (sponsorship_period_month)، وهذا صواب.
-- لكنّ سجلّ الكفالة المنتهية يقف عند شهر نهايتها: فإن انتهت في الشهر نفسه سقط من السجلّ شهرٌ دُفع، بإيصاله
-- وما رُدّ منه، والمجموعُ فوقه يعدّه. والسجلّ يمتدّ أصلاً إلى ما دُفع قبل شهر البدء: ومثلُه ما دُفع بعد شهر النهاية.
-- وما انتهى لا يُقال فيه «مستحَقّ قادم».
-- قراءةٌ وحدها: لا يتغيّر مبلغٌ ولا دفعةٌ ولا تحويل. يُعدَّل هذان السطران وحدهما، ويسقط الإصدار إن لم يجد النصّ الذي يعرفه.
-- الرجوع عنها: هجرةٌ تعيد تعريف الدالّة في 20261230201000_transfer_readers.sql.
DO $do$
DECLARE _f RECORD; _def TEXT; _n INT;
BEGIN
  FOR _f IN SELECT * FROM (VALUES
      ('public.sponsorship_ledger(uuid)',
       $q$              ELSE (date_trunc('month', public.transfer_today()) + interval '1 month')::date END;$q$,
       $q$              ELSE (date_trunc('month', public.transfer_today()) + interval '1 month')::date END;
  -- وآخرُ شهرٍ دُفع يظهر ولو جاء بعد شهر النهاية: مجموعُ الشهور هو المجموع.
  _to := GREATEST(_to, _gm, (SELECT date_trunc('month', max(COALESCE(p.period_start, p.paid_at::date)))::date FROM public.sponsorship_payments p
                              WHERE p.sponsorship_id = _s.id AND p.status IN ('paid', 'refunded', 'disputed')));$q$, 1),
      ('public.sponsorship_ledger(uuid)',
       $q$g.m > date_trunc('month', public.transfer_today()) AS upcoming$q$,
       $q$g.m > date_trunc('month', public.transfer_today()) AND _s.status NOT IN ('cancelled', 'completed') AS upcoming$q$, 1)
    ) v(fn, was, now_is, times)
  LOOP
    _def := pg_get_functiondef(_f.fn::regprocedure);
    _n := (length(_def) - length(replace(_def, _f.was, ''))) / length(_f.was);
    IF _n <> _f.times OR position(_f.now_is IN _def) > 0 THEN
      RAISE EXCEPTION '% changed: edit «%» by hand (found % times, expected %)', _f.fn, _f.was, _n, _f.times;
    END IF;
    EXECUTE replace(_def, _f.was, _f.now_is);
  END LOOP;
END $do$;
