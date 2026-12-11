-- Role names and company verified in Production homologation.
insert into public.roles(company_id,name,description) values
('00000000-0000-0000-0000-000000000021','Gerente de Produção','Gerência de Produção') on conflict(company_id,name) do nothing;
insert into public.role_permissions(company_id,role_id,permission_id)
select r.company_id,r.id,k.id from public.roles r join public.permissions k on
  (k.key='production.prods.receive_technical_order' or (k.key='production.prods.view' and r.name='Gerente de Produção'))
where r.company_id='00000000-0000-0000-0000-000000000021' and r.active
  and r.name in ('Administrador','Coordenador de Produção','Gerente de Produção') on conflict(role_id,permission_id) do nothing;
