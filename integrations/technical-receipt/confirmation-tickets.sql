-- Production database. Only the application server issues confirmations after Portal approval.
begin;
create schema if not exists production_receipt_private;
revoke all on schema production_receipt_private from public, anon, authenticated, service_role;

create table if not exists production_receipt_private.confirmation_tickets (
  digest bytea primary key check (octet_length(digest) = 32),
  peer_digest bytea not null check (octet_length(peer_digest) = 32),
  prod_id uuid not null, actor_id uuid not null, delivery_id uuid not null, version text not null,
  expires_at timestamptz not null default (clock_timestamp() + interval '90 seconds')
);
create index if not exists confirmation_ticket_expiry on production_receipt_private.confirmation_tickets(expires_at);
revoke all on production_receipt_private.confirmation_tickets from public, anon, authenticated, service_role;

create or replace function production_receipt_private.confirmation_scope(
  p_prod uuid, p_actor uuid, p_delivery uuid, p_version text
) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('company',p.company_id,'contract',c.contract_number,'prod',p.prod_number,
    'actor',a.id,'delivery',r.delivery_id,'version',r.version)
  from public.production_technical_receipts r
  join public.production_prods p on p.id=r.prod_id and p.company_id=r.company_id
    and p.external_id=r.order_id::text and p.external_source=r.source
  join public.production_contracts c on c.id=p.contract_id and c.company_id=p.company_id and c.active
  join public.profiles a on a.id=p_actor and a.company_id=p.company_id and a.status='active'
  where r.prod_id=p_prod and r.delivery_id=p_delivery and r.version=p_version
    and not exists (select from public.production_prod_lifecycle l where l.prod_id=p.id
      and (l.archived_at is not null or l.historical_recorded_at is not null))
    and not exists (select from public.production_contract_lifecycle l where l.contract_id=c.id and l.archived_at is not null)
    and (a.is_master or exists (
      select from public.user_roles u join public.roles role on role.id=u.role_id and role.company_id=u.company_id and role.active
      join public.role_permissions rp on rp.role_id=role.id and rp.company_id=role.company_id
      join public.permissions perm on perm.id=rp.permission_id
      where u.profile_id=a.id and u.company_id=a.company_id and perm.key='production.prods.receive_technical_order'
    ))
$$;
revoke all on function production_receipt_private.confirmation_scope(uuid,uuid,uuid,text) from public, anon, authenticated, service_role;

create or replace function public.production_issue_receipt_confirmation(
  p_prod uuid, p_actor uuid, p_delivery uuid, p_version text, p_digest text, p_peer_digest text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_peer_digest is null or p_peer_digest !~ '^[a-f0-9]{64}$' then
    return false;
  end if;
  if production_receipt_private.confirmation_scope(p_prod,p_actor,p_delivery,p_version) is null then return false; end if;
  delete from production_receipt_private.confirmation_tickets where expires_at <= clock_timestamp();
  insert into production_receipt_private.confirmation_tickets(digest,peer_digest,prod_id,actor_id,delivery_id,version)
  values(decode(p_digest,'hex'),decode(p_peer_digest,'hex'),p_prod,p_actor,p_delivery,p_version);
  return true;
end $$;
revoke all on function public.production_issue_receipt_confirmation(uuid,uuid,uuid,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.production_issue_receipt_confirmation(uuid,uuid,uuid,text,text,text) to service_role;

create or replace function production_receipt_private.redeem(p_ticket text, p_peer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare entry production_receipt_private.confirmation_tickets;
begin
  if p_ticket is null or p_ticket !~ '^[a-f0-9]{64}$' or p_peer is null or length(p_peer) not between 1 and 1024 then return null; end if;
  delete from production_receipt_private.confirmation_tickets
    where digest=sha256(convert_to(p_ticket,'UTF8')) and peer_digest=sha256(convert_to(p_peer,'UTF8'))
    and expires_at>clock_timestamp() returning * into entry;
  if not found then return null; end if;
  return production_receipt_private.confirmation_scope(entry.prod_id,entry.actor_id,entry.delivery_id,entry.version);
end $$;
revoke all on function production_receipt_private.redeem(text,text) from public, anon, authenticated, service_role;
grant usage on schema production_receipt_private to anon;
grant execute on function production_receipt_private.redeem(text,text) to anon;

-- The exposed RPC executes with the caller's normal role. Only the one-time redemption has private table access.
create or replace function public.production_redeem_receipt_confirmation(p_ticket text, p_peer text)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select production_receipt_private.redeem(p_ticket,p_peer);
$$;
revoke all on function public.production_redeem_receipt_confirmation(text,text) from public, anon, authenticated, service_role;
grant execute on function public.production_redeem_receipt_confirmation(text,text) to anon;
notify pgrst,'reload schema';
commit;
