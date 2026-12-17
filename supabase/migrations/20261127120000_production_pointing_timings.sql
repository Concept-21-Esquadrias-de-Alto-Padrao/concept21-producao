create table public.production_pointing_timings (
  id uuid primary key,
  company_id uuid not null references public.companies(id),
  device_id uuid not null,
  enrollment text not null check (enrollment in ('model_m11','factory_link')),
  step text not null check (step in ('open_link','open_navigation','switch_stage','expand_prod','select_to_start')),
  duration_ms integer not null check (duration_ms between 0 and 120000),
  measured_at timestamptz not null,
  received_at timestamptz not null default now()
);
alter table public.production_pointing_timings enable row level security;
revoke all on public.production_pointing_timings from public, anon, authenticated;
grant select, insert on public.production_pointing_timings to service_role;
create index production_pointing_timings_device_time
  on public.production_pointing_timings (company_id, device_id, measured_at);
