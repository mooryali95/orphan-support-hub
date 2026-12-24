-- تحويل جهة الرعاية — مالٌ ينتظر لا يُنسى، وإيصالٌ وملاحظةٌ لا يبقيان إلى الأبد، وجاهزيّةٌ تقول ما ينقص.
-- Alert for paid months nobody sent, retention for slips and hold notes, readiness.

-- ═══════════════════════════════════════════════════════════════
-- 1) دفعاتٌ مضت مهلتها ولم تُرسل
-- ═══════════════════════════════════════════════════════════════
-- نُبّه على هذه الدفعة منذ آخر مرّةٍ عادت؟ ما أُرسل ثم عاد ثم نُسي يُنبَّه عليه من جديد.
CREATE FUNCTION public.transfer_unbatched_told(_source UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.action = 'unbatched_alert' AND a.entity_id = _source
    AND a.at >= COALESCE((SELECT max(r.decided_at) FROM public.transfer_returns r JOIN public.disbursements d ON d.id = r.disbursement_id
                           WHERE r.state = 'confirmed' AND _source IN (d.payment_id, d.guest_support_id)), '-infinity'))
$$;

-- تنبيهٌ واحد لكلّ دولةٍ ولكلّ مشرف في التشغيل، حين تتجاوز المهلةَ دفعةٌ لم يُنبَّه عليها. العدد كلّ المنتظر
-- في الدولة، والمحجوز منه، بلا سبب. ودولةٌ بلا إعدادٍ مشمولة بمهلة 35 يوماً: هي التي لا يراها أحد.
CREATE FUNCTION public.transfer_unbatched_alerts_tick(_limit INTEGER DEFAULT 200) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c RECORD; _admin UUID; _n INTEGER := 0;
BEGIN
  FOR _c IN
    SELECT u.country_code, k.name_ar, count(*) AS waiting, min(u.days) AS days
      FROM public.transfer_unbatched() u JOIN public.countries k ON k.code = u.country_code
     GROUP BY u.country_code, k.name_ar
    HAVING bool_or(NOT public.transfer_unbatched_told(u.source_id))
     ORDER BY u.country_code LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'دفعاتٌ لم تُرسل بعد',
        format('عدد الدفعات المنتظرة في %s: %s. مضى على دفعها أكثر من %s يوماً ولم تُرسل إلى الجهة الميدانية.', _c.name_ar, _c.waiting, _c.days),
        '/admin?tab=transfers', 'transfer_unbatched', NULL);
    END LOOP;
    INSERT INTO public.transfer_audit (action, entity, entity_id, country_code)
    SELECT 'unbatched_alert', 'payment', u.source_id, _c.country_code FROM public.transfer_unbatched(_c.country_code) u
     WHERE NOT public.transfer_unbatched_told(u.source_id);
    _n := _n + 1;
  END LOOP;
  -- وأشهرٌ لأطفالٍ انتقلوا صارت تنتظر قول مدير (فُعّل إعدادُ جهتهم اليوم): يُقال مرّةً لكلّ شهر، لمن يستطيع أن يجيب. فقد يكون
  -- سؤالُها وُلد بعد أن نُبّه على تأخّرها بشهور. وإن لم يستطع أحدٌ قيل لهم كلّهم: لا يُختم «نُبّه عليها» ولم يُنبَّه أحد.
  FOR _c IN
    SELECT o.country_code, k.name_ar, count(*) AS waiting, array_agg(m.source_id) AS sources, array_agg(m.org_id) AS now_at, array_agg(m.from_org) AS paid_at
      FROM public.transfer_moved_open(NULL) m JOIN public.orphans o ON o.id = m.orphan_id JOIN public.countries k ON k.code = o.country_code
     WHERE m.decision IS NULL GROUP BY o.country_code, k.name_ar
    HAVING NOT array_agg(m.source_id) <@ ARRAY(SELECT a.entity_id FROM public.transfer_audit a WHERE a.action = 'moved_alert')
     ORDER BY o.country_code LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    FOR _admin IN SELECT DISTINCT r.user_id FROM public.user_roles r WHERE r.role = 'admin' AND EXISTS (
        SELECT 1 FROM unnest(_c.now_at, _c.paid_at) x(a, b) WHERE NOT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id IN (x.a, x.b) AND c.owner_id = r.user_id)
            OR NOT public.transfer_moved_has_judge(x.a, x.b)) LOOP
      PERFORM public.notify(_admin, 'other', 'أشهرٌ تنتظر قولك قبل أن تُرسل',
        format('عدد الدفعات في %s لأطفالٍ انتقلوا إلى جهةٍ أخرى بعد أن دُفعت: %s. لا تُرسل حتى يقول مديرٌ هل سُوّيت باليد عند جهتها الأولى. تجدها في التحويلات.', _c.name_ar, _c.waiting),
        '/admin?tab=transfers', 'transfer_moved', NULL);
    END LOOP;
    INSERT INTO public.transfer_audit (action, entity, entity_id, country_code)
    SELECT 'moved_alert', 'payment', s, _c.country_code FROM unnest(_c.sources) s
     WHERE NOT EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.action = 'moved_alert' AND a.entity_id = s);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
