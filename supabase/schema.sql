-- Planevent v1: tablas aparte en el proyecto Supabase Onlyclick2.
-- Ejecutar completo en SQL Editor. RLS activado + GRANTs a service_role
-- (las tablas creadas por SQL no dan permisos DML a service_role por defecto).
create table if not exists public.planevent_providers (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  whatsapp text not null check (char_length(whatsapp) between 8 and 30),
  email text check (email is null or char_length(email) <= 160),
  category text not null check (category in ('salon','foto','video','banquete','musica','decoracion','pastel','mobiliario','otro')),
  city text not null default 'Ensenada' check (char_length(city) <= 80),
  package_description text not null check (char_length(package_description) between 10 and 1000),
  price_from_mxn numeric check (price_from_mxn is null or (price_from_mxn >= 0 and price_from_mxn <= 10000000)),
  social_url text check (social_url is null or char_length(social_url) <= 300),
  notes text check (notes is null or char_length(notes) <= 1000),
  status text not null default 'pendiente' check (status in ('pendiente','aprobado','rechazado')),
  created_at timestamptz not null default now()
);
create table if not exists public.planevent_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  contact text not null check (char_length(contact) between 8 and 160),
  event_type text check (event_type is null or char_length(event_type) <= 80),
  event_date date,
  budget_mxn numeric check (budget_mxn is null or (budget_mxn >= 0 and budget_mxn <= 10000000)),
  notes text check (notes is null or char_length(notes) <= 1000),
  status text not null default 'pendiente' check (status in ('pendiente','contactado','descartado')),
  created_at timestamptz not null default now()
);
create index if not exists planevent_providers_status_created_idx on public.planevent_providers (status, created_at desc);
create index if not exists planevent_leads_status_created_idx on public.planevent_leads (status, created_at desc);
alter table public.planevent_providers enable row level security;
alter table public.planevent_leads enable row level security;
grant select, insert, update, delete on public.planevent_providers to service_role;
grant select, insert, update, delete on public.planevent_leads to service_role;
