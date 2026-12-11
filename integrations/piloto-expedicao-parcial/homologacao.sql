-- Projeto Supabase: wtwypcjpnvedpbaluzzr (Produção de homologação).
begin;

do $homologacao$
begin
  if not exists (
    select 1
    from public.production_contracts
    where company_id = '00000000-0000-0000-0000-000000000021'
      and contract_number = 'HML-ORDEM-NOVA'
      and work_name = 'Teste de recebimento HML-ORDEM-NOVA'
  ) then
    raise exception 'O marcador do ambiente de homologação não foi encontrado.';
  end if;
end
$homologacao$;

create table if not exists public.production_hml_component_pilots (
  company_id uuid not null references public.companies (id),
  scenario text not null check (scenario in ('tablet', 'ensaio')),
  version integer not null default 0 check (version >= 0),
  state jsonb not null default '{"version": 0, "emitted": []}'::jsonb,
  updated_by uuid not null references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (company_id, scenario),
  constraint production_hml_component_pilots_state_valid check (
    jsonb_typeof(state) = 'object'
    and state ?& array['version', 'emitted']
    and state -> 'version' = to_jsonb(version)
    and jsonb_typeof(state -> 'emitted') = 'array'
  )
);

alter table public.production_hml_component_pilots enable row level security;
revoke all on table public.production_hml_component_pilots from public, anon, authenticated, service_role;
grant select, insert, update on table public.production_hml_component_pilots to service_role;

commit;
