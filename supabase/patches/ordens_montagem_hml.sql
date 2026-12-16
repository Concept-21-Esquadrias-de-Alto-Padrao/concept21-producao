-- Piloto exclusivo do banco de homologação. O histórico contém somente sequências confirmadas.
do $$
begin
  if not exists (select 1 from public.companies where id = '00000000-0000-0000-0000-000000000021'
                 and name = 'Concept21 HOMOLOGAÇÃO - DADOS FICTÍCIOS') then
    raise exception 'Este cenário exige a empresa fictícia de homologação.';
  end if;
end $$;

create table public.production_hml_assembly_sequences (
  company_id uuid not null references public.companies(id),
  revision integer not null check (revision > 0),
  job_keys text[] not null check (
    array_ndims(job_keys) = 1 and cardinality(job_keys) = 3
    and job_keys @> array['ipe','horizonte','cedro']::text[]
  ),
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles(id),
  primary key (company_id, revision)
);
alter table public.production_hml_assembly_sequences enable row level security;
revoke all on public.production_hml_assembly_sequences from public, anon, authenticated, service_role;
grant select, insert on public.production_hml_assembly_sequences to service_role;

-- Cada OS tem uma peça física própria no apontamento de homologação.
do $$
declare
  company constant uuid := '00000000-0000-0000-0000-000000000021';
  client uuid;
  work uuid;
  prod uuid;
  piece uuid;
  assembly_stage uuid;
  job record;
begin
  select id into strict assembly_stage from public.production_stages
    where company_id=company and active and name='Preparação e montagem';
  insert into public.clients (company_id, name) values (company,'Piloto de montagem • Homologação') returning id into client;
  for job in select * from (values
    (1,'ipe','Residencial Ipê','1','J01-M','Marco de janela de correr','Sala',2,1420,1200),
    (2,'horizonte','Casa Horizonte','2','P02','Porta de giro','Acesso social',1,900,2100),
    (3,'cedro','Edifício Cedro','1','J03-F','Folha de janela de correr','Suíte',2,720,1100)
  ) as jobs(n,key,work_name,prod_number,piece_code,description,location,qty,width,height) loop
    insert into public.production_contracts (company_id,client_id,contract_number,work_name,full_address,city,state)
      values(company,client,'HML-OS-0'||job.n,job.work_name,'Endereço de teste','Goiânia','GO') returning id into work;
    insert into public.production_prods (company_id,contract_id,prod_number,description,status,current_stage_id,delivery_forecast,planned_end_date,external_source,external_id)
      values(company,work,job.prod_number,'Ordem de serviço de homologação','em_producao',assembly_stage,
        date '2026-12-18',date '2026-12-18','hml_ordens_montagem',job.key) returning id into prod;
    insert into public.production_prod_pieces (company_id,prod_id,piece_code,system_description,location,quantity,width_mm,height_mm,released_to_production,released_at)
      values(company,prod,job.piece_code,job.description,job.location,job.qty,job.width,job.height,true,now()) returning id into piece;
    update public.production_prod_piece_stages ps
      set status=case when s.id=assembly_stage then 'aguardando' else 'concluida' end,
          completed_at=case when s.id<>assembly_stage then now() end
      from public.production_stages s
      where ps.company_id=company and ps.piece_id=piece and s.id=ps.stage_id and s.name in ('Corte','Usinagem','Preparação e montagem');
  end loop;
  insert into public.production_hml_assembly_sequences(company_id,revision,job_keys)
    values(company,1,array['ipe','horizonte','cedro']);
end $$;
