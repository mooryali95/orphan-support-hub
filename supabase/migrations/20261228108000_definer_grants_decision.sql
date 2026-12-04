-- =====================================================================
-- قرار صلاحيات دوالّ DEFINER المعلّقة (تتمّة 20261228102000)
-- ---------------------------------------------------------------------
-- جردٌ بالدليل لكلّ دالّة DEFINER ينفّذها `authenticated` ولا يناديها العميل
-- (لا .rpc في src ولا scripts)، ولا تَرِد في سياسة RLS (ومنها storage)، ولا
-- تناديها دالّةٌ بصلاحية المستدعي (INVOKER) أو مُشغِّلٌ يعمل بدور المسجَّل.
-- ما كان كذلك يُسحب من PUBLIC وanon وauthenticated؛ والدوالّ DEFINER التي
-- تناديها داخلياً تعمل بصلاحية المالك فلا تتأثّر. service_role يبقى.
--
-- أُبقي (مسوَّغٌ في grants-verification.sql DB-10):
--   fx_convert: يناديه المُشغِّل INVOKER guard_sponsorship_insert عند إدراج
--     الكافل كفالته مباشرةً؛ يعيد أحدث سعرٍ لزوجٍ واحد بالحقول نفسها التي
--     يكتبها المُشغِّل في صفّ الكافل، بلا مبلغٍ لأحد.
--   مساعدات السياسات والمُشغِّلات INVOKER (can_upload_child_update،
--     can_view_child_update، enrollment_has_consent، orphan_in_my_org،
--     prune_intake_documents، resolve_country_code، unlock_context_allows ...).
--   دوالّ بفحص المستدعي تثبّت الفحوص نداءها بدور المسجَّل: orphan_messages
--     (can_manage_orphan)، my_orphan_scopes، in_orphan_circle، can_view_orphan_detail،
--     set_pledge_entity، my_mfa_requirement، end_enrollment_role.
--   واجهات الإدارة والعضو الموثّقة في AGENTS.md ذات الفحص الداخلي.
-- =====================================================================

DO $$
DECLARE _f TEXT;
BEGIN
  FOREACH _f IN ARRAY ARRAY[
    'public.admin_care_org_context(uuid)',
    'public.admin_orphan_lock(uuid)',
    'public.admin_transfer_context(uuid)',
    'public.can_see_qualification(uuid)',
    'public.cc_backfill()',
    'public.cc_tone_flags(text)',
    'public.child_updates_pending_count()',
    'public.cohort_is_safe(uuid)',
    'public.is_donor_owner(uuid)',
    'public.is_locale_reviewer(text)',
    'public.is_published_orphan_folder(text)',
    'public.orphan_is_locked(uuid)',
    'public.orphan_trust(uuid)',
    'public.payment_admin_guard()',
    'public.pledge_in_office(uuid,uuid)',
    'public.staff_mfa_ok(text,date)',
    'public.unified_currency()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', _f);
  END LOOP;
END $$;
