begin;
-- The central checker can verify only the caller's explicitly enrolled Production link.
create or replace function corporate_gate_private.matches_active_link(expected_link uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.corporate_gate_subjects s
    where s.auth_user_id = (select auth.uid()) and s.portal_link_id = expected_link and s.allowed
  )
$$;
revoke all on function corporate_gate_private.matches_active_link(uuid) from public, anon, authenticated;
grant execute on function corporate_gate_private.matches_active_link(uuid) to authenticated;

create or replace function public.production_pilot_link_active(expected_link uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select corporate_gate_private.matches_active_link(expected_link)
$$;
revoke all on function public.production_pilot_link_active(uuid) from public, anon, authenticated;
grant execute on function public.production_pilot_link_active(uuid) to authenticated;
commit;
