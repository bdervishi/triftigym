-- Gymora camera package: catalogue of package tiers, approved camera models, and the requests
-- and orders of studios (request -> quote -> acceptance -> site visit -> installation -> live).
-- Studios see the catalogue and their own orders; only platform admins quote, plan and edit.
-- Idempotent: safe to run again. Seeded prices are placeholders; change them in /admin/kamera-auftraege.

create table if not exists public.camera_packages (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null check (char_length(trim(name)) between 2 and 60),
  tagline text not null default '' check (char_length(tagline) <= 160),
  cameras integer not null check (cameras between 1 and 50),
  max_devices integer not null check (max_devices between 1 and 500),
  features text[] not null default '{}' check (cardinality(features) <= 20),
  setup_price numeric(12,2) not null check (setup_price >= 0),
  monthly_price numeric(12,2) not null check (monthly_price >= 0),
  rent_monthly_price numeric(12,2) check (rent_monthly_price >= 0),
  rent_months integer not null default 36 check (rent_months between 1 and 120),
  currency char(3) not null default 'CHF' check (currency ~ '^[A-Z]{3}$'),
  sort integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.camera_models (
  id uuid primary key default gen_random_uuid(),
  manufacturer text not null check (char_length(trim(manufacturer)) between 2 and 60),
  model text not null check (char_length(trim(model)) between 1 and 80),
  specs text not null default '' check (char_length(specs) <= 200),
  notes text not null default '' check (char_length(notes) <= 500),
  status text not null default 'testing' check (status in ('testing', 'approved', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists camera_models_name_idx on public.camera_models(lower(trim(manufacturer)), lower(trim(model)));

create table if not exists public.camera_orders (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  package_id text not null references public.camera_packages(id),
  status text not null default 'requested' check (status in ('requested', 'quoted', 'accepted', 'site_visit', 'installation', 'installed', 'live', 'cancelled')),
  device_count integer not null check (device_count between 1 and 500),
  floor_area_m2 integer check (floor_area_m2 between 10 and 100000),
  ceiling_height_m numeric(4,1) check (ceiling_height_m between 2 and 20),
  network_ready boolean not null default false,
  display_wanted boolean not null default false,
  pose_wanted boolean not null default false,
  preferred_period text not null default '' check (char_length(preferred_period) <= 100),
  contact_name text not null check (char_length(trim(contact_name)) between 2 and 120),
  contact_phone text not null check (char_length(trim(contact_phone)) between 5 and 40),
  message text not null default '' check (char_length(message) <= 2000),
  quote_setup numeric(12,2) check (quote_setup >= 0),
  quote_monthly numeric(12,2) check (quote_monthly >= 0),
  quote_currency char(3) not null default 'CHF' check (quote_currency ~ '^[A-Z]{3}$'),
  quote_note text not null default '' check (char_length(quote_note) <= 2000),
  quoted_at timestamptz,
  accepted_at timestamptz,
  installer_name text not null default '' check (char_length(installer_name) <= 120),
  site_visit_at timestamptz,
  installation_at timestamptz,
  live_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One open order per studio: a new request only after the previous one is live or cancelled.
create unique index if not exists camera_orders_open_gym_idx on public.camera_orders(gym_id) where status not in ('live', 'cancelled');
create index if not exists camera_orders_status_idx on public.camera_orders(status, created_at desc);

create table if not exists public.camera_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.camera_orders(id) on delete cascade,
  kind text not null check (kind in ('status', 'note')),
  status text,
  message text not null default '' check (char_length(message) <= 2000),
  -- Internal notes are for Gymora only; studios never see them.
  internal boolean not null default false,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists camera_order_events_order_idx on public.camera_order_events(order_id, created_at);

-- Placeholder prices (CHF, excl. VAT) until the installer's flat rates are agreed.
insert into public.camera_packages(id, name, tagline, cameras, max_devices, features, setup_price, monthly_price, rent_monthly_price, sort) values
  ('starter', 'Starter', 'Kleines Studio oder ein Bereich, zum Beispiel Cardio', 2, 12,
    array['2 Kameras mit Montage und Verkabelung', 'Mini-PC als Edge-Rechner, 4-Port-PoE-Switch', 'Live Floor, Geräte-Ampel und Auslastung', 'Hinweisschilder zum Ausdrucken', 'Support per E-Mail, nächster Werktag'],
    1990, 79, 145, 10),
  ('standard', 'Standard', 'Mittleres Studio mit Kraft- und Cardiobereich', 4, 25,
    array['4 Kameras mit Montage und Verkabelung', 'Mini-PC als Edge-Rechner, 8-Port-PoE-Switch', 'Eingangs-Display (TV) inklusive', 'Live Floor, Geräte-Ampel und Auslastung', 'Hinweisschilder zum Ausdrucken', 'Support per E-Mail, nächster Werktag'],
    3990, 149, 279, 20),
  ('pro', 'Pro', 'Grosses Studio, ganze Trainingsfläche', 8, 50,
    array['Bis 8 Kameras mit Montage und Verkabelung', 'Edge-Rechner mit KI-Beschleuniger, 16-Port-PoE-Switch', 'Eingangs-Display (TV) inklusive', 'Wiederholungszähler, je Gerät kalibriert', 'Live Floor, Geräte-Ampel und Auslastung', 'Telefon-Support, Reaktion in 4 Stunden an Werktagen'],
    7490, 279, 529, 30)
on conflict (id) do nothing;

alter table public.camera_packages enable row level security;
alter table public.camera_models enable row level security;
alter table public.camera_orders enable row level security;
alter table public.camera_order_events enable row level security;

revoke all on public.camera_packages, public.camera_models, public.camera_orders, public.camera_order_events from anon, authenticated;
grant select, update on public.camera_packages to authenticated;
grant select, insert, update, delete on public.camera_models to authenticated;
grant select, update on public.camera_orders to authenticated;
grant select, insert on public.camera_order_events to authenticated;

-- Catalogue: active packages and approved models for every signed-in user; admins see and edit all.
drop policy if exists camera_packages_read on public.camera_packages;
create policy camera_packages_read on public.camera_packages for select to authenticated using (active or public.is_platform_admin());
drop policy if exists camera_packages_admin_update on public.camera_packages;
create policy camera_packages_admin_update on public.camera_packages for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists camera_models_read on public.camera_models;
create policy camera_models_read on public.camera_models for select to authenticated using (status = 'approved' or public.is_platform_admin());
drop policy if exists camera_models_admin_insert on public.camera_models;
create policy camera_models_admin_insert on public.camera_models for insert to authenticated with check (public.is_platform_admin());
drop policy if exists camera_models_admin_update on public.camera_models;
create policy camera_models_admin_update on public.camera_models for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists camera_models_admin_delete on public.camera_models;
create policy camera_models_admin_delete on public.camera_models for delete to authenticated using (public.is_platform_admin());

-- Orders: studio staff read their own studio's orders; requests and answers go through the functions below.
drop policy if exists camera_orders_read on public.camera_orders;
create policy camera_orders_read on public.camera_orders for select to authenticated using (public.can_manage_gym(gym_id));
drop policy if exists camera_orders_admin_update on public.camera_orders;
create policy camera_orders_admin_update on public.camera_orders for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists camera_order_events_read on public.camera_order_events;
create policy camera_order_events_read on public.camera_order_events for select to authenticated using (
  public.is_platform_admin() or (not internal and exists (select 1 from public.camera_orders o where o.id = order_id and public.can_manage_gym(o.gym_id)))
);
drop policy if exists camera_order_events_admin_note on public.camera_order_events;
create policy camera_order_events_admin_note on public.camera_order_events for insert to authenticated with check (
  public.is_platform_admin() and kind = 'note' and status is null and actor_id = auth.uid()
);

drop trigger if exists camera_packages_updated on public.camera_packages;
create trigger camera_packages_updated before update on public.camera_packages for each row execute function public.set_updated_at();
drop trigger if exists camera_models_updated on public.camera_models;
create trigger camera_models_updated before update on public.camera_models for each row execute function public.set_updated_at();

-- Every status change lands in the order history; a quote needs both prices.
create or replace function public.track_camera_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'UPDATE' then
    if new.gym_id is distinct from old.gym_id or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'order_attribution_locked' using errcode = '42501';
    end if;
    new.updated_at := now();
    if new.status = 'quoted' and (new.quote_setup is null or new.quote_monthly is null) then
      raise exception 'quote_incomplete' using errcode = '23514';
    end if;
    if new.status is distinct from old.status then
      if new.status = 'quoted' then new.quoted_at := now(); end if;
      if new.status = 'accepted' and new.accepted_at is null then new.accepted_at := now(); end if;
      if new.status = 'live' and new.live_at is null then new.live_at := now(); end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.track_camera_order() from public, anon, authenticated;
drop trigger if exists camera_orders_track on public.camera_orders;
create trigger camera_orders_track before update on public.camera_orders for each row execute function public.track_camera_order();

create or replace function public.log_camera_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' or new.status is distinct from old.status then
    insert into camera_order_events(order_id, kind, status, actor_id) values (new.id, 'status', new.status, auth.uid());
    insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
      values (auth.uid(), 'camera_order.' || new.status, 'camera_order', new.id,
        jsonb_build_object('gym_id', new.gym_id, 'package_id', new.package_id, 'previous_status', case when TG_OP = 'UPDATE' then old.status else null end));
  end if;
  return null;
end;
$$;
revoke all on function public.log_camera_order_status() from public, anon, authenticated;
drop trigger if exists camera_orders_log on public.camera_orders;
create trigger camera_orders_log after insert or update on public.camera_orders for each row execute function public.log_camera_order_status();

-- Studio side: send a (non-binding) request. Owners and managers of the studio, or admins.
create or replace function public.request_camera_package(
  p_gym_id uuid, p_package_id text, p_device_count integer, p_floor_area_m2 integer, p_ceiling_height_m numeric,
  p_network_ready boolean, p_display_wanted boolean, p_pose_wanted boolean, p_preferred_period text,
  p_contact_name text, p_contact_phone text, p_message text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.can_manage_gym(p_gym_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from camera_packages where id = p_package_id and active) then
    raise exception 'package_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from camera_orders where gym_id = p_gym_id and status not in ('live', 'cancelled')) then
    raise exception 'order_open' using errcode = '55000';
  end if;
  begin
    insert into camera_orders(gym_id, package_id, device_count, floor_area_m2, ceiling_height_m, network_ready, display_wanted, pose_wanted,
                              preferred_period, contact_name, contact_phone, message, created_by)
    values (p_gym_id, p_package_id, p_device_count, p_floor_area_m2, p_ceiling_height_m, coalesce(p_network_ready, false), coalesce(p_display_wanted, false),
            coalesce(p_pose_wanted, false), coalesce(trim(p_preferred_period), ''), trim(p_contact_name), trim(p_contact_phone), coalesce(trim(p_message), ''), auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'order_open' using errcode = '55000';
  end;
  return v_id;
end;
$$;

-- Studio side: accept or decline a quote (owners or admins: it is binding), withdraw an unanswered request.
create or replace function public.respond_camera_order(p_order_id uuid, p_action text, p_message text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_next text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not public.can_manage_gym(v_order.gym_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_action in ('accept', 'decline') then
    if not (public.is_platform_admin()
            or exists (select 1 from gyms g where g.id = v_order.gym_id and g.owner_id = auth.uid())
            or exists (select 1 from gym_staff s where s.gym_id = v_order.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')) then
      raise exception 'owner_required' using errcode = '42501';
    end if;
    if v_order.status <> 'quoted' then raise exception 'not_quoted' using errcode = '55000'; end if;
    v_next := case when p_action = 'accept' then 'accepted' else 'cancelled' end;
  elsif p_action = 'withdraw' then
    if v_order.status not in ('requested', 'quoted') then raise exception 'not_withdrawable' using errcode = '55000'; end if;
    v_next := 'cancelled';
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if coalesce(trim(p_message), '') <> '' then
    insert into camera_order_events(order_id, kind, message, actor_id) values (p_order_id, 'note', left(trim(p_message), 2000), auth.uid());
  end if;
  update camera_orders set status = v_next where id = p_order_id;
  return v_next;
end;
$$;

revoke all on function public.request_camera_package(uuid, text, integer, integer, numeric, boolean, boolean, boolean, text, text, text, text) from public, anon;
revoke all on function public.respond_camera_order(uuid, text, text) from public, anon;
grant execute on function public.request_camera_package(uuid, text, integer, integer, numeric, boolean, boolean, boolean, text, text, text, text) to authenticated;
grant execute on function public.respond_camera_order(uuid, text, text) to authenticated;
