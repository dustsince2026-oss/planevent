-- Planevent: ejecutar completo en Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.users(
  id uuid primary key, name text not null, email text unique not null,
  whatsapp text default '', role text not null check(role in ('client','provider')),
  password_hash text not null, created_at timestamptz not null default now()
);
create table if not exists public.providers(
  id uuid primary key, user_id uuid not null unique references public.users(id) on delete cascade,
  business_name text not null, category text not null, description text default '',
  city text default 'Ensenada', whatsapp text default '',
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.packages(
  id uuid primary key, provider_id uuid not null references public.providers(id) on delete cascade,
  title text not null, category text not null, description text default '',
  price integer not null check(price>0), max_guests integer, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.blocked_dates(
  id uuid primary key, provider_id uuid not null references public.providers(id) on delete cascade,
  date date not null, created_at timestamptz not null default now(), unique(provider_id,date)
);
create table if not exists public.requests(
  id uuid primary key, client_id uuid not null references public.users(id) on delete cascade,
  event_type text default '', event_date date not null, guests integer not null,
  budget integer not null, total integer not null, commission integer not null,
  deposit_amount integer not null, status text not null, deposit_status text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.request_items(
  id uuid primary key, request_id uuid not null references public.requests(id) on delete cascade,
  provider_id uuid not null references public.providers(id), package_id uuid not null references public.packages(id),
  price integer not null, status text not null default 'pending',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists packages_provider_idx on public.packages(provider_id);
create index if not exists blocked_provider_date_idx on public.blocked_dates(provider_id,date);
create index if not exists request_items_request_idx on public.request_items(request_id);
create index if not exists request_items_provider_idx on public.request_items(provider_id);

alter table public.users enable row level security;
alter table public.providers enable row level security;
alter table public.packages enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.requests enable row level security;
alter table public.request_items enable row level security;

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
alter default privileges in schema public grant all privileges on tables to service_role;
alter default privileges in schema public grant all privileges on sequences to service_role;
-- Sin políticas anon/authenticated: todo pasa por server.js con service_role.
