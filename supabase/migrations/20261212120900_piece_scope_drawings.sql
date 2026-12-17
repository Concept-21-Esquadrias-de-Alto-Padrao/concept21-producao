begin;
-- Apenas o desenho isolado, o hash da origem e os dados necessários à correspondência.
-- Não replicar contatos, valores ou o arquivo integral do cliente.
create table public.production_piece_drawings (
  piece_id uuid primary key references public.production_prod_pieces(id) on delete cascade,
  prod_id uuid not null references public.production_prods(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  piece_code text not null,
  dimensions text not null,
  location text,
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  source_page integer not null check (source_page > 0),
  image text not null check (length(image) between 40 and 1800000 and image like 'data:image/png;base64,%'),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id)
);
create index production_piece_drawings_prod on public.production_piece_drawings(company_id,prod_id);
alter table public.production_piece_drawings enable row level security;
revoke all on public.production_piece_drawings from public,anon,authenticated,service_role;
grant select,insert on public.production_piece_drawings to service_role;

do $guards$
begin
  if to_regprocedure('platform_identity_private.guard_write()') is not null then
    create trigger platform_identity_write before insert or update or delete on public.production_piece_drawings
      for each statement execute function platform_identity_private.guard_write();
  end if;
  if to_regprocedure('portal_maintenance_private.guard_write()') is not null then
    create trigger portal_maintenance_write before insert or update or delete on public.production_piece_drawings
      for each statement execute function portal_maintenance_private.guard_write();
  end if;
end $guards$;
commit;
