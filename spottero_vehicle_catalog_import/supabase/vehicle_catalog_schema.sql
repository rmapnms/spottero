-- Spottero vehicle catalog tables

create table if not exists public.vehicle_makes (
  id uuid primary key default gen_random_uuid(),
  nhtsa_make_id integer unique,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.vehicle_models (
  id uuid primary key default gen_random_uuid(),
  make_id uuid not null references public.vehicle_makes(id) on delete cascade,
  nhtsa_model_id integer,
  name text not null,
  vehicle_type text,
  created_at timestamptz not null default now(),
  unique(make_id, name)
);

create index if not exists vehicle_makes_name_idx
on public.vehicle_makes (name);

create index if not exists vehicle_models_make_id_name_idx
on public.vehicle_models (make_id, name);

alter table public.vehicle_makes enable row level security;
alter table public.vehicle_models enable row level security;

drop policy if exists "Authenticated users can read vehicle makes" on public.vehicle_makes;
create policy "Authenticated users can read vehicle makes"
on public.vehicle_makes
for select
to authenticated
using (true);

drop policy if exists "Authenticated users can read vehicle models" on public.vehicle_models;
create policy "Authenticated users can read vehicle models"
on public.vehicle_models
for select
to authenticated
using (true);
