create schema if not exists factory_progress_private;
revoke all on schema factory_progress_private from public, anon, authenticated;
create table factory_progress_private.read_peers (
  production_company uuid not null references public.companies(id),
  technical_company uuid not null,
  signing_key bytea not null check (octet_length(signing_key)=32),
  primary key (production_company,technical_company)
);
alter table factory_progress_private.read_peers enable row level security;
revoke all on factory_progress_private.read_peers from public, anon, authenticated, service_role;

-- Private projection receives an exact local PROD only after validation of the order link.
create function factory_progress_private.project_order(p_company uuid,p_prod uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
with pieces as (
  select p.id,p.piece_code,p.quantity,p.sort_order,p.released_to_production,
    production_lifecycle_private.piece_manufactured(p.id) as manufactured
  from public.production_prod_pieces p
  where p.company_id=p_company and p.prod_id=p_prod and not exists (
    select 1 from public.production_piece_dispositions c where c.company_id=p_company
      and c.prod_id=p_prod and c.piece_id=p.id and c.cancelled_at is not null)
), dispatch as (
  select d.piece_id,d.romaneio as number,max(d.departed_at) at,sum(d.quantity)::integer qty
  from public.production_piece_dispatches d join pieces p on p.id=d.piece_id
  where d.company_id=p_company and d.prod_id=p_prod and d.voided_at is null and d.departed_at is not null
  group by d.piece_id,d.romaneio
), component_trips as (
  select st.piece_id, doc.number, (trip->>'departedAt')::timestamptz at,
    not (coalesce(trip->'finalStageIds','[]') ? (part->>'stageId')) as partial,
    (select jsonb_agg(jsonb_build_object('name',line->>'name','qty',(line->>'qty')::numeric) order by seq)
       from jsonb_array_elements(part->'lines') with ordinality lines(line,seq)
       where (line->>'qty')::numeric > 0) as components
  from public.production_expedition_trips x
  cross join lateral jsonb_array_elements(x.state->'trips') trip
  join public.production_romaneios doc on doc.company_id=x.company_id and doc.prod_id=x.prod_id and doc.id::text=trip->>'documentId'
  cross join lateral jsonb_array_elements(trip->'pieces') part
  join public.production_prod_piece_stages st on st.company_id=x.company_id and st.prod_id=x.prod_id and st.id::text=part->>'stageId'
  join pieces p on p.id=st.piece_id
  where x.company_id=p_company and x.prod_id=p_prod and trip->>'status'='departed' and trip->>'departedAt' is not null
), history as (
  select coalesce(d.piece_id,t.piece_id) piece_id,coalesce(d.number,t.number) as number,
    coalesce(d.at,t.at) as at,coalesce(d.qty,0) as qty,coalesce(t.components,'[]') as components
  from dispatch d full join component_trips t on t.piece_id=d.piece_id and t.number=d.number
  -- A final trip with a voided dispatch is not a current physical departure.
  where d.piece_id is not null or t.partial
), rows as (
  select p.*,least(p.quantity,coalesce(h.shipped,0)) shipped,coalesce(h.trips,'[]') trips,
    case when coalesce(h.shipped,0)>=p.quantity then 'Expedida'
      when not p.released_to_production then 'Aguardando liberação de corte'
      when p.manufactured then 'Expedição'
      else coalesce(s.name,'Etapa a conferir') end as stage,
    case when coalesce(h.shipped,0)>=p.quantity then 'concluida'
      when not p.released_to_production then 'aguardando'
      when s.archived then 'arquivada'
      when s.id is null and not p.manufactured then 'sem_apontamento'
      else coalesce(s.status,'aguardando') end as stage_status
  from pieces p
  left join lateral (
    select sum(qty)::int shipped,jsonb_agg(jsonb_build_object('number',number,'at',at,'qty',qty,
      'components',components) order by at,number) trips from history where piece_id=p.id
  ) h on true
  left join lateral (
    select s.name,ps.id,ps.status, ar.piece_stage_id is not null as archived
    from public.production_stages s
    left join public.production_prod_piece_stages ps on ps.company_id=s.company_id and ps.stage_id=s.id
      and ps.prod_id=p_prod and ps.piece_id=p.id
    left join public.production_expedition_archives ar on ar.piece_stage_id=ps.id and ar.restored_at is null
    where s.company_id=p_company and s.sort_order between 5 and 9
      and (ps.id is null or ar.piece_stage_id is not null or ps.completed_at is null
        or nullif(trim(ps.blockers),'') is not null or ps.status not in ('concluida','nao_aplicavel'))
    order by s.sort_order limit 1
  ) s on true
)
select jsonb_build_object('state','linked','total',coalesce(sum(quantity),0),
  'manufactured',coalesce(sum(quantity) filter(where manufactured),0),'shipped',coalesce(sum(shipped),0),
  'pieces',coalesce(jsonb_agg(jsonb_build_object('code',piece_code,'quantity',quantity,'stage',stage,
    'stageStatus',stage_status,'manufactured',manufactured,'shipped',shipped,'trips',trips)
    order by sort_order,piece_code,id),'[]')) from rows;
$$;
revoke all on function factory_progress_private.project_order(uuid,uuid) from public,anon,authenticated;

create function factory_progress_private.read_ticket(p_payload text,p_signature text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  claim jsonb;
  secret bytea;
  expected bytea;
  deadline bigint;
  second_now bigint := floor(extract(epoch from statement_timestamp()))::bigint;
  source_company uuid;
  target_company uuid;
  matches integer;
  linked record;
begin
  if p_payload is null or octet_length(p_payload)>1200 or p_signature is null or p_signature !~ '^[a-f0-9]{64}$' then
    raise exception 'Consulta não autorizada' using errcode='42501';
  end if;
  claim:=p_payload::jsonb;
  source_company:=(claim->>'source')::uuid;
  target_company:=(claim->>'target')::uuid;
  deadline:=(claim->>'expires')::bigint;
  select signing_key into secret from factory_progress_private.read_peers
    where technical_company=source_company and production_company=target_company;
  expected:=extensions.hmac(convert_to(p_payload,'UTF8'),secret,'sha256');
  if claim->>'purpose' is distinct from 'technical.factory-progress.v1' or deadline is null
    or deadline<=second_now or deadline>second_now+65 or expected is null
    or extensions.digest(expected,'sha256')<>extensions.digest(decode(p_signature,'hex'),'sha256') then
    raise exception 'Consulta não autorizada' using errcode='42501';
  end if;
  select count(*) into matches from public.production_technical_receipts r where r.company_id=target_company
    and r.source='tecnico:'||source_company and r.order_id=(claim->>'order')::uuid;
  if matches=0 then return jsonb_build_object('state','unlinked'); end if;
  if matches<>1 then return jsonb_build_object('state','revision'); end if;
  select r.prod_id,r.delivery_id,r.revision,l.archived_at,l.historical_recorded_at,l.state as lifecycle_state into strict linked
    from public.production_technical_receipts r
    join public.production_prods p on p.id=r.prod_id and p.company_id=r.company_id
    left join public.production_prod_lifecycle l on l.prod_id=p.id and l.company_id=p.company_id
    where r.company_id=target_company and r.source='tecnico:'||source_company and r.order_id=(claim->>'order')::uuid;
  if linked.delivery_id is distinct from (claim->>'delivery')::uuid
    or (linked.revision is distinct from claim->>'revision' and
      (case when linked.revision ~ '^\d{4}-\d\d-\d\dT' then linked.revision::timestamptz
       else null end is distinct from (claim->>'approvedAt')::timestamptz)) then
    return jsonb_build_object('state','revision');
  end if;
  if linked.archived_at is not null or linked.historical_recorded_at is not null then
    return jsonb_build_object('state','historical');
  end if;
  if linked.lifecycle_state='cancelada' then return jsonb_build_object('state','cancelled'); end if;
  return factory_progress_private.project_order(target_company,linked.prod_id);
exception when invalid_text_representation or datetime_field_overflow then
  raise exception 'Consulta não autorizada' using errcode='42501';
end $$;
revoke all on function factory_progress_private.read_ticket(text,text) from public,anon,authenticated;
grant usage on schema factory_progress_private to anon;
grant execute on function factory_progress_private.read_ticket(text,text) to anon;
create function public.production_read_factory_progress(p_payload text,p_signature text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select factory_progress_private.read_ticket(p_payload,p_signature);
$$;
revoke all on function public.production_read_factory_progress(text,text) from public,anon,authenticated;
grant execute on function public.production_read_factory_progress(text,text) to anon;
