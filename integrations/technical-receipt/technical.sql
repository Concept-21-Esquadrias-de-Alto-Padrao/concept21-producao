-- Apply in the Technical database only.
create schema if not exists technical_receipt_private;
revoke all on schema technical_receipt_private from public, anon, authenticated;
create table if not exists technical_receipt_private.peers (
  production_company uuid primary key,
  technical_company uuid not null references public.companies(id),
  token_hash bytea not null
);
revoke all on all tables in schema technical_receipt_private from public, anon, authenticated;

create or replace function public.technical_receipt_exchange(
  p_token text, p_company uuid, p_contract text, p_prod text,
  p_ack_delivery uuid default null, p_version text default null, p_actor uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare tenant uuid; row_data record; manifest jsonb; result jsonb := '[]'; fingerprint text;
  parts jsonb; good boolean; batch_sources uuid[]; fab_sources uuid[]; imports int;
begin
  select technical_company into tenant from technical_receipt_private.peers
    where production_company=p_company and token_hash=sha256(convert_to(p_token,'UTF8'));
  if tenant is null then raise exception 'Integração não autorizada' using errcode='42501'; end if;
  if p_ack_delivery is not null then
    -- A revision or withdrawal committed while waiting must be read again below.
    perform 1 from public.technical_prod_batches b
      join public.technical_department_deliveries d on d.prod_batch_id=b.id and d.company_id=b.company_id
      where b.company_id=tenant and d.id=p_ack_delivery for update of b,d;
  end if;
  for row_data in
    select b.id, b.batch_number, b.approved_snapshot, b.approved_at, b.current_revision,
      d.id delivery, d.status delivery_status, d.delivered_at, c.contract_number,
      (select f.status from public.technical_department_confirmations f
        where f.company_id=d.company_id and f.delivery_id=d.id
        order by f.confirmed_at desc nulls last, f.created_at desc nulls last, f.id desc limit 1) as last_confirmation
    from public.technical_prod_batches b
    join public.production_contracts c on c.id=b.contract_id and c.company_id=b.company_id
    join public.technical_department_deliveries d on d.prod_batch_id=b.id and d.company_id=b.company_id
    where b.company_id=tenant and b.deleted_at is null and b.approved_at is not null
      and b.status in ('aprovado','entregue_suprimentos','entregue_producao','concluido')
      and c.contract_number=p_contract and b.batch_number in (p_prod,p_contract||'_PROD'||p_prod)
      and d.department='producao' and d.delivery_type='ordem_producao'
      and d.id=(select d2.id from public.technical_department_deliveries d2 where d2.prod_batch_id=b.id and d2.company_id=tenant and d2.department='producao' and d2.delivery_type='ordem_producao' order by coalesce(d2.delivered_at,d2.created_at) desc,d2.id desc limit 1)
      and d.status in ('entregue','confirmado') and (p_ack_delivery is null or d.id=p_ack_delivery)
    order by b.id,d.id
  loop
    select array_agg(distinct (x->>'piece_id')::uuid order by (x->>'piece_id')::uuid)
      into batch_sources from jsonb_array_elements(row_data.approved_snapshot->'pieces') x;
    select count(*) into imports from public.technical_fabrication_imports where prod_batch_id=row_data.id;
    if imports>0 then
      with items as (
        select f.* from public.technical_fabrication_items f
        join public.technical_fabrication_imports i on i.id=f.import_id
        where i.prod_batch_id=row_data.id
      ), sources as (
        select item_id,piece_id from public.technical_fabrication_item_sources s where exists(select from items f where f.id=s.item_id)
        union select id,piece_id from items where piece_id is not null
      )
      select (select jsonb_agg(jsonb_build_object('code',code,'qty',quantity,'w',width_mm,'h',height_mm) order by code,id) from items),
        (select array_agg(distinct piece_id order by piece_id) from sources),
        not exists(select from items f where not exists(select from sources s where s.item_id=f.id))
      into parts,fab_sources,good;
      good:=good and imports=1 and fab_sources=batch_sources;
    else
      select jsonb_agg(jsonb_build_object('code',x->'piece'->>'code','qty',(x->'piece'->>'quantity')::numeric,
        'w',(x->'piece'->>'measured_width_mm')::numeric,'h',(x->'piece'->>'measured_height_mm')::numeric)
        order by x->'piece'->>'code',x->>'piece_id') into parts
        from jsonb_array_elements(row_data.approved_snapshot->'pieces') x;
      good:=true;
    end if;
    good:=coalesce(good,false) and coalesce(cardinality(batch_sources),0)>0 and coalesce(jsonb_array_length(parts),0)>0
      and not exists(select from jsonb_array_elements(parts) x where nullif(trim(x->>'code'),'') is null
        or coalesce((x->>'qty')::numeric,0)<=0 or coalesce((x->>'w')::numeric,0)<=0 or coalesce((x->>'h')::numeric,0)<=0);
    manifest:=jsonb_build_object('orderId',row_data.id,'deliveryId',row_data.delivery,'orderNumber',row_data.batch_number,
      'contract',row_data.contract_number,'prod',p_prod,'source','tecnico:'||tenant,'revision',row_data.current_revision,
      'approvedAt',row_data.approved_at,'basis',case when imports>0 then 'fabricação' else 'medição aprovada' end,
      'parts',coalesce(parts,'[]'),'verified',good);
    fingerprint:=encode(sha256(convert_to(manifest::text,'UTF8')),'hex');
    if p_ack_delivery is not null then
      if not good or p_version is distinct from fingerprint or p_actor is null then raise exception 'Revisão técnica divergente'; end if;
      if row_data.delivery_status='confirmado' then
        return jsonb_build_object('confirmed', coalesce(row_data.last_confirmation='confirmado',false));
      end if;
      if row_data.last_confirmation='confirmado' then
        return jsonb_build_object('confirmed',false);
      end if;
      update public.technical_department_deliveries set status='confirmado',updated_at=now()
        where id=row_data.delivery and status='entregue';
      if found then
        insert into public.technical_department_confirmations(company_id,delivery_id,status,notes)
        values(tenant,row_data.delivery,'confirmado','Recebida pela Produção. Perfil de origem: '||p_actor::text);
      else
        raise exception 'Entrega não está disponível para confirmação';
      end if;
      return jsonb_build_object('confirmed',true);
    end if;
    result:=result||jsonb_build_array(manifest||jsonb_build_object('version',fingerprint,'deliveryStatus',row_data.delivery_status,
      'confirmationRecorded',row_data.delivery_status='confirmado' and coalesce(row_data.last_confirmation='confirmado',false)));
  end loop;
  if p_ack_delivery is not null then raise exception 'Entrega indisponível'; end if;
  return result;
end $$;
revoke all on function public.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid) from public, authenticated;
grant execute on function public.technical_receipt_exchange(text,uuid,text,text,uuid,text,uuid) to anon;