CREATE INDEX idx_transfer_audit_moved ON public.transfer_audit (entity_id) WHERE action = 'moved_alert';
CREATE INDEX idx_transfer_audit_unbatched ON public.transfer_audit (entity_id) WHERE action = 'unbatched_alert';

-- ═══════════════════════════════════════════════════════════════
-- 2) الاحتفاظ: الإيصال لا يُحذف حتى تُعتمد مدّته، وملاحظتا الحجز 12 شهراً بعد رفعه
-- ═══════════════════════════════════════════════════════════════
INSERT INTO public.data_retention_policy (entity, basis, retain_months, note) VALUES
  ('transfer_slips', 'legitimate_interest', NULL,
   'صورة إيصال الاستلام الموقّع من الأسرة، وما حلّ غيرُها محلّها: لا يُحذف شيءٌ منها آلياً حتى تعتمد الجهة القانونية والمالية مدّة. وما رُفع ولم يُستعمل قطّ يُحذف بعد 30 يوماً. المدّة قيد الاعتماد القانوني.'),
  ('transfer_exclusions.notes', 'legitimate_interest', 12,
   'ملاحظة حجز التحويل وسبب رفعه: يُمحى النصّان بعد 12 شهراً من رفع الحجز ويبقى رمز السبب ويوماه. المدّة قيد الاعتماد القانوني.')
ON CONFLICT (entity) DO UPDATE SET basis = EXCLUDED.basis, retain_months = EXCLUDED.retain_months, note = EXCLUDED.note, updated_at = now();

-- ما استحقّ حذف ملفّه. لا يعيد إلا المسارات: الحذف من المخزن للخادم. وما استُعمل مرّةً دليلُ مال، ولو حلّ غيرُه محلّه: يبقى حتى
-- تُكتب مدّةٌ معتمدة، ثم يُعدّ من إغلاق تحويله.
CREATE FUNCTION public.transfer_slips_due(_limit INTEGER DEFAULT 500) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('ok', true, 'paths', COALESCE((SELECT jsonb_agg(q.path) FROM (
    SELECT p.path FROM public.transfer_slips p
      JOIN public.disbursements d ON d.id = p.disbursement_id JOIN public.transfer_batches b ON b.id = d.batch_id
     WHERE p.deleted_at IS NULL AND CASE WHEN p.used_at IS NOT NULL
             THEN b.closed_at < now() - make_interval(months => (SELECT retain_months FROM public.data_retention_policy WHERE entity = 'transfer_slips'))
             ELSE p.issued_at < now() - interval '30 days' END
     ORDER BY p.issued_at LIMIT GREATEST(1, LEAST(COALESCE(_limit, 500), 1000))) q), '[]'::jsonb))
$$;

-- يُختم «حُذف» لما اختفى ملفّه فعلاً، لا لما قيل إنه حُذف.
CREATE FUNCTION public.transfer_slips_done(_paths TEXT[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.transfer_slips p SET deleted_at = now()
   WHERE p.path = ANY (COALESCE(_paths, '{}')) AND p.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'transfer-slips' AND o.name = p.path);
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

CREATE FUNCTION public.transfer_notes_sweep() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.transfer_exclusions SET note = NULL, lift_reason = NULL, notes_cleared_at = now()
   WHERE notes_cleared_at IS NULL AND lifted_at < now() - make_interval(months => (
     SELECT COALESCE(retain_months, 12) FROM public.data_retention_policy WHERE entity = 'transfer_exclusions.notes'));
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 3) الجاهزية: دولٌ ورموزٌ وأعداد، بلا بريدٍ ولا اسم
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.admin_transfer_readiness() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('settings', COALESCE((SELECT jsonb_agg(jsonb_build_object('country', t.country_code, 'fee_policy', t.fee_policy,
      'missing', (SELECT COALESCE(jsonb_agg(s.step ORDER BY s.ord), '[]'::jsonb)
        FROM (VALUES (1, 'preparer', t.preparers), (2, 'approver', t.approvers), (3, 'confirmer', t.confirmers)) s(ord, step, people)
       WHERE NOT EXISTS (SELECT 1 FROM unnest(s.people) p
          WHERE EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = p AND f.status = 'verified')
            AND NOT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = t.org_id AND c.owner_id = p)
            AND (public.has_role(p, 'admin') OR (s.step <> 'approver' AND EXISTS (SELECT 1 FROM public.country_staff m
                  WHERE m.user_id = p AND m.country_code = t.country_code
                    AND (m.role = 'supervisor' OR (s.step = 'preparer' AND m.role = 'data_entry'))))))))
      ORDER BY t.country_code, t.id) FROM public.transfer_settings t WHERE t.status = 'active'), '[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION public.transfer_unbatched_told(UUID), public.transfer_unbatched_alerts_tick(INTEGER), public.transfer_slips_due(INTEGER),
  public.transfer_slips_done(TEXT[]), public.transfer_notes_sweep(), public.admin_transfer_readiness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_unbatched_alerts_tick(INTEGER), public.transfer_slips_due(INTEGER),
  public.transfer_slips_done(TEXT[]), public.transfer_notes_sweep() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_transfer_readiness() TO authenticated;
