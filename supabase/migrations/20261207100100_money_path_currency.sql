-- مسار المال: تناقضان كانا مقفلين بـ it.fails في single-source.test.ts.
--   ١) طفل المرآة يأخذ عملة تشغيل دولته (countries.currency، أو قاعدة القارة)
--      لا «EUR» ثابتة.
--   ٢) تغيير مبلغ الكفالة يُرفض حين تُحصَّل بعملةٍ أخرى (charge_*)، فلا يُرفع
--      المقيَّد ويبقى المحصَّل.

CREATE OR REPLACE FUNCTION public.mirror_apply(
  _client UUID, _entity TEXT, _records JSONB, _deleted TEXT[] DEFAULT '{}',
  _cursor_at TIMESTAMPTZ DEFAULT NULL, _cursor_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _src TEXT; _p public.operating_platforms; _r JSONB; _n INTEGER := 0; _skipped JSONB := '[]'::jsonb;
  _dim UUID; _trait UUID; _orphan UUID; _group UUID; _cname TEXT; _ccur TEXT;
BEGIN
  SELECT c.source INTO _src FROM public.api_clients c
   WHERE c.id = _client AND c.active AND c.revoked_at IS NULL AND 'mirror:write' = ANY(c.scopes);
  IF _src IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'client_not_permitted'); END IF;
  SELECT * INTO _p FROM public.operating_platforms WHERE key = _src AND active;
  IF _p.key IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'platform_inactive'); END IF;
  IF jsonb_typeof(COALESCE(_records, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(_records, '[]')) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_batch');
  END IF;
  SELECT name_ar, currency INTO _cname, _ccur FROM public.countries WHERE code = _p.country_code;
  _ccur := COALESCE(_ccur, public.default_operating_currency(_p.country_code));

  FOR _r IN SELECT * FROM jsonb_array_elements(COALESCE(_records, '[]'::jsonb)) LOOP
    IF NULLIF(btrim(COALESCE(_r->>'external_ref', _r->>'key', '')), '') IS NULL THEN
      _skipped := _skipped || jsonb_build_object('reason', 'external_ref_required');
      CONTINUE;
    END IF;

    IF _entity = 'groups' THEN
      INSERT INTO public.mirror_groups AS g (source, external_ref, name, country_code, region,
             institution_ref, institution_name, supervisor_ref, supervisor_name, source_updated_at, synced_at, deleted_at)
      VALUES (_src, _r->>'external_ref', COALESCE(NULLIF(_r->>'name', ''), 'مجموعة'), _p.country_code,
              NULLIF(_r->>'region', ''), NULLIF(_r->>'institution_ref', ''), NULLIF(_r->>'institution_name', ''),
              NULLIF(_r->>'supervisor_ref', ''), NULLIF(_r->>'supervisor_name', ''),
              NULLIF(_r->>'updated_at', '')::timestamptz, now(), NULL)
      ON CONFLICT (source, external_ref) DO UPDATE SET
        name = EXCLUDED.name, region = EXCLUDED.region, institution_ref = EXCLUDED.institution_ref,
        institution_name = EXCLUDED.institution_name, supervisor_ref = EXCLUDED.supervisor_ref,
        supervisor_name = EXCLUDED.supervisor_name, source_updated_at = EXCLUDED.source_updated_at,
        synced_at = now(), deleted_at = NULL;

    ELSIF _entity = 'students' THEN
      IF _p.org_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'platform_org_missing'); END IF;
      SELECT id INTO _group FROM public.mirror_groups
       WHERE source = _src AND external_ref = NULLIF(_r->>'group_ref', '');
      SELECT id INTO _orphan FROM public.orphans
       WHERE external_source = _src AND external_ref = _r->>'external_ref';
      IF _orphan IS NULL THEN
        IF NULLIF(btrim(COALESCE(_r->>'display_name', '')), '') IS NULL THEN
          _skipped := _skipped || jsonb_build_object('ref', _r->>'external_ref', 'reason', 'display_name_required');
          CONTINUE;
        END IF;
        -- العمر عددٌ في الرواد؛ يُحوَّل لتاريخٍ تقريبيّ (أول السنة) تكفي منه الفئة العمرية.
        INSERT INTO public.orphans (code, org_id, external_source, external_ref, display_name, gender,
               birth_date, country, region, education_stage, monthly_need, currency, status, group_id)
        VALUES (public.next_orphan_code(), _p.org_id, _src, _r->>'external_ref', btrim(_r->>'display_name'),
                CASE WHEN _r->>'gender' = 'female' THEN 'female' ELSE 'male' END,
                CASE WHEN NULLIF(_r->>'age', '') IS NOT NULL
                     THEN make_date(extract(year FROM now())::int - (_r->>'age')::int, 1, 1) END,
                COALESCE(_cname, _p.country_code), NULLIF(_r->>'region', ''),
                NULLIF(_r->>'education_stage', ''), 0, _ccur, 'under_review', _group);
      ELSE
        UPDATE public.orphans o SET
          display_name = COALESCE(NULLIF(btrim(_r->>'display_name'), ''), o.display_name),
          region = COALESCE(NULLIF(_r->>'region', ''), o.region),
          education_stage = COALESCE(NULLIF(_r->>'education_stage', ''), o.education_stage),
          group_id = COALESCE(_group, o.group_id),
          external_deleted_at = NULL
         WHERE o.id = _orphan;
      END IF;

    ELSIF _entity = 'trait_dimensions' THEN
      INSERT INTO public.trait_dimensions AS d (source, key, label_ar, label_local, description, sort_order)
      VALUES (_src, COALESCE(_r->>'key', _r->>'external_ref'), COALESCE(NULLIF(_r->>'label_ar', ''), _r->>'key'),
              NULLIF(_r->>'label_local', ''), NULLIF(_r->>'description', ''),
              COALESCE(NULLIF(_r->>'sort_order', '')::int, 100))
      ON CONFLICT (source, key) DO UPDATE SET label_ar = EXCLUDED.label_ar,
        label_local = EXCLUDED.label_local, description = EXCLUDED.description, sort_order = EXCLUDED.sort_order;

    ELSIF _entity = 'traits' THEN
      SELECT id INTO _dim FROM public.trait_dimensions WHERE source = _src AND key = _r->>'dimension_key';
      IF _dim IS NULL THEN
        _skipped := _skipped || jsonb_build_object('ref', _r->>'external_ref', 'reason', 'unknown_dimension');
        CONTINUE;
      END IF;
      INSERT INTO public.trait_definitions AS t (source, external_ref, dimension_id, stage_label, name_ar,
             name_local, definition_ar, definition_local, elements, sort_order, deleted_at)
      VALUES (_src, _r->>'external_ref', _dim, NULLIF(_r->>'stage_label', ''),
              COALESCE(NULLIF(_r->>'name_ar', ''), _r->>'external_ref'), NULLIF(_r->>'name_local', ''),
              NULLIF(_r->>'definition_ar', ''), NULLIF(_r->>'definition_local', ''),
              CASE WHEN jsonb_typeof(_r->'elements') = 'array' THEN _r->'elements' ELSE '[]'::jsonb END,
              COALESCE(NULLIF(_r->>'sort_order', '')::int, 100), NULL)
      ON CONFLICT (source, external_ref) DO UPDATE SET dimension_id = EXCLUDED.dimension_id,
        stage_label = EXCLUDED.stage_label, name_ar = EXCLUDED.name_ar, name_local = EXCLUDED.name_local,
        definition_ar = EXCLUDED.definition_ar, definition_local = EXCLUDED.definition_local,
        elements = EXCLUDED.elements, sort_order = EXCLUDED.sort_order, deleted_at = NULL;

    ELSIF _entity = 'trait_scores' THEN
      SELECT id INTO _orphan FROM public.orphans WHERE external_source = _src AND external_ref = _r->>'student_ref';
      SELECT id INTO _trait FROM public.trait_definitions WHERE source = _src AND external_ref = _r->>'trait_ref';
      IF _orphan IS NULL OR _trait IS NULL
         OR NULLIF(_r->>'score', '') IS NULL OR NULLIF(_r->>'observed_at', '') IS NULL THEN
        _skipped := _skipped || jsonb_build_object('ref', _r->>'external_ref', 'reason', 'unresolved_reference');
        CONTINUE;
      END IF;
      INSERT INTO public.orphan_trait_scores AS s (source, external_ref, orphan_id, trait_id, score, scale_max, observed_at, note, deleted_at)
      VALUES (_src, _r->>'external_ref', _orphan, _trait, (_r->>'score')::numeric,
              COALESCE(NULLIF(_r->>'scale_max', '')::numeric, 100), (_r->>'observed_at')::timestamptz,
              NULLIF(_r->>'note', ''), NULL)
      ON CONFLICT (source, external_ref) DO UPDATE SET score = EXCLUDED.score, scale_max = EXCLUDED.scale_max,
        observed_at = EXCLUDED.observed_at, note = EXCLUDED.note, deleted_at = NULL;
    ELSE
      RETURN jsonb_build_object('ok', false, 'code', 'unknown_entity');
    END IF;
    _n := _n + 1;
  END LOOP;

  -- علامات الحذف
  IF cardinality(COALESCE(_deleted, '{}')) > 0 THEN
    CASE _entity
      WHEN 'groups' THEN UPDATE public.mirror_groups SET deleted_at = now()
                          WHERE source = _src AND external_ref = ANY(_deleted);
      WHEN 'students' THEN UPDATE public.orphans SET external_deleted_at = now()
                            WHERE external_source = _src AND external_ref = ANY(_deleted);
      WHEN 'traits' THEN UPDATE public.trait_definitions SET deleted_at = now()
                          WHERE source = _src AND external_ref = ANY(_deleted);
      WHEN 'trait_scores' THEN UPDATE public.orphan_trait_scores SET deleted_at = now()
                                WHERE source = _src AND external_ref = ANY(_deleted);
      ELSE NULL;
    END CASE;
  END IF;

  INSERT INTO public.mirror_sync_state AS m (source, entity, cursor_at, cursor_ref, last_run_at, last_error)
  VALUES (_src, _entity, _cursor_at, _cursor_ref, now(), NULL)
  ON CONFLICT (source, entity) DO UPDATE SET
    cursor_at = COALESCE(EXCLUDED.cursor_at, m.cursor_at),
    cursor_ref = COALESCE(EXCLUDED.cursor_ref, m.cursor_ref),
    last_run_at = now(), last_error = NULL;

  RETURN jsonb_build_object('ok', true, 'applied', _n, 'deleted', cardinality(COALESCE(_deleted, '{}')),
                            'skipped', _skipped);
