-- A single, verified Itens da Obra document supplies drawings for a PROD.
-- Store only the matching fields and the extracted illustrations.
create table public.production_drawing_sources (
  prod_id uuid primary key references public.production_prods(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  file_name text not null,
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  entries jsonb not null check (jsonb_typeof(entries) = 'object'),
  images jsonb not null check (jsonb_typeof(images) = 'array'),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.production_drawing_sources enable row level security;
revoke all on public.production_drawing_sources from public, anon, authenticated;
grant select, insert, update on public.production_drawing_sources to service_role;

do $guards$
begin
  if to_regprocedure('platform_identity_private.guard_write()') is not null then
    create trigger platform_identity_write before insert or update or delete on public.production_drawing_sources
      for each statement execute function platform_identity_private.guard_write();
  end if;
  if to_regprocedure('portal_maintenance_private.guard_write()') is not null then
    create trigger portal_maintenance_write before insert or update or delete on public.production_drawing_sources
      for each statement execute function portal_maintenance_private.guard_write();
  end if;
end $guards$;

-- Resolve against the current piece and current source in a single database snapshot.
-- Old PRODs with a previously saved original continue to use their verified link.
create view public.production_piece_drawing_status with (security_invoker = true) as
with pieces as (
  select p.id as piece_id, p.prod_id, p.company_id, p.piece_code, p.location, p.width_mm, p.height_mm,
    upper(regexp_replace(p.piece_code, '[[:space:]]+', '', 'g')) as code_key,
    case when p.width_mm is null or p.height_mm is null then '-'
         else trim_scale(p.width_mm::numeric)::text || ' x ' || trim_scale(p.height_mm::numeric)::text end as dimensions
  from public.production_prod_pieces p
), counted as (
  select pieces.*, count(*) over (partition by company_id, prod_id, code_key) as occurrences from pieces
), candidates as (
  select p.*, s.source_hash, s.images, s.entries -> p.code_key as item, d.image as legacy_image,
    d.source_page as legacy_page, d.source_hash as legacy_hash
  from counted p
  left join public.production_drawing_sources s on s.company_id = p.company_id and s.prod_id = p.prod_id
  left join public.production_piece_drawings d on d.company_id = p.company_id and d.prod_id = p.prod_id
    and d.piece_id = p.piece_id and d.piece_code = p.piece_code and d.dimensions = p.dimensions
    and coalesce(d.location, '') = coalesce(p.location, '')
), checked as (
  select c.*, case
    when occurrences > 1 then 'duplicado'
    when source_hash is null then case when legacy_image is null then 'sem_pdf' else 'vinculado' end
    when item is null then 'sem_codigo'
    when item->>'status' = 'duplicado' then 'duplicado'
    when item->>'status' <> 'unico' then 'sem_imagem'
    when (width_mm is not null and width_mm is distinct from (item->>'width')::numeric)
      or (height_mm is not null and height_mm is distinct from (item->>'height')::numeric)
      or (nullif(trim(location), '') is not null and
        translate(upper(regexp_replace(location,'[[:space:]]+','','g')),'ÁÀÂÃÉÊÍÓÔÕÚÜÇ','AAAAEEIOOOUUC')
        is distinct from translate(upper(regexp_replace(item->>'room','[[:space:]]+','','g')),'ÁÀÂÃÉÊÍÓÔÕÚÜÇ','AAAAEEIOOOUUC'))
      then 'divergente'
    else 'vinculado' end as status
  from candidates c
)
select company_id, prod_id, piece_id, piece_code, location, dimensions, status,
  case when status = 'vinculado' then coalesce(source_hash, legacy_hash) end as source_hash,
  case when status = 'vinculado' then coalesce((item->>'page')::integer, legacy_page) end as source_page,
  case when status = 'vinculado' then coalesce(images ->> (item->>'image')::integer, legacy_image) end as image
from checked;
revoke all on public.production_piece_drawing_status from public, anon, authenticated;
grant select on public.production_piece_drawing_status to service_role;
