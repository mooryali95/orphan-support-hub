-- من يُسمّى ومن يُعتمد، وأيّ طفلٍ محجوز: الشاشة تقول الاسم والرمز، لا حرفاً من بريد ولا معرّف حساب.
-- غلافٌ فوق القراءة الأصل: من ترفضه ترفضه هنا، وما تحجبه عنه (جهةٌ يملكها) لا يظهر له اسمه ولا رمزه.

-- الإعداد لمديرٍ بعاملين: اسم كلّ مسمّى ومن اقترح وقرّر بجوار بريده المقنّع. الاسم يكتبه صاحبه، فلا يُعرض وحده.
CREATE FUNCTION public.admin_transfer_settings_screen() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT j || jsonb_build_object(
      'names', COALESCE((SELECT jsonb_object_agg(p.id, left(btrim(p.full_name), 80)) FROM public.profiles p
         WHERE btrim(COALESCE(p.full_name, '')) <> '' AND p.id IN (
           SELECT (x->>'id')::uuid FROM jsonb_array_elements(j->'people') x
           UNION SELECT (x->>'id')::uuid FROM jsonb_array_elements(j->'settings') s,
             jsonb_array_elements(COALESCE(NULLIF(s->'preparers', 'null'), '[]') || COALESCE(NULLIF(s->'approvers', 'null'), '[]')
                                  || COALESCE(NULLIF(s->'confirmers', 'null'), '[]')) x)), '{}'::jsonb),
      'proposers', COALESCE((SELECT jsonb_object_agg(t.id, left(btrim(p.full_name), 80))
          FROM jsonb_array_elements(j->'settings') s JOIN public.transfer_settings t ON t.id = (s->>'id')::uuid
          JOIN public.profiles p ON p.id = t.proposed_by AND btrim(COALESCE(p.full_name, '')) <> ''), '{}'::jsonb),
      -- ومن فعّل أو رفض: يبقى معروفاً بعد أن يُستبدل الإعداد.
      'deciders', COALESCE((SELECT jsonb_object_agg(t.id, public.transfer_signature(t.decided_by))
          FROM jsonb_array_elements(j->'settings') s JOIN public.transfer_settings t ON t.id = (s->>'id')::uuid
         WHERE t.decided_by IS NOT NULL), '{}'::jsonb))
    FROM public.admin_transfer_settings() j
$$;

-- المحجوز برمز ملفّه: أربعة أسطرٍ باسمٍ واحد لا يُفرَّق بينها، ومن يرفع حجزاً يرفع حجز طفلٍ بعينه.
CREATE FUNCTION public.admin_transfer_holds_screen(_country TEXT) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT j || jsonb_build_object('codes', COALESCE((SELECT jsonb_object_agg(e.id, o.code)
      FROM jsonb_array_elements(j->'items') x JOIN public.transfer_exclusions e ON e.id = (x->>'id')::uuid
      LEFT JOIN public.sponsorship_payments p ON p.id = e.payment_id
      LEFT JOIN public.guest_supports g ON g.id = e.guest_support_id
      LEFT JOIN public.sponsorships s ON s.id = COALESCE(p.sponsorship_id, g.sponsorship_id)
      JOIN public.orphans o ON o.id = COALESCE(e.orphan_id, s.orphan_id, g.orphan_id)), '{}'::jsonb))
    FROM public.admin_transfer_exclusions(_country) j
$$;

-- من يُكلَّف بالحماية: مديرٌ غيرك بعاملٍ ثانٍ وليس مكلَّفاً الآن. ومن بلا عاملٍ يُعدّ ولا يُسمّى، فيُعرف لِمَ غاب.
CREATE FUNCTION public.admin_safeguarding_candidates() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _list JSONB; _left INTEGER; _names JSONB; _asks JSONB;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', q.id, 'name', q.name, 'email_masked', q.mail) ORDER BY q.name NULLS LAST, q.mail)
           FILTER (WHERE q.factor), '[]'::jsonb), count(*) FILTER (WHERE NOT q.factor)
    INTO _list, _left
    FROM (SELECT u.id, NULLIF(left(btrim(p.full_name), 80), '') AS name, public.mask_email(u.email) AS mail,
                 EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified') AS factor
            FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') r JOIN auth.users u ON u.id = r.user_id
            LEFT JOIN public.profiles p ON p.id = u.id
           WHERE u.id <> auth.uid() AND NOT EXISTS (
             SELECT 1 FROM public.cc_safeguarding_officers o WHERE o.user_id = u.id AND o.revoked_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_officer_requests w
                              WHERE w.subject = u.id AND w.decision IS NULL)) q;
  SELECT jsonb_object_agg(p.id, left(btrim(p.full_name), 80)) INTO _names
    FROM public.cc_safeguarding_officers o JOIN public.profiles p ON p.id = o.user_id WHERE btrim(COALESCE(p.full_name, '')) <> '';
  -- ما ينتظر الاعتماد: من طلب ومن المعنيّ والسبب، ليقرّر مديرٌ ثالث وهو يعرف.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'wants', q.wants, 'reason', q.reason, 'at', q.requested_at,
           'subject', public.transfer_signature(q.subject), 'by', public.transfer_signature(q.requested_by),
           'mine', q.requested_by = auth.uid(), 'about_me', q.subject = auth.uid()) ORDER BY q.requested_at, q.id), '[]'::jsonb)
    INTO _asks FROM public.cc_safeguarding_officer_requests q WHERE q.decision IS NULL;
  RETURN jsonb_build_object('people', _list, 'no_factor', _left, 'names', COALESCE(_names, '{}'::jsonb), 'requests', _asks,
    -- قراءةُ من هم الآن، بمن فيهم صاحب الجلسة: السحب يحتاج أن يبقى واحد.
    'active', (SELECT count(*) FROM public.safeguarding_officers_active()));
END $$;

REVOKE ALL ON FUNCTION public.admin_transfer_settings_screen(), public.admin_transfer_holds_screen(TEXT),
  public.admin_safeguarding_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_transfer_settings_screen(), public.admin_transfer_holds_screen(TEXT),
  public.admin_safeguarding_candidates() TO authenticated;
