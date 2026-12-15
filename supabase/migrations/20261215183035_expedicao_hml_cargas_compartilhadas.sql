-- Roteiros compartilhados da homologação, independentes do Transporte legado.
create table public.production_hml_load_routes (
  company_id uuid primary key references public.companies(id),
  revision integer not null check (revision > 0),
  state jsonb not null check (jsonb_typeof(state->'viagens') = 'array' and jsonb_typeof(state->'lembretes') = 'array'),
  request_id uuid not null,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.production_hml_load_routes enable row level security;
revoke all on public.production_hml_load_routes from public, anon, authenticated;
grant select,insert,update on public.production_hml_load_routes to service_role;

-- O catálogo contém apenas os dados de conferência. A via integral é lida por ID ao abrir o PDF.
create view public.production_hml_load_catalog with (security_invoker=true) as
select d.company_id,d.id,d.prod_id,d.number,d.created_at,
  coalesce(nullif(d.report->>'workName',''),nullif(c.work_name,''),d.report->>'client',c.contract_number) as work_name,
  c.contract_number, p.prod_number, coalesce((d.report->>'totalVolumes')::integer,0) as total_volumes,
  jsonb_typeof(d.report->'rows')='array' as has_copy,
  case when trip.obj->>'status'='cancelled' then 'cancelado'
       when trip.obj->>'status'='departed' or exists (
         select 1 from public.production_piece_dispatches m where m.company_id=d.company_id and m.romaneio=d.number and m.voided_at is null
       ) then 'expedido'
       when cl.archived_at is not null or pl.archived_at is not null or cl.historical_recorded_at is not null
         or pl.historical_recorded_at is not null or pl.state='cancelada' then 'indisponivel'
       when trip.obj->>'status'='reserved' then 'reservado'
       when exists (select 1 from public.production_romaneio_items i where i.company_id=d.company_id and i.romaneio_id=d.id)
         then 'emitido' else 'indisponivel' end as situation,
  coalesce((select jsonb_agg(jsonb_build_object('pieceCode',l->>'pieceCode','quantity',l->'quantity','volumes',l->'volumes',
    'materials',l->'materials') order by n)
    from jsonb_array_elements(case when jsonb_typeof(d.report->'rows')='array' then d.report->'rows' else '[]'::jsonb end)
    with ordinality as lines(l,n)),'[]'::jsonb) as lines,
  coalesce(d.report->'looseItems','[]'::jsonb) as extras
from public.production_romaneios d join public.production_prods p on p.id=d.prod_id and p.company_id=d.company_id
join public.production_contracts c on c.id=p.contract_id and c.company_id=d.company_id
left join public.production_prod_lifecycle pl on pl.prod_id=p.id and pl.company_id=d.company_id
left join public.production_contract_lifecycle cl on cl.contract_id=c.id and cl.company_id=d.company_id
left join public.production_expedition_trips t on t.prod_id=p.id and t.company_id=d.company_id
left join lateral (select obj from jsonb_array_elements(t.state->'trips') obj where obj->>'documentId'=d.id::text) trip on true;
revoke all on public.production_hml_load_catalog from public, anon, authenticated;
grant select on public.production_hml_load_catalog to service_role;

create function public.production_hml_load_commit(p_actor uuid,p_revision integer,p_request uuid,p_kind text,p_trip integer,p_number text,p_state jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare
  actor public.profiles; saved public.production_hml_load_routes; version_now integer;
  plan jsonb; prior jsonb; next_trip jsonb; doc record; rom text; native public.production_expedition_trips;
  original jsonb; prepared jsonb; ids uuid[]; allowed text[]; flag text;
begin
  if p_request is null or p_revision is null or p_kind is null or p_kind not in
    ('nova','editar','lembrete','rom','tirarRom','parada','mover','tirarParada','reservar','soltar','partir','visitar','receber','concluir')
    or jsonb_typeof(p_state->'viagens') is distinct from 'array' or jsonb_typeof(p_state->'lembretes') is distinct from 'array'
    then raise exception 'Operação de carga inválida.'; end if;
  select * into strict actor from public.profiles where id=p_actor and status='active';
  allowed:=case when p_kind in ('partir','receber','visitar','concluir') then array['production.shipping.manage']
           else array['production.pointing.perform','production.shipping.manage'] end;
  if not coalesce(actor.is_master,false) and not exists(select 1 from public.user_roles ur
    join public.roles r on r.id=ur.role_id and r.company_id=actor.company_id and r.active
    where ur.company_id=actor.company_id and ur.profile_id=p_actor and (r.is_master_role or exists (
    select 1 from public.role_permissions rp join public.permissions pm on pm.id=rp.permission_id
    where rp.company_id=actor.company_id and rp.role_id=r.id and pm.key=any(allowed)))) then
    raise exception 'Sem permissão para registrar esta movimentação.'; end if;
  -- O mesmo bloqueio usado pela emissão, pela saída e pelo cancelamento da Expedição.
  perform pg_advisory_xact_lock(hashtextextended(actor.company_id::text,721));
  select * into saved from public.production_hml_load_routes where company_id=actor.company_id for update;
  version_now:=coalesce(saved.revision,0);
  if saved.request_id=p_request then return version_now; end if;
  if p_revision<>version_now then raise exception 'A carga foi alterada em outra sessão. Confira a versão atualizada.' using errcode='40001'; end if;
  select j into next_trip from jsonb_array_elements(p_state->'viagens') j where (j->>'id')::int=p_trip;
  if p_kind='rom' then
    select situation into flag from public.production_hml_load_catalog where company_id=actor.company_id and number=p_number and has_copy;
    if flag is null or flag not in ('reservado','emitido') then raise exception 'Este romaneio não está disponível para embarque.'; end if;
  end if;
  if p_kind='partir' then
    select j into prior from jsonb_array_elements(saved.state->'viagens') j where (j->>'id')::int=p_trip;
    if prior->>'fase' is distinct from 'preparo' or next_trip->>'fase' is distinct from 'rota' then raise exception 'Confira a fase da viagem.'; end if;
    for rom in select num from jsonb_array_elements(prior->'paradas') p cross join lateral jsonb_array_elements_text(p->'romaneios') num order by num loop
      select * into doc from public.production_hml_load_catalog where number=rom and company_id=actor.company_id and has_copy;
      if not found or doc.situation not in ('reservado','emitido') then raise exception 'O romaneio % já saiu ou está indisponível. Revise a carga.',rom; end if;
      if doc.situation='reservado' then
        select * into strict native from public.production_expedition_trips where company_id=actor.company_id and prod_id=doc.prod_id;
        original:=native.state->'trips'->-1;
        if original->>'documentId' is distinct from doc.id::text or original->>'status' is distinct from 'reserved' then
          raise exception 'A reserva do romaneio % mudou.',rom; end if;
        prepared:=jsonb_set(native.state,array['trips',(jsonb_array_length(native.state->'trips')-1)::text],
          original||jsonb_build_object('status','departed','departedAt',clock_timestamp(),'departedBy',p_actor));
        perform public.production_expedition_commit(p_actor,doc.prod_id,native.version,'depart',prepared,null);
      else
        select array_agg(distinct ps.piece_id) into ids from public.production_romaneio_items i
        join public.production_prod_piece_stages ps on ps.id=i.piece_stage_id and ps.company_id=i.company_id and ps.prod_id=i.prod_id
        where i.company_id=actor.company_id and i.romaneio_id=doc.id and i.prod_id=doc.prod_id;
        if coalesce(cardinality(ids),0)=0 then raise exception 'Sem peças vinculadas ao romaneio %.',rom; end if;
        perform public.production_lifecycle_command(p_actor,doc.prod_id,'dispatch','Saída confirmada na montagem da carga',ids,rom);
      end if;
    end loop;
  end if;
  insert into public.production_hml_load_routes(company_id,revision,request_id,state,updated_by)
    values(actor.company_id,version_now+1,p_request,p_state,p_actor)
    on conflict(company_id) do update set revision=excluded.revision, request_id=excluded.request_id,
      state=excluded.state,updated_by=excluded.updated_by,updated_at=clock_timestamp();
  insert into public.audit_logs(company_id,entity,entity_id,action,user_id,after_data)
    values(actor.company_id,'production_hml_load_routes',actor.company_id,p_kind,actor.user_id,
           jsonb_build_object('carga',p_trip,'versao',version_now+1,'romaneio',p_number));
  return version_now+1;
end $$;
revoke all on function public.production_hml_load_commit(uuid,integer,uuid,text,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.production_hml_load_commit(uuid,integer,uuid,text,integer,text,jsonb) to service_role;
