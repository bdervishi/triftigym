-- Gymora Live Floor: anonymous equipment-zone occupancy, without storing video or identity.
create type public.device_occupancy as enum ('available', 'occupied', 'clearing', 'offline');

create table public.gym_cameras (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  location_id uuid references public.gym_locations(id) on delete cascade,
  name text not null,
  source_kind text not null default 'rtsp' check (source_kind in ('rtsp','file_demo')),
  enabled boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.gym_devices (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  camera_id uuid references public.gym_cameras(id) on delete set null,
  name text not null,
  category text not null default 'strength',
  zone_polygon jsonb not null default '[]'::jsonb,
  occupancy public.device_occupancy not null default 'offline',
  confidence numeric(5,4) check (confidence between 0 and 1),
  occupied_since timestamptz,
  last_observed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(zone_polygon) = 'array')
);
create index gym_devices_status_idx on public.gym_devices(gym_id, occupancy);

alter table public.gym_cameras enable row level security;
alter table public.gym_devices enable row level security;

create policy gym_cameras_read on public.gym_cameras for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_cameras.gym_id and s.user_id = auth.uid())
);
create policy gym_cameras_manage on public.gym_cameras for all to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_cameras.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')
) with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_cameras.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')
);
create policy gym_devices_read on public.gym_devices for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_devices.gym_id and s.user_id = auth.uid())
  or (occupancy <> 'offline' and exists (select 1 from public.gyms g where g.id = gym_devices.gym_id and g.status = 'approved'))
);
create policy gym_devices_manage on public.gym_devices for all to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_devices.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')
) with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_devices.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')
);
