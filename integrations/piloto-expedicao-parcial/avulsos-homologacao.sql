-- Projeto de homologação wtwypcjpnvedpbaluzzr. Aplicar após complementos-homologacao.sql.
begin;

do $homologacao$
begin
  if not exists (
    select 1 from public.production_contracts
    where company_id = '00000000-0000-0000-0000-000000000021'
      and contract_number = 'HML-ORDEM-NOVA'
      and work_name = 'Teste de recebimento HML-ORDEM-NOVA'
  ) then
    raise exception 'O marcador do ambiente de homologação não foi encontrado.';
  end if;
end
$homologacao$;

alter table public.production_hml_component_pilots
  drop constraint production_hml_component_pilots_scenario_check,
  add constraint production_hml_component_pilots_scenario_check check (scenario in (
    'tablet', 'ensaio', 'tablet-complementos', 'ensaio-complementos',
    'tablet-avulsos', 'ensaio-avulsos'
  ));

commit;
