-- Gymora camera package, phase 2: installer access, site photos, acceptance protocol, monthly billing
-- through Stripe and offline alerts for cameras.
-- Installers are ordinary accounts (role 'member') linked to an installer company; they see only the orders
-- assigned to them and report progress through installer_report(). Photos live in the private storage bucket
-- 'camera-order-photos' under '<order_id>/...'; the app deletes them once an order is live or cancelled.
-- Idempotent: safe to run again.

-- ---------------------------------------------------------------------------------------------
-- Installers
-- ---------------------------------------------------------------------------------------------
create table if not exists public.installers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  phone text not null default '' check (char_length(phone) <= 40),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.installer_members (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (installer_id, user_id)
);
create index if not exists installer_members_user_idx on public.installer_members(user_id);

alter table public.camera_orders add column if not exists installer_id uuid references public.installers(id) on delete set null;
create index if not exists camera_orders_installer_idx on public.camera_orders(installer_id) where installer_id is not null;

-- Billing of the monthly fee (Stripe subscription, separate from member subscriptions).
alter table public.camera_orders add column if not exists stripe_customer_id text;
alter table public.camera_orders add column if not exists stripe_subscription_id text;
alter table public.camera_orders add column if not exists billing_status text not null default 'none';
alter table public.camera_orders add column if not exists billing_updated_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'camera_orders_billing_status_check') then
    alter table public.camera_orders add constraint camera_orders_billing_status_check
      check (billing_status in ('none', 'pending', 'active', 'past_due', 'cancelled'));
  end if;
end;
$$;
create unique index if not exists camera_orders_subscription_idx on public.camera_orders(stripe_subscription_id) where stripe_subscription_id is not null;

-- True when the signed-in user belongs to an active installer company.
create or replace function public.is_installer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from installer_members m join installers i on i.id = m.installer_id
    where m.user_id = auth.uid() and i.active
  );
$$;

-- True when the signed-in user belongs to the active installer company assigned to the order.
create or replace function public.is_order_installer(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from camera_orders o
    join installers i on i.id = o.installer_id and i.active
    join installer_members m on m.installer_id = i.id
    where o.id = p_order_id and m.user_id = auth.uid()
  );
$$;

-- Studio staff (any role), the studio owner, admins.
create or replace function public.can_manage_camera_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from camera_orders o where o.id = p_order_id and public.can_manage_gym(o.gym_id));
$$;

