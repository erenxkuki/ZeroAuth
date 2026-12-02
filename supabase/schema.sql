-- ZeroAuth Supabase Postgres Schema (for PostgREST /rest/v1/)
-- Run this once in your Supabase SQL Editor

create table if not exists public.zeroauth_projects (
  id text primary key,
  owner_id text not null,
  name text not null,
  slug text not null unique,
  api_key_prefix text not null,
  api_key_hash text not null unique,
  hwid_lock_enabled boolean not null default true,
  max_devices_per_key integer not null default 1,
  hwid_reset_cooldown_hours integer not null default 24,
  is_active boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_zeroauth_projects_owner on public.zeroauth_projects (owner_id);
create index if not exists idx_zeroauth_projects_slug on public.zeroauth_projects (slug);

create table if not exists public.zeroauth_keys (
  id text primary key,
  project_id text not null references public.zeroauth_projects(id) on delete cascade,
  owner_id text not null,
  key_code text not null,
  key_type text not null default 'timed',
  status text not null default 'active',
  duration_days integer not null default 1,
  expires_at text not null default '',
  redeemed_at text not null default '',
  max_devices integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (project_id, key_code)
);

create index if not exists idx_zeroauth_keys_project on public.zeroauth_keys (project_id);

create table if not exists public.zeroauth_hwids (
  id text primary key,
  project_id text not null references public.zeroauth_projects(id) on delete cascade,
  key_id text not null,
  hwid_hash text not null,
  device_label text not null default '',
  os_info text not null default '',
  status text not null default 'bound',
  updated_at timestamptz not null default now()
);

create index if not exists idx_zeroauth_hwids_key on public.zeroauth_hwids (key_id);

create table if not exists public.zeroauth_scripts (
  id text primary key,
  project_id text not null references public.zeroauth_projects(id) on delete cascade,
  owner_id text not null,
  name text not null,
  slug text not null,
  language text not null default 'luau',
  version text not null default '1.0.0',
  script_content text not null,
  checksum_sha256 text not null,
  require_key boolean not null default true,
  anti_fetch_enabled boolean not null default true,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists idx_zeroauth_scripts_project on public.zeroauth_scripts (project_id);

create table if not exists public.zeroauth_releases (
  id text primary key,
  project_id text not null references public.zeroauth_projects(id) on delete cascade,
  owner_id text not null,
  version text not null,
  changelog text not null default '',
  script_content text not null,
  checksum_sha256 text not null,
  is_active boolean not null default true,
  deploy_source text not null default 'console',
  updated_at timestamptz not null default now()
);

create index if not exists idx_zeroauth_releases_project on public.zeroauth_releases (project_id);

create table if not exists public.zeroauth_verification_logs (
  id bigserial primary key,
  project_id text not null,
  key_id text not null default '',
  outcome text not null,
  error_code text not null,
  hwid_hash text not null default '',
  ip_hash text not null default '',
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_zeroauth_logs_project_created
  on public.zeroauth_verification_logs (project_id, created_at desc);

-- Lock down all tables to server-side service_role only (no public anon reads/writes)
alter table public.zeroauth_projects enable row level security;
alter table public.zeroauth_keys enable row level security;
alter table public.zeroauth_hwids enable row level security;
alter table public.zeroauth_scripts enable row level security;
alter table public.zeroauth_releases enable row level security;
alter table public.zeroauth_verification_logs enable row level security;

drop policy if exists "service_role_all_projects" on public.zeroauth_projects;
create policy "service_role_all_projects" on public.zeroauth_projects
  for all to service_role using (true) with check (true);

drop policy if exists "service_role_all_keys" on public.zeroauth_keys;
create policy "service_role_all_keys" on public.zeroauth_keys
  for all to service_role using (true) with check (true);

drop policy if exists "service_role_all_hwids" on public.zeroauth_hwids;
create policy "service_role_all_hwids" on public.zeroauth_hwids
  for all to service_role using (true) with check (true);

drop policy if exists "service_role_all_scripts" on public.zeroauth_scripts;
create policy "service_role_all_scripts" on public.zeroauth_scripts
  for all to service_role using (true) with check (true);

drop policy if exists "service_role_all_releases" on public.zeroauth_releases;
create policy "service_role_all_releases" on public.zeroauth_releases
  for all to service_role using (true) with check (true);

drop policy if exists "service_role_all_logs" on public.zeroauth_verification_logs;
create policy "service_role_all_logs" on public.zeroauth_verification_logs
  for all to service_role using (true) with check (true);
