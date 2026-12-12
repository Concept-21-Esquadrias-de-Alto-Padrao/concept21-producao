-- Technical database. Keep each installation's approved-order and revision calculations.
begin;
do $move$
begin
  if to_regprocedure('technical_receipt_private.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid)') is null then
    alter function public.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid) set schema technical_receipt_private;
  end if;
end $move$;
revoke all on function technical_receipt_private.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid)
  from public,anon,authenticated,service_role;

create or replace function public.technical_receipt_exchange(
  p_token text,p_company uuid,p_contract text,p_prod text,p_ack_delivery uuid default null,
  p_version text default null,p_actor uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_ack_delivery is not null or p_version is not null or p_actor is not null then
    raise exception 'A confirmação requer autorização da Produção pelo Portal.' using errcode='42501';
  end if;
  return technical_receipt_private.technical_receipt_exchange(p_token,p_company,p_contract,p_prod);
end $$;
revoke all on function public.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid) to anon,service_role;

create or replace function public.technical_confirm_production_receipt(
  p_token text,p_company uuid,p_contract text,p_prod text,p_ack_delivery uuid,p_version text,p_actor uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare maintenance boolean;
begin
  -- The originating operator is in Production. A maintenance window in Technical also applies to this channel.
  if to_regprocedure('portal_maintenance_private.enabled()') is not null then
    execute 'select portal_maintenance_private.enabled()' into maintenance;
    if maintenance is distinct from false then
      raise exception 'Técnico em manutenção' using errcode='55000';
    end if;
  end if;
  if p_ack_delivery is null or p_version is null or p_actor is null then
    raise exception 'Identificação da entrega incompleta' using errcode='22023';
  end if;
  return technical_receipt_private.technical_receipt_exchange(p_token,p_company,p_contract,p_prod,p_ack_delivery,p_version,p_actor);
end $$;
revoke all on function public.technical_confirm_production_receipt(text,uuid,text,text,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.technical_confirm_production_receipt(text,uuid,text,text,uuid,text,uuid) to service_role;
notify pgrst,'reload schema';
commit;