-- Binding decisions (accepting, signing, paying) belong to the studio owner or an admin.
create or replace function public.is_camera_order_owner(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_platform_admin() or exists (
    select 1 from camera_orders o
    where o.id = p_order_id and (
      exists (select 1 from gyms g where g.id = o.gym_id and g.owner_id = auth.uid())
      or exists (select 1 from gym_staff s where s.gym_id = o.gym_id and s.user_id = auth.uid() and s.role = 'gym_owner')
    )
  );
$$;

alter table public.installers enable row level security;
alter table public.installer_members enable row level security;
revoke all on public.installers, public.installer_members from anon, authenticated;
grant select, insert, update on public.installers to authenticated;
grant select, insert, delete on public.installer_members to authenticated;

drop policy if exists installers_read on public.installers;
create policy installers_read on public.installers for select to authenticated using (
  public.is_platform_admin() or exists (select 1 from public.installer_members m where m.installer_id = installers.id and m.user_id = auth.uid())
);
drop policy if exists installers_admin_insert on public.installers;
create policy installers_admin_insert on public.installers for insert to authenticated with check (public.is_platform_admin());
drop policy if exists installers_admin_update on public.installers;
create policy installers_admin_update on public.installers for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists installer_members_read on public.installer_members;
create policy installer_members_read on public.installer_members for select to authenticated using (public.is_platform_admin() or user_id = auth.uid());
drop policy if exists installer_members_admin_insert on public.installer_members;
create policy installer_members_admin_insert on public.installer_members for insert to authenticated with check (public.is_platform_admin());
drop policy if exists installer_members_admin_delete on public.installer_members;
create policy installer_members_admin_delete on public.installer_members for delete to authenticated using (public.is_platform_admin());

-- Installers read the orders assigned to them and the history studios see (never internal notes).
drop policy if exists camera_orders_installer_read on public.camera_orders;
create policy camera_orders_installer_read on public.camera_orders for select to authenticated using (public.is_order_installer(id));
drop policy if exists camera_order_events_installer_read on public.camera_order_events;
create policy camera_order_events_installer_read on public.camera_order_events for select to authenticated using (not internal and public.is_order_installer(order_id));

-- Installers need the studio's name and address, not the studio record itself: gyms policies stay as they are.
create or replace function public.camera_order_sites()
returns table (order_id uuid, gym_id uuid, gym_name text, address text, postal_code text, city text)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, g.id, g.name, coalesce(g.address, ''), coalesce(g.postal_code, ''), coalesce(g.city, '')
  from camera_orders o join gyms g on g.id = o.gym_id
  where public.is_platform_admin() or public.can_manage_gym(o.gym_id) or public.is_order_installer(o.id);
$$;

-- Installer progress: 'site_visit_done' leaves a note visible to the studio; 'installation_done' marks the order installed.
create or replace function public.installer_report(p_order_id uuid, p_step text, p_message text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_text text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not (public.is_order_installer(p_order_id) or public.is_platform_admin()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_text := left(coalesce(trim(p_message), ''), 1800);
  if p_step = 'site_visit_done' then
    if v_order.status not in ('accepted', 'site_visit', 'installation') then raise exception 'invalid_status' using errcode = '55000'; end if;
    insert into camera_order_events(order_id, kind, message, actor_id)
      values (p_order_id, 'note', 'Begehung erledigt' || case when v_text <> '' then ': ' || v_text else '' end, auth.uid());
    insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
      values (auth.uid(), 'camera_order.site_visit_done', 'camera_order', p_order_id, jsonb_build_object('gym_id', v_order.gym_id));
    return v_order.status;
  elsif p_step = 'installation_done' then
    if v_order.status not in ('site_visit', 'installation') then raise exception 'invalid_status' using errcode = '55000'; end if;
    insert into camera_order_events(order_id, kind, message, actor_id)
      values (p_order_id, 'note', 'Montage erledigt' || case when v_text <> '' then ': ' || v_text else '' end, auth.uid());
    update camera_orders set status = 'installed' where id = p_order_id;
    return 'installed';
  end if;
  raise exception 'invalid_step' using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Site photos (studio uploads them with the request; installer and Gymora look at them)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.camera_order_photos (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.camera_orders(id) on delete cascade,
  path text not null unique check (char_length(path) <= 300),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (path like order_id::text || '/%')
);
create index if not exists camera_order_photos_order_idx on public.camera_order_photos(order_id, created_at);

alter table public.camera_order_photos enable row level security;
revoke all on public.camera_order_photos from anon, authenticated;
grant select on public.camera_order_photos to authenticated;
drop policy if exists camera_order_photos_read on public.camera_order_photos;
create policy camera_order_photos_read on public.camera_order_photos for select to authenticated using (
  public.can_manage_camera_order(order_id) or public.is_order_installer(order_id)
);

-- Uploading and deleting: studio staff while the order is requested or quoted; admins always.
create or replace function public.can_edit_camera_photos(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_platform_admin() or exists (
    select 1 from camera_orders o where o.id = p_order_id and o.status in ('requested', 'quoted') and public.can_manage_gym(o.gym_id)
  );
$$;

-- Storage object names are '<order_id>/<file>'; anything else maps to no order.
create or replace function public.camera_photo_order_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_name !~ '^[0-9a-fA-F-]{36}/[^/]+$' then return null; end if;
  return split_part(p_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

create or replace function public.add_camera_order_photo(p_order_id uuid, p_path text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  perform 1 from camera_orders where id = p_order_id for update;
  if not found or not public.can_manage_camera_order(p_order_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.can_edit_camera_photos(p_order_id) then raise exception 'photos_locked' using errcode = '55000'; end if;
  if public.camera_photo_order_id(p_path) is distinct from p_order_id then raise exception 'invalid_path' using errcode = '22023'; end if;
  if (select count(*) from camera_order_photos where order_id = p_order_id) >= 10 then
    raise exception 'photo_limit' using errcode = '54000';
  end if;
  insert into camera_order_photos(order_id, path, created_by) values (p_order_id, p_path, auth.uid())
    on conflict (path) do nothing returning id into v_id;
  if v_id is null then select id into v_id from camera_order_photos where path = p_path; end if;
  return v_id;
end;
$$;

create or replace function public.remove_camera_order_photo(p_photo_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_photo camera_order_photos%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_photo from camera_order_photos where id = p_photo_id;
  if not found or not public.can_manage_camera_order(v_photo.order_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.can_edit_camera_photos(v_photo.order_id) then raise exception 'photos_locked' using errcode = '55000'; end if;
  delete from camera_order_photos where id = p_photo_id;
  return v_photo.path;
end;
$$;

-- No photo rows survive once an order is live or cancelled (the app removes the files themselves).
create or replace function public.drop_camera_order_photos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('live', 'cancelled') and new.status is distinct from old.status then
    delete from camera_order_photos where order_id = new.id;
  end if;
  return null;
end;
$$;
drop trigger if exists camera_orders_drop_photos on public.camera_orders;
create trigger camera_orders_drop_photos after update on public.camera_orders for each row execute function public.drop_camera_order_photos();

-- Private bucket and object policies, only where Supabase Storage is installed.
create or replace function public.can_read_camera_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when public.camera_photo_order_id(p_name) is null then false
    else public.can_manage_camera_order(public.camera_photo_order_id(p_name)) or public.is_order_installer(public.camera_photo_order_id(p_name)) end;
$$;
create or replace function public.can_write_camera_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when public.camera_photo_order_id(p_name) is null then false
    else public.can_edit_camera_photos(public.camera_photo_order_id(p_name)) end;
$$;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public) values ('camera-order-photos', 'camera-order-photos', false)
      on conflict (id) do update set public = false;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
      execute $q$update storage.buckets set file_size_limit = 5242880 where id = 'camera-order-photos'$q$;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
      execute $q$update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'camera-order-photos'$q$;
    end if;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists camera_order_photos_select on storage.objects';
    execute $q$create policy camera_order_photos_select on storage.objects for select to authenticated
      using (bucket_id = 'camera-order-photos' and public.can_read_camera_photo(name))$q$;
    execute 'drop policy if exists camera_order_photos_insert on storage.objects';
    execute $q$create policy camera_order_photos_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'camera-order-photos' and public.can_write_camera_photo(name))$q$;
    execute 'drop policy if exists camera_order_photos_delete on storage.objects';
    execute $q$create policy camera_order_photos_delete on storage.objects for delete to authenticated
      using (bucket_id = 'camera-order-photos' and public.can_write_camera_photo(name))$q$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Acceptance protocol (no images: one row of checks per camera, signed by the studio owner)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.camera_acceptances (
  order_id uuid primary key references public.camera_orders(id) on delete cascade,
  -- [{ "camera": "Kraftbereich", "stream_stable": true, "zones_visible": true, "no_taboo_zones": true,
  --    "worker_online": true, "display_ok": true | null (no display ordered) }]
  checks jsonb not null default '[]'::jsonb check (jsonb_typeof(checks) = 'array'),
  notes text not null default '' check (char_length(notes) <= 2000),
  prepared_by uuid references public.profiles(id) on delete set null,
  prepared_at timestamptz not null default now(),
  signed_name text check (char_length(trim(signed_name)) between 2 and 120),
  signed_by uuid references public.profiles(id) on delete set null,
  signed_at timestamptz
);
alter table public.camera_acceptances enable row level security;
revoke all on public.camera_acceptances from anon, authenticated;
grant select on public.camera_acceptances to authenticated;
drop policy if exists camera_acceptances_read on public.camera_acceptances;
create policy camera_acceptances_read on public.camera_acceptances for select to authenticated using (
  public.can_manage_camera_order(order_id) or public.is_order_installer(order_id)
);

create or replace function public.prepare_camera_acceptance(p_order_id uuid, p_checks jsonb, p_notes text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_item jsonb;
  v_key text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not (public.is_platform_admin() or public.is_order_installer(p_order_id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'installed' then raise exception 'not_installed' using errcode = '55000'; end if;
  if exists (select 1 from camera_acceptances where order_id = p_order_id and signed_at is not null) then
    raise exception 'already_signed' using errcode = '55000';
  end if;
  if jsonb_typeof(p_checks) is distinct from 'array' then raise exception 'invalid_checks' using errcode = '22023'; end if;
  if jsonb_array_length(p_checks) not between 1 and 50 then raise exception 'invalid_checks' using errcode = '22023'; end if;
  for v_item in select value from jsonb_array_elements(p_checks) loop
    if jsonb_typeof(v_item) is distinct from 'object' or jsonb_typeof(v_item->'camera') is distinct from 'string' then
      raise exception 'invalid_checks' using errcode = '22023';
    end if;
    if char_length(trim(v_item->>'camera')) not between 1 and 80 then raise exception 'invalid_checks' using errcode = '22023'; end if;
    foreach v_key in array array['stream_stable', 'zones_visible', 'no_taboo_zones', 'worker_online'] loop
      if jsonb_typeof(v_item->v_key) is distinct from 'boolean' then raise exception 'invalid_checks' using errcode = '22023'; end if;
    end loop;
    if coalesce(jsonb_typeof(v_item->'display_ok'), 'null') not in ('boolean', 'null') then
      raise exception 'invalid_checks' using errcode = '22023';
    end if;
  end loop;
  insert into camera_acceptances(order_id, checks, notes, prepared_by, prepared_at)
  values (p_order_id, p_checks, left(coalesce(trim(p_notes), ''), 2000), auth.uid(), now())
  on conflict (order_id) do update set checks = excluded.checks, notes = excluded.notes,
    prepared_by = excluded.prepared_by, prepared_at = excluded.prepared_at;
  insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'camera_order.acceptance_prepared', 'camera_order', p_order_id, jsonb_build_object('cameras', jsonb_array_length(p_checks)));
end;
$$;

-- The owner signs with their name once every check passed; the order goes live.
create or replace function public.sign_camera_acceptance(p_order_id uuid, p_signed_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_acc camera_acceptances%rowtype;
  v_item jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not public.can_manage_camera_order(p_order_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_camera_order_owner(p_order_id) then raise exception 'owner_required' using errcode = '42501'; end if;
  if v_order.status <> 'installed' then raise exception 'not_installed' using errcode = '55000'; end if;
  select * into v_acc from camera_acceptances where order_id = p_order_id for update;
  if not found then raise exception 'acceptance_missing' using errcode = '55000'; end if;
  if v_acc.signed_at is not null then raise exception 'already_signed' using errcode = '55000'; end if;
  if coalesce(char_length(trim(p_signed_name)), 0) not between 2 and 120 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if jsonb_array_length(v_acc.checks) = 0 then raise exception 'checks_open' using errcode = '55000'; end if;
  for v_item in select value from jsonb_array_elements(v_acc.checks) loop
    if not (coalesce((v_item->>'stream_stable')::boolean, false) and coalesce((v_item->>'zones_visible')::boolean, false)
            and coalesce((v_item->>'no_taboo_zones')::boolean, false) and coalesce((v_item->>'worker_online')::boolean, false)
            and (case when v_order.display_wanted then coalesce((v_item->>'display_ok')::boolean, false)
                      else coalesce((v_item->>'display_ok')::boolean, true) end)) then
      raise exception 'checks_open' using errcode = '55000';
    end if;
  end loop;
  update camera_acceptances set signed_name = trim(p_signed_name), signed_by = auth.uid(), signed_at = now() where order_id = p_order_id;
  insert into camera_order_events(order_id, kind, message, actor_id)
    values (p_order_id, 'note', 'Abnahmeprotokoll unterschrieben von ' || trim(p_signed_name), auth.uid());
  update camera_orders set status = 'live' where id = p_order_id;
  return 'live';
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Billing: the owner starts a Stripe Checkout, Stripe webhooks keep billing_status in sync
-- ---------------------------------------------------------------------------------------------
create or replace function public.camera_billing_checkout(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_package text;
  v_gym text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not public.can_manage_camera_order(p_order_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_camera_order_owner(p_order_id) then raise exception 'owner_required' using errcode = '42501'; end if;
  if v_order.status not in ('accepted', 'site_visit', 'installation', 'installed', 'live') then raise exception 'not_accepted' using errcode = '55000'; end if;
  if v_order.billing_status in ('active', 'past_due') then raise exception 'billing_active' using errcode = '55000'; end if;
  if v_order.quote_monthly is null or v_order.quote_monthly <= 0 then raise exception 'no_monthly_price' using errcode = '55000'; end if;
  select name into v_package from camera_packages where id = v_order.package_id;
  select name into v_gym from gyms where id = v_order.gym_id;
  -- billing_updated_at stays: it orders Stripe events by their own creation time only.
  update camera_orders set billing_status = 'pending' where id = p_order_id;
  return jsonb_build_object('order_id', v_order.id, 'gym_id', v_order.gym_id, 'gym_name', v_gym, 'package_name', coalesce(v_package, v_order.package_id),
    'quote_monthly', v_order.quote_monthly, 'quote_currency', v_order.quote_currency, 'stripe_customer_id', v_order.stripe_customer_id);
end;
$$;

-- Stripe events for camera packages: same deduplication as apply_stripe_event (stripe_events), separate state.
create or replace function public.apply_camera_billing_event(p_event_id text, p_type text, p_hash text, p_object jsonb, p_created bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event stripe_events;
  v_meta jsonb;
  v_order_id uuid;
  v_status text;
  v_sub text;
  v_at timestamptz := coalesce(to_timestamp(p_created), now());
begin
  insert into stripe_events(event_id, type, payload_hash, status) values (p_event_id, p_type, p_hash, 'received') on conflict (event_id) do nothing;
  select * into v_event from stripe_events where event_id = p_event_id for update;
  if v_event.status = 'processed' then return false; end if;
  if v_event.payload_hash <> p_hash then raise exception 'event_payload_mismatch'; end if;

  -- Sessions and subscriptions carry the metadata themselves; invoices under (parent.)subscription_details.
  v_meta := case
    when p_object->'metadata'->>'kind' = 'camera_package' then p_object->'metadata'
    when p_object->'parent'->'subscription_details'->'metadata'->>'kind' = 'camera_package' then p_object->'parent'->'subscription_details'->'metadata'
    when p_object->'subscription_details'->'metadata'->>'kind' = 'camera_package' then p_object->'subscription_details'->'metadata'
    else '{}'::jsonb end;
  begin
    v_order_id := nullif(v_meta->>'order_id', '')::uuid;
  exception when invalid_text_representation then
    v_order_id := null;
  end;
  v_sub := case
    when p_type like 'customer.subscription.%' then p_object->>'id'
    when p_type like 'checkout.session.%' then p_object->>'subscription'
    else coalesce(p_object->>'subscription', p_object->'parent'->'subscription_details'->>'subscription') end;
  if v_order_id is null and v_sub is not null then
    select id into v_order_id from camera_orders where stripe_subscription_id = v_sub;
  end if;

  if v_order_id is not null and exists (select 1 from camera_orders where id = v_order_id) then
    if p_type = 'checkout.session.completed' then
      update camera_orders set
        stripe_customer_id = coalesce(p_object->>'customer', stripe_customer_id),
        stripe_subscription_id = coalesce(v_sub, stripe_subscription_id),
        billing_status = case when p_object->>'payment_status' in ('paid', 'no_payment_required') then 'active' else 'pending' end,
        billing_updated_at = v_at
      where id = v_order_id and (billing_updated_at is null or billing_updated_at <= v_at);
    elsif p_type = 'checkout.session.expired' then
      update camera_orders set billing_status = 'none', billing_updated_at = v_at
      where id = v_order_id and billing_status = 'pending' and stripe_subscription_id is null;
    elsif p_type like 'customer.subscription.%' then
      v_status := case
        when p_type = 'customer.subscription.deleted' then 'cancelled'
        when p_object->>'status' in ('active', 'trialing') then 'active'
        when p_object->>'status' in ('past_due', 'unpaid', 'paused') then 'past_due'
        when p_object->>'status' in ('canceled', 'incomplete_expired') then 'cancelled'
        else 'pending' end;
      update camera_orders set
        stripe_customer_id = coalesce(p_object->>'customer', stripe_customer_id),
        stripe_subscription_id = coalesce(v_sub, stripe_subscription_id),
        billing_status = v_status,
        billing_updated_at = v_at
      where id = v_order_id and (billing_updated_at is null or billing_updated_at <= v_at);
    elsif p_type = 'invoice.payment_failed' then
      update camera_orders set billing_status = 'past_due', billing_updated_at = v_at
      where id = v_order_id and billing_status <> 'cancelled' and (billing_updated_at is null or billing_updated_at <= v_at);
    end if;
    if p_type in ('checkout.session.completed', 'customer.subscription.deleted', 'invoice.payment_failed') then
      insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
        values (null, 'camera_billing.' || p_type, 'camera_order', v_order_id, jsonb_build_object('event_id', p_event_id));
    end if;
  end if;

  update stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Offline alerts (opened and resolved by /api/cron/camera-health)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.camera_alerts (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  camera_id uuid not null references public.gym_cameras(id) on delete cascade,
  kind text not null default 'offline' check (kind in ('offline')),
  started_at timestamptz not null default now(),
  notified_at timestamptz,
  resolved_at timestamptz,
  email_sent boolean not null default false
);
create unique index if not exists camera_alerts_open_idx on public.camera_alerts(camera_id, kind) where resolved_at is null;
create index if not exists camera_alerts_gym_idx on public.camera_alerts(gym_id, started_at desc);

alter table public.camera_alerts enable row level security;
revoke all on public.camera_alerts from anon, authenticated;
grant select on public.camera_alerts to authenticated;
drop policy if exists camera_alerts_read on public.camera_alerts;
create policy camera_alerts_read on public.camera_alerts for select to authenticated using (public.can_manage_gym(gym_id));

-- Resolves alerts of cameras that are back (or switched off), opens one per enabled camera silent for longer than
-- p_minutes, and returns { resolved, opened, pending: [alerts still waiting for their e-mail, with the owners' addresses] }.
-- Cameras that never reported (last_seen_at null) are still being set up and raise no alert.
create or replace function public.sync_camera_alerts(p_minutes integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - make_interval(mins => greatest(coalesce(p_minutes, 30), 5));
  v_resolved integer;
  v_opened integer;
  v_pending jsonb;
begin
  update camera_alerts a set resolved_at = now()
  from gym_cameras c
  where a.camera_id = c.id and a.resolved_at is null and (not c.enabled or c.last_seen_at >= v_cutoff);
  get diagnostics v_resolved = row_count;

  insert into camera_alerts(gym_id, camera_id, kind, started_at)
  select c.gym_id, c.id, 'offline', now() from gym_cameras c
  where c.enabled and c.last_seen_at is not null and c.last_seen_at < v_cutoff
    and not exists (select 1 from camera_alerts a where a.camera_id = c.id and a.kind = 'offline' and a.resolved_at is null)
  on conflict do nothing;
  get diagnostics v_opened = row_count;

  select coalesce(jsonb_agg(jsonb_build_object(
      'alert_id', a.id, 'gym_id', a.gym_id, 'gym_name', g.name, 'camera_id', c.id, 'camera_name', c.name,
      'last_seen_at', c.last_seen_at, 'started_at', a.started_at,
      'emails', coalesce((select jsonb_agg(distinct p.email) from profiles p
                where p.email <> '' and (p.id = g.owner_id or exists (select 1 from gym_staff s where s.gym_id = g.id and s.user_id = p.id and s.role = 'gym_owner'))), '[]'::jsonb)
    ) order by a.started_at), '[]'::jsonb)
  into v_pending
  from camera_alerts a join gym_cameras c on c.id = a.camera_id join gyms g on g.id = a.gym_id
  where a.resolved_at is null and a.notified_at is null;

  return jsonb_build_object('resolved', v_resolved, 'opened', v_opened, 'pending', v_pending);
end;
$$;

create or replace function public.mark_camera_alert_notified(p_alert_id uuid, p_email_sent boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update camera_alerts set notified_at = now(), email_sent = coalesce(p_email_sent, false) where id = p_alert_id and notified_at is null;
$$;

-- ---------------------------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------------------------
revoke all on function public.is_installer() from public, anon;
revoke all on function public.is_order_installer(uuid) from public, anon;
revoke all on function public.can_manage_camera_order(uuid) from public, anon;
revoke all on function public.is_camera_order_owner(uuid) from public, anon;
revoke all on function public.camera_order_sites() from public, anon;
revoke all on function public.installer_report(uuid, text, text) from public, anon;
revoke all on function public.can_edit_camera_photos(uuid) from public, anon;
revoke all on function public.add_camera_order_photo(uuid, text) from public, anon;
revoke all on function public.remove_camera_order_photo(uuid) from public, anon;
revoke all on function public.drop_camera_order_photos() from public, anon, authenticated;
revoke all on function public.can_read_camera_photo(text) from public, anon;
revoke all on function public.can_write_camera_photo(text) from public, anon;
revoke all on function public.prepare_camera_acceptance(uuid, jsonb, text) from public, anon;
revoke all on function public.sign_camera_acceptance(uuid, text) from public, anon;
revoke all on function public.camera_billing_checkout(uuid) from public, anon;
revoke all on function public.apply_camera_billing_event(text, text, text, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.sync_camera_alerts(integer) from public, anon, authenticated;
revoke all on function public.mark_camera_alert_notified(uuid, boolean) from public, anon, authenticated;

grant execute on function public.is_installer() to authenticated;
grant execute on function public.is_order_installer(uuid) to authenticated;
grant execute on function public.can_manage_camera_order(uuid) to authenticated;
grant execute on function public.is_camera_order_owner(uuid) to authenticated;
grant execute on function public.camera_order_sites() to authenticated;
grant execute on function public.installer_report(uuid, text, text) to authenticated;
grant execute on function public.can_edit_camera_photos(uuid) to authenticated;
grant execute on function public.add_camera_order_photo(uuid, text) to authenticated;
grant execute on function public.remove_camera_order_photo(uuid) to authenticated;
grant execute on function public.can_read_camera_photo(text) to authenticated;
grant execute on function public.can_write_camera_photo(text) to authenticated;
grant execute on function public.prepare_camera_acceptance(uuid, jsonb, text) to authenticated;
grant execute on function public.sign_camera_acceptance(uuid, text) to authenticated;
grant execute on function public.camera_billing_checkout(uuid) to authenticated;
grant execute on function public.apply_camera_billing_event(text, text, text, jsonb, bigint) to service_role;
grant execute on function public.sync_camera_alerts(integer) to service_role;
grant execute on function public.mark_camera_alert_notified(uuid, boolean) to service_role;
