-- Uma versão por PROD. Somente o servidor autenticado monta estado e relatório.
-- Os romaneios e vínculos do fluxo anterior continuam imutáveis.
begin;

create table public.production_expedition_trips (
  prod_id uuid primary key references public.production_prods(id) on delete restrict,
  company_id uuid not null references public.companies(id),
  version integer not null check (version > 0),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.production_expedition_trips enable row level security;
revoke all on public.production_expedition_trips from public, anon, authenticated, service_role;
grant select on public.production_expedition_trips to service_role;

-- Os ambientes que já têm as proteções do Portal mantêm as mesmas barreiras.
do $guards$
begin
  if to_regprocedure('platform_identity_private.guard_write()') is not null then
    create trigger platform_identity_write before insert or update or delete on public.production_expedition_trips
      for each statement execute function platform_identity_private.guard_write();
  end if;
  if to_regprocedure('portal_maintenance_private.guard_write()') is not null then
    create trigger portal_maintenance_write before insert or update or delete on public.production_expedition_trips
      for each statement execute function portal_maintenance_private.guard_write();
  end if;
end $guards$;

-- Não deixar uma versão anterior do cliente emitir outra vez ou concluir uma
-- peça que está reservada ou tem saldo. Não alterar o histórico já vinculado.
create function production_lifecycle_private.guard_expedition_trip()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  target_stage uuid;
  target_document uuid;
  saved jsonb;
begin
  if tg_table_name = 'production_romaneio_items' then
    target_stage := new.piece_stage_id;
    target_document := new.romaneio_id;
  else
    if (new.status is not distinct from old.status or new.status not in ('concluida','nao_aplicavel'))
       and new.load_volume_count is not distinct from old.load_volume_count
       and new.load_checklist is not distinct from old.load_checklist then
      return new;
    end if;
    target_stage := new.id;
  end if;
  select t.state into saved from public.production_expedition_trips t where t.prod_id = new.prod_id;
  if not found then return new; end if;
  if exists (
    select 1 from jsonb_array_elements(saved->'trips') tr
    where tr->>'status' in ('reserved','departed')
      and tr->'pieces' @> jsonb_build_array(jsonb_build_object('stageId',target_stage))
  ) and not exists (
    select 1 from jsonb_array_elements(saved->'trips') tr
    where tr->>'status'='departed' and (tr->'finalStageIds') ? target_stage::text
      and (target_document is null or tr->>'documentId'=target_document::text)
  ) then
    raise exception 'Peça vinculada a uma viagem. Confirme a saída ou cancele a reserva na Expedição.';
  end if;
  return new;
end $$;
revoke all on function production_lifecycle_private.guard_expedition_trip() from public, anon, authenticated;
create trigger guard_trip_romaneio before insert on public.production_romaneio_items
  for each row execute function production_lifecycle_private.guard_expedition_trip();
create trigger guard_trip_stage before update of status,load_volume_count,load_checklist on public.production_prod_piece_stages
  for each row execute function production_lifecycle_private.guard_expedition_trip();

-- O papel service_role não tem escrita direta no novo registro. A função
-- recebe apenas dados já validados no servidor, sem PIN ou credenciais.
create function public.production_expedition_commit(
  p_actor uuid, p_prod uuid, p_version integer, p_kind text, p_state jsonb, p_report jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.profiles;
  company uuid;
  permission_key text;
  previous jsonb;
  previous_version integer;
  history jsonb;
  trips jsonb;
  trip jsonb;
  prior_trip jsonb;
  trip_index integer;
  change_count integer := 0;
  returned jsonb;
  slot integer;
  stage_ids uuid[];
  finished uuid[];
  piece_ids uuid[];
  operator_id_main uuid;
  participants uuid[];
  document_id uuid;
  document_number text;
  current_year integer;
  next_number integer;
  measured_volumes integer;
  session_id uuid;
  happened timestamptz;
  memo text;
  aggregate_stage record;
  expedition_id uuid;
  selected jsonb;
begin
  if p_kind is null or p_kind not in ('save','reserve','depart','cancel','return') or
     p_version is null or p_version < 0 or jsonb_typeof(p_state->'trips') is distinct from 'array' or
     jsonb_typeof(p_state->'draft'->'pieces') is distinct from 'array' or
     jsonb_typeof(p_state->'draft'->'extras') is distinct from 'array' or
     jsonb_typeof(p_state->'draft'->'tools') is distinct from 'array' or
     (p_kind <> 'reserve' and p_report is not null) then
    raise exception 'Dados da viagem inválidos.';
  end if;
  select * into actor from public.profiles where id=p_actor and status='active';
  if not found then raise exception 'Perfil ativo obrigatório.'; end if;
  company := actor.company_id;
  permission_key := case when p_kind in ('depart','return') then 'production.shipping.manage'
                         else 'production.pointing.perform' end;
  if not coalesce(actor.is_master,false) and not exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id=ur.role_id and r.company_id=company and r.active
    where ur.profile_id=p_actor and ur.company_id=company and
      (r.is_master_role or exists (
        select 1 from public.role_permissions rp join public.permissions pm on pm.id=rp.permission_id
        where rp.role_id=r.id and rp.company_id=company and pm.key=permission_key
      ))
  ) then raise exception 'Sem permissão para esta operação.'; end if;

  -- Mesma ordem de bloqueio do ciclo de vida e da emissão numerada.
  perform pg_advisory_xact_lock(hashtextextended(company::text,721));
  if not exists (
    select 1 from public.production_prods p
    join public.production_contracts c on c.id=p.contract_id and c.company_id=company
    left join public.production_prod_lifecycle pl on pl.prod_id=p.id
    left join public.production_contract_lifecycle cl on cl.contract_id=c.id
    where p.id=p_prod and p.company_id=company and (p_kind='return' or
      (pl.archived_at is null and cl.archived_at is null and pl.historical_recorded_at is null
       and cl.historical_recorded_at is null and pl.state is distinct from 'cancelada'))
  ) then raise exception 'PROD indisponível nesta empresa.'; end if;
  select t.state, t.version into previous, previous_version
    from public.production_expedition_trips t where t.prod_id=p_prod and t.company_id=company for update;
  if not found then
    previous_version := 0;
    previous := '{"draft":{"pieces":[],"extras":[],"tools":[]},"trips":[]}';
  end if;
  if previous_version <> p_version then
    raise exception 'Esta carga foi alterada em outro dispositivo. Atualize a página antes de continuar.';
  end if;
  history := previous->'trips';
  trips := p_state->'trips';
  trip_index := jsonb_array_length(trips)-1;
  trip := trips->-1;
  prior_trip := history->-1;
  happened := clock_timestamp();
  -- A tela pode incorporar novas peças liberadas entre duas operações.
  -- Cancelar e devolver não alteram a composição salva no banco.
  if p_kind in ('cancel','return') then
    p_state := jsonb_set(p_state,'{draft}',previous->'draft');
  end if;

  if p_kind='save' then
    if history <> trips or prior_trip->>'status'='reserved' then
      raise exception 'Não altere o histórico nem uma reserva existente.';
    end if;
  elsif p_kind='reserve' then
    if trip_index<>jsonb_array_length(history) or trips - (-1) <> history or prior_trip->>'status'='reserved'
       or trip->>'status' is distinct from 'reserved' or (trip->>'actorId')::uuid is distinct from p_actor
       or (trip->>'sequence')::integer is distinct from trip_index+1 or trip->'returns' is distinct from '[]'::jsonb
       or trip ?| array['number','documentId','cancelledBy','departedBy'] then
      raise exception 'Reserva duplicada ou inválida.';
    end if;
  elsif p_kind in ('depart','cancel') then
    if prior_trip->>'status' is distinct from 'reserved' or trip_index<>jsonb_array_length(history)-1
       or trips - (-1) <> history - (-1) then
      raise exception 'A reserva não está mais disponível.';
    end if;
    if p_kind='depart' and (
       trip->>'status' is distinct from 'departed' or (trip->>'departedBy')::uuid is distinct from p_actor
       or trip - array['status','departedBy','departedAt'] is distinct from prior_trip - 'status'
    ) then raise exception 'A saída deve corresponder à reserva original.'; end if;
    if p_kind='cancel' and (
       trip->>'status' is distinct from 'cancelled' or (trip->>'cancelledBy')::uuid is distinct from p_actor
       or nullif(trim(trip->>'reason'),'') is null
       or trip - array['status','cancelledBy','cancelledAt','reason'] is distinct from prior_trip - 'status'
    ) then raise exception 'Cancelamento inválido.'; end if;
  else
    -- A devolução de ferramentas é independente da saída de materiais e pode
    -- complementar uma viagem mais antiga, inclusive após arquivamento.
    if jsonb_array_length(history)<>jsonb_array_length(trips) then
      raise exception 'Histórico de devolução inválido.';
    end if;
    for slot in 0..trip_index loop
      if trips->slot = history->slot then continue; end if;
      change_count := change_count + 1;
      trip := trips->slot;
      prior_trip := history->slot;
      returned := trip->'returns'->-1;
      if trip->>'status' is distinct from 'departed' or trip-'returns' is distinct from prior_trip-'returns'
         or jsonb_typeof(trip->'returns') is distinct from 'array'
         or (trip->'returns') - (-1) is distinct from prior_trip->'returns'
         or (returned->>'actorId')::uuid is distinct from p_actor or coalesce((returned->>'qty')::int,0)<=0
         or (select sum((r->>'qty')::int) from jsonb_array_elements(trip->'returns') r where r->>'name'=returned->>'name')
          > coalesce((select sum((t->>'qty')::int) from jsonb_array_elements(trip->'tools') t where t->>'name'=returned->>'name'),0)
         or nullif(trim(returned->>'name'),'') is null then
        raise exception 'Devolução inválida ou superior à quantidade enviada.';
      end if;
    end loop;
    if change_count<>1 then raise exception 'Informe uma devolução por vez.'; end if;
  end if;

  if p_kind in ('save','reserve','depart') then
    select s.id into strict expedition_id from public.production_stages s
      where s.company_id=company and s.active and s.sort_order=9;
    selected := case when p_kind='save' then p_state->'draft' else trip end;
    if jsonb_typeof(selected->'pieces') is distinct from 'array'
       or jsonb_typeof(selected->'extras') is distinct from 'array'
       or jsonb_typeof(selected->'tools') is distinct from 'array' then
      raise exception 'Composição da viagem inválida.';
    end if;
    stage_ids := array(select (item->>'stageId')::uuid from jsonb_array_elements(selected->'pieces') item);
    if array_position(stage_ids,null) is not null
       or cardinality(stage_ids)<>(select count(distinct x) from unnest(stage_ids) x)
       or (p_kind<>'save' and cardinality(stage_ids)>500) then
      raise exception 'Seleção de peças inválida.';
    end if;
    perform 1 from public.production_prod_piece_stages ps
      where ps.company_id=company and ps.prod_id=p_prod and ps.id=any(stage_ids) order by ps.id for update;
    if cardinality(stage_ids) <> (
      select count(*) from public.production_prod_piece_stages ps
      join public.production_prod_pieces p on p.id=ps.piece_id and p.company_id=company and p.prod_id=p_prod
      where ps.id=any(stage_ids) and ps.stage_id=expedition_id and ps.company_id=company and ps.prod_id=p_prod
        and (
          (p_kind='save' and exists (
             select 1 from jsonb_array_elements(previous->'draft'->'pieces') old_piece
             where old_piece->>'stageId'=ps.id::text and old_piece in (select jsonb_array_elements(selected->'pieces'))
          )) or (
        ps.status not in ('concluida','nao_aplicavel')
        and not exists(select 1 from public.production_piece_dispositions d where d.piece_id=p.id and d.cancelled_at is not null)
        and not exists(select 1 from public.production_expedition_archives a where a.piece_stage_id=ps.id and a.restored_at is null)
        and not exists(select 1 from public.production_romaneio_items i where i.piece_stage_id=ps.id)
        and not exists(select 1 from public.production_piece_dispatches d where d.piece_id=p.id and d.voided_at is null)
        and (p_kind='save' or production_lifecycle_private.piece_manufactured(p.id))
        ))
    ) then raise exception 'Peça indisponível, já incluída em romaneio ou com fabricação pendente.'; end if;
  end if;

  if p_kind in ('reserve','depart') then
    if jsonb_typeof(trip->'participantIds') is distinct from 'array'
       or jsonb_typeof(trip->'finalStageIds') is distinct from 'array' then
      raise exception 'Faltam participantes ou confirmação das peças.';
    end if;
    operator_id_main := (trip->>'operatorId')::uuid;
    participants := array(select v::uuid from jsonb_array_elements_text(trip->'participantIds') v);
    if not exists (
      select 1 from public.production_operators o
      join public.production_operator_stages os on os.company_id=company and os.operator_id=o.id and os.stage_id=expedition_id
      where o.company_id=company and o.id=operator_id_main and o.active
    ) or operator_id_main=any(participants) or cardinality(participants)<>(
      select count(*) from public.production_operators o where o.company_id=company and o.id=any(participants) and o.active
    ) then raise exception 'Operador sem liberação para a Expedição ou participante inválido.'; end if;
    finished := array(select v::uuid from jsonb_array_elements_text(trip->'finalStageIds') v);
    if not finished <@ stage_ids or cardinality(finished)<>(select count(distinct x) from unnest(finished) x) then
      raise exception 'Conclusão fora da carga.';
    end if;
    if cardinality(stage_ids)>0 and production_lifecycle_private.blockers(p_prod)>0 then
      raise exception 'Resolva as pendências da PROD antes de expedir.'; end if;

    -- O modelo calcula os saldos por componente. Reconfira no banco o conjunto
    -- que chegou a zero, usando somente envios efetivos e a seleção atual.
    if exists(
      with sent as (
        select p->>'stageId' as sid, l->>'id' as lid, sum((l->>'qty')::int) as qty
        from jsonb_array_elements(history) t
        cross join lateral jsonb_array_elements(t->'pieces') p
        cross join lateral jsonb_array_elements(p->'lines') l
        where t->>'status'='departed'
        group by 1,2
      ), balances as (
        select (p->>'stageId')::uuid as sid, (p->>'volumes')::integer as vols,
               l->>'id' as lid, (l->>'planned')::integer as planned, (l->>'qty')::integer as qty,
               coalesce(sent.qty,0)+(l->>'qty')::integer as total
        from jsonb_array_elements(trip->'pieces') p
        left join lateral jsonb_array_elements(p->'lines') l on true
        left join sent on sent.sid=p->>'stageId' and sent.lid=l->>'id'
      )
      select 1 from balances group by sid having
        count(distinct lid)<>count(*) or min(coalesce(vols,0))<1 or min(coalesce(qty,-1))<0
        or max(qty)<=0 or bool_or(total>planned)
        or (sid=any(finished)) is distinct from bool_and(planned is not null and total=planned)
    ) then raise exception 'As quantidades não conferem com o saldo da peça.'; end if;

    select coalesce(sum((v->>'volumes')::int),0) into measured_volumes
      from jsonb_array_elements((trip->'pieces') || (trip->'extras')) v;
    if exists(select 1 from jsonb_array_elements(trip->'extras') e
              where coalesce((e->>'volumes')::int,-1)<0 or coalesce((e->>'qty')::int,0)<1)
       or (measured_volumes=0 and (jsonb_array_length(trip->'extras')>0 or jsonb_array_length(trip->'tools')=0)) then
      raise exception 'Informe quantidades e volumes da carga.';
    end if;
    if p_kind='reserve' then
      if measured_volumes>0 then
        if jsonb_typeof(p_report) is distinct from 'object' or jsonb_typeof(p_report->'rows') is distinct from 'array'
          or jsonb_array_length(p_report->'rows')<>cardinality(stage_ids)
          or (p_report->>'totalVolumes')::integer is distinct from measured_volumes then
          raise exception 'Romaneio incompatível com a carga.';
        end if;
        current_year := extract(year from happened at time zone 'America/Sao_Paulo')::integer;
        perform pg_advisory_xact_lock(hashtextextended(company::text || ':' || current_year::text,8821));
        select coalesce(max(r.sequence_number),0)+1 into next_number
          from public.production_romaneios r where r.company_id=company and r.issue_year=current_year;
        if next_number>999999 then raise exception 'Limite anual de romaneios atingido.'; end if;
        document_number := 'ROM-' || current_year::text || '-' || lpad(next_number::text,6,'0');
        insert into public.production_romaneios(company_id,prod_id,issue_year,sequence_number,number,report,created_by)
          values(company,p_prod,current_year,next_number,document_number,
                 p_report || jsonb_build_object('romaneioNumber',document_number),p_actor)
          returning id into document_id;
        trip := trip || jsonb_build_object('number',document_number,'documentId',document_id);
        p_state := jsonb_set(p_state,array['trips',trip_index::text],trip);
      elsif p_report is not null then
        raise exception 'Uma viagem só de ferramentas não emite romaneio de materiais.';
      end if;
    elsif measured_volumes>0 then
      document_id := (trip->>'documentId')::uuid;
      document_number := trip->>'number';
      if not exists(select 1 from public.production_romaneios r where r.id=document_id and r.company_id=company
                  and r.prod_id=p_prod and r.number=document_number) then
        raise exception 'Romaneio da reserva não localizado.';
      end if;
    end if;
  end if;

  -- As guardas enxergam a transição dentro desta mesma transação. Qualquer
  -- falha no apontamento ou no despacho desfaz a transição inteira.
  insert into public.production_expedition_trips as saved(prod_id,company_id,version,state,updated_at)
    values(p_prod,company,p_version+1,p_state,happened)
    on conflict (prod_id) do update set version=excluded.version,state=excluded.state,updated_at=excluded.updated_at
    where saved.version=p_version and saved.company_id=company;
  if not found then raise exception 'Esta carga foi alterada. Atualize a página.'; end if;

  if p_kind='depart' and cardinality(finished)>0 then
    memo := concat_ws(' · ',document_number,nullif(trim(trip->>'notes'),''));
    insert into public.production_romaneio_items(romaneio_id,company_id,prod_id,piece_stage_id)
      select document_id,company,p_prod,x from unnest(finished) x;
    insert into public.production_pointing_sessions(
      company_id,prod_ids,stage_id,operator_id,session_profile_id,auth_user_id,action,event_at,
      productive_seconds_delta,paused_seconds_delta,piece_count,notes
    ) values(company,array[p_prod],expedition_id,operator_id_main,p_actor,actor.user_id,'concluir',happened,
             0,0,cardinality(finished),memo)
      returning id into session_id;
    if cardinality(participants)>0 then
      insert into public.production_pointing_session_participants(company_id,pointing_session_id,operator_id)
        select company,session_id,participant from unnest(participants) participant;
    end if;
    with totals as (
      select (p->>'stageId')::uuid as sid,sum((p->>'volumes')::int)::int as vols
      from jsonb_array_elements(trips) t cross join lateral jsonb_array_elements(t->'pieces') p
      where t->>'status'='departed' and (p->>'stageId')::uuid=any(finished) group by 1
    )
    update public.production_prod_piece_stages ps
       set status='concluida',started_at=null,completed_at=happened,total_productive_seconds=0,total_paused_seconds=0,
           current_operator_id=operator_id_main,last_action='concluir',last_action_at=happened,notes=memo,blockers=null,
           load_volume_count=totals.vols,load_checked_at=happened,load_checked_by=actor.user_id
      from totals where ps.id=totals.sid and ps.company_id=company and ps.prod_id=p_prod and ps.stage_id=expedition_id;
    insert into public.production_stage_time_entries(
      company_id,pointing_session_id,prod_id,piece_id,stage_id,piece_stage_id,operator_id,
      session_profile_id,auth_user_id,action,event_at,productive_seconds_delta,paused_seconds_delta,notes
    )
      select company,session_id,p_prod,ps.piece_id,expedition_id,ps.id,operator_id_main,
             p_actor,actor.user_id,'concluir',happened,0,0,memo
      from public.production_prod_piece_stages ps where ps.id=any(finished) and ps.company_id=company and ps.prod_id=p_prod;
    piece_ids := array(select ps.piece_id from public.production_prod_piece_stages ps where ps.id=any(finished));

    -- Mesmo cálculo de refreshProdStageFromPieces, antes da saída física.
    select case when bool_and(ps.status in ('concluida','nao_aplicavel')) then 'concluida'
                when bool_or(ps.status='com_pendencia') then 'com_pendencia'
                when bool_or(ps.status='pausada') then 'pausada'
                when bool_or(ps.status='em_andamento') then 'em_andamento'
                when bool_or(ps.status='aguardando') then 'aguardando' else 'nao_iniciada' end as status,
           min(ps.started_at) as started_at, max(ps.completed_at) as completed_at
      into aggregate_stage from public.production_prod_piece_stages ps
      where ps.company_id=company and ps.prod_id=p_prod and ps.stage_id=expedition_id;
    update public.production_prod_stages
       set status=aggregate_stage.status,started_at=aggregate_stage.started_at,
           completed_at=case when aggregate_stage.status='concluida' then coalesce(aggregate_stage.completed_at,happened) end,
           last_updated_by=actor.user_id,last_updated_at=happened
      where company_id=company and prod_id=p_prod and stage_id=expedition_id;
    update public.production_prods set current_stage_id=expedition_id where id=p_prod and company_id=company;
    perform public.production_lifecycle_command(p_actor,p_prod,'dispatch',
      'Saída física confirmada na Expedição',piece_ids,document_number);
  end if;

  insert into public.audit_logs(company_id,entity,entity_id,action,user_id,before_data,after_data)
    values(company,'production_expedition_trips',p_prod,p_kind,actor.user_id,
      jsonb_build_object('version',p_version),
      jsonb_build_object('version',p_version+1,'actor',p_actor,'sequence',trip->'sequence',
                         'romaneio',trip->'number','pointing_session_id',session_id));
  return jsonb_build_object('version',p_version+1,'state',p_state);
end $$;
revoke all on function public.production_expedition_commit(uuid,uuid,integer,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.production_expedition_commit(uuid,uuid,integer,text,jsonb,jsonb) to service_role;
commit;