END $fn$;
REVOKE ALL ON FUNCTION public.mirror_apply(UUID, TEXT, JSONB, TEXT[], TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mirror_apply(UUID, TEXT, JSONB, TEXT[], TIMESTAMPTZ, TEXT) TO service_role;


CREATE OR REPLACE FUNCTION public.sponsor_change_amount(_sponsorship UUID, _amount NUMERIC)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s public.sponsorships%ROWTYPE; _min NUMERIC; _max NUMERIC;
BEGIN
  SELECT min_sponsorship, max_sponsorship INTO _min, _max FROM public.platform_settings WHERE id;
  IF _amount IS NULL OR _amount < COALESCE(_min, 5) OR _amount > COALESCE(_max, 100000)
     OR _amount <> round(_amount, 2) THEN
    RAISE EXCEPTION 'sponsor_change_amount: amount out of range' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _s FROM public.sponsorships
   WHERE id = _sponsorship AND sponsor_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sponsor_change_amount: no such sponsorship' USING ERRCODE = 'P0002';
  END IF;
  IF _s.status NOT IN ('pending_payment', 'active', 'paused') OR _s.cancel_effective_at IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: sponsorship is ending' USING ERRCODE = '55000';
  END IF;
  IF _s.provider_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: card subscriptions cannot change amount yet'
      USING ERRCODE = '0A000';
  END IF;
  -- شروط التحصيل بعملةٍ أخرى مثبّتة عند الإنشاء (charge_amount بسعرٍ محفوظ):
  -- تغيير المقيَّد وحده يفصله عن المحصَّل، فيُرفض وتُنشأ كفالةٌ بمبلغٍ جديد.
  IF _s.charge_currency IS NOT NULL OR _s.charge_amount IS NOT NULL THEN
    RAISE EXCEPTION 'sponsor_change_amount: charge terms are fixed in another currency'
      USING ERRCODE = '55000';
  END IF;
  IF _amount = _s.amount THEN
    RETURN jsonb_build_object('amount', _amount, 'changed', false);
  END IF;

  UPDATE public.sponsorships SET amount = _amount WHERE id = _sponsorship;
  -- التحويل المنتظَر يُنتظر بالمبلغ الجديد.
  UPDATE public.sponsorship_payments SET amount = _amount
   WHERE sponsorship_id = _sponsorship AND status = 'pending'
     AND COALESCE(provider, 'manual') = 'manual';

  PERFORM public.write_audit('sponsorship.amount_changed', 'sponsorship', _sponsorship,
    jsonb_build_object('from', _s.amount, 'to', _amount, 'currency', _s.currency));
  IF _s.status <> 'pending_payment' THEN
    PERFORM public.notify_sponsorship_watchers(_sponsorship,
      'تغيّر مبلغ كفالة ' || public.sponsorship_child_name(_sponsorship),
      'من ' || _s.amount || ' إلى ' || _amount || ' ' || _s.currency || ' شهرياً، من التحويل القادم.');
  END IF;
  RETURN jsonb_build_object('amount', _amount, 'changed', true);
END $fn$;
REVOKE ALL ON FUNCTION public.sponsor_change_amount(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sponsor_change_amount(UUID, NUMERIC) TO authenticated;
