alter table public.production_prods add column if not exists technical_order_received_on date;
insert into public.permissions(key,description) values ('production.prods.receive_technical_order','Receber e vincular ordem técnica à PROD programada') on conflict(key) do nothing;
create table public.production_technical_receipts (
  prod_id uuid primary key references public.production_prods(id),
  company_id uuid not null references public.companies(id),
  source text not null, order_id uuid not null, delivery_id uuid not null,
  order_number text not null, revision text not null, version text not null,
  linked_by uuid not null references public.profiles(id), linked_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique (company_id,source,order_id)
);
alter table public.production_technical_receipts enable row level security;
revoke all on public.production_technical_receipts from public,anon,authenticated;
grant select,insert,update on public.production_technical_receipts to service_role;
create unique index production_prods_technical_order_unique on public.production_prods(company_id,external_source,external_id)
  where external_source like 'tecnico:%' and external_id is not null;

create or replace function public.production_receive_technical_order(p_prod uuid,p_actor uuid,p_manifest jsonb,p_received date)
returns public.production_technical_receipts language plpgsql security definer set search_path='' as $$
declare lot public.production_prods; actor public.profiles; receipt public.production_technical_receipts;
  contract text; saved_date date; expected jsonb; actual jsonb; order_key uuid:=(p_manifest->>'orderId')::uuid;
begin
  select * into strict actor from public.profiles where id=p_actor and status='active';
  if not actor.is_master and not exists(select from public.user_roles u join public.roles r on r.id=u.role_id and r.company_id=u.company_id and r.active
    join public.role_permissions g on g.role_id=r.id and g.company_id=r.company_id join public.permissions k on k.id=g.permission_id
    where u.profile_id=p_actor and u.company_id=actor.company_id and k.key='production.prods.receive_technical_order')
  then raise exception 'Sem permissão de recebimento'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor.company_id::text||order_key::text,721));
  select * into strict lot from public.production_prods where id=p_prod and company_id=actor.company_id for update;
  select contract_number into strict contract from public.production_contracts where id=lot.contract_id and company_id=actor.company_id and active;
  if exists(select from public.production_prod_lifecycle where prod_id=p_prod and (archived_at is not null or historical_recorded_at is not null))
    or exists(select from public.production_contract_lifecycle where contract_id=lot.contract_id and archived_at is not null)
    then raise exception 'PROD ou contrato arquivado ou encerrado'; end if;
  if p_manifest->>'contract' is distinct from contract or p_manifest->>'prod' is distinct from lot.prod_number::text
    or (p_manifest->>'verified')::boolean is not true or order_key is null
    or coalesce(p_manifest->>'source','') !~ '^tecnico:[a-f0-9-]{36}$' then raise exception 'Ordem ou medidas exigem conferência'; end if;
  if (lot.external_source is not null or lot.external_id is not null) and
    (lot.external_source is distinct from p_manifest->>'source' or lot.external_id is distinct from order_key::text)
    then raise exception 'A PROD já possui outra referência'; end if;
  select * into receipt from public.production_technical_receipts where prod_id=p_prod;
  if found and (receipt.version is distinct from p_manifest->>'version' or receipt.delivery_id is distinct from (p_manifest->>'deliveryId')::uuid)
    then raise exception 'A revisão ou entrega mudou. Conferência necessária'; end if;
  select jsonb_agg(jsonb_build_array(piece_code,quantity,width_mm,height_mm) order by piece_code) into actual
    from public.production_prod_pieces where prod_id=p_prod and company_id=actor.company_id;
  select jsonb_agg(jsonb_build_array(x->>'code',(x->>'qty')::numeric,(x->>'w')::numeric,(x->>'h')::numeric) order by x->>'code') into expected
    from jsonb_array_elements(p_manifest->'parts') x;
  if actual is null or actual is distinct from expected or exists(select from jsonb_array_elements(expected) x group by x->>0 having count(*)>1)
    then raise exception 'Código, quantidade ou medidas divergentes. Confira a lista da PROD'; end if;
  if receipt.prod_id is not null then return receipt; end if;
  if lot.technical_order_received_on is not null and p_received is distinct from lot.technical_order_received_on
    then raise exception 'A data de recebimento mudou. Atualize a ficha'; end if;
  saved_date:=coalesce(lot.technical_order_received_on,p_received);
  if saved_date is null or saved_date>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe uma data de recebimento válida'; end if;
  insert into public.production_technical_receipts(prod_id,company_id,source,order_id,delivery_id,order_number,revision,version,linked_by)
    values(p_prod,actor.company_id,p_manifest->>'source',order_key,(p_manifest->>'deliveryId')::uuid,
      p_manifest->>'orderNumber',coalesce(p_manifest->>'revision','0'),p_manifest->>'version',p_actor) returning * into receipt;
  if (lot.external_source,lot.external_id,lot.technical_order_received_on) is distinct from (receipt.source,order_key::text,saved_date) then
    update public.production_prods set external_source=receipt.source,external_id=order_key::text,technical_order_received_on=saved_date where id=p_prod;
  end if;
  return receipt;
end $$;
revoke all on function public.production_receive_technical_order(uuid,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.production_receive_technical_order(uuid,uuid,jsonb,date) to service_role;
