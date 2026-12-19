-- Gym management after onboarding.
-- 1) Owners (and admins) edit their studio profile: description, address, phone, website and the opening hours of the
--    main location. Status, slug, payout account and team stay operator controlled (0003); hence an RPC, not an RLS update.
-- 2) Admins approve, reject, suspend and reactivate gyms, with a reason in the audit log.
-- 3) Admins give an admin-created gym (0008, no owner) its owner by e-mail address.
-- Safe to run more than once.

alter table public.gyms add column if not exists phone text;
alter table public.gyms add column if not exists website text;

-- Opening hours: {"mon": "06:00-22:00", "sat": "08:00-12:00, 14:00-18:00", ...}; a missing day means closed.
create or replace function public.valid_opening_hours(p_hours jsonb)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(coalesce(p_hours, '{}'::jsonb)) = 'object' and not exists (
    select 1 from jsonb_each(coalesce(p_hours, '{}'::jsonb)) e
    where e.key not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
       or jsonb_typeof(e.value) <> 'string'
       or (e.value #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]-(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)(, ([01][0-9]|2[0-3]):[0-5][0-9]-(([01][0-9]|2[0-3]):[0-5][0-9]|24:00))?$'
  );
$$;

-- True for the gym's owner (owner_id or a gym_owner staff entry) and platform admins; managers may not edit the profile.
create or replace function public.can_edit_gym_profile(p_gym_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin()
    or exists (select 1 from public.gyms where id = p_gym_id and owner_id = auth.uid())
    or exists (select 1 from public.gym_staff where gym_id = p_gym_id and user_id = auth.uid() and role = 'gym_owner');
$$;

create or replace function public.update_gym_profile(p_gym_id uuid, p_profile jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_gym public.gyms;
  v_location uuid;
  v_text text;
  v_hours jsonb := coalesce(p_profile -> 'opening_hours', '{}'::jsonb);
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v_gym from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  if v_gym.status = 'rejected' then raise exception 'gym_rejected' using errcode = '42501'; end if;

  -- Lengths and formats; empty strings clear optional fields.
  foreach v_text in array array['description', 'address', 'postal_code', 'city', 'phone', 'website'] loop
    if jsonb_typeof(p_profile -> v_text) not in ('string', 'null') then raise exception 'invalid_%', v_text using errcode = '22023'; end if;
  end loop;
  if char_length(coalesce(p_profile ->> 'description', '')) > 2000 then raise exception 'invalid_description' using errcode = '22023'; end if;
  if char_length(trim(coalesce(p_profile ->> 'address', ''))) not between 3 and 200 then raise exception 'invalid_address' using errcode = '22023'; end if;
  if trim(coalesce(p_profile ->> 'postal_code', '')) !~ '^[0-9]{4}$' then raise exception 'invalid_postal_code' using errcode = '22023'; end if;
  if char_length(trim(coalesce(p_profile ->> 'city', ''))) not between 2 and 100 then raise exception 'invalid_city' using errcode = '22023'; end if;
  if coalesce(p_profile ->> 'phone', '') !~ '^(\+?[0-9 ()/-]{6,30})?$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if coalesce(p_profile ->> 'website', '') !~ '^(https://[^\s<>"]{3,200})?$' then raise exception 'invalid_website' using errcode = '22023'; end if;
  if not public.valid_opening_hours(v_hours) then raise exception 'invalid_opening_hours' using errcode = '22023'; end if;

  update public.gyms set
    description = nullif(trim(p_profile ->> 'description'), ''),
    address = trim(p_profile ->> 'address'),
    postal_code = trim(p_profile ->> 'postal_code'),
    city = trim(p_profile ->> 'city'),
    phone = nullif(trim(p_profile ->> 'phone'), ''),
    website = nullif(trim(p_profile ->> 'website'), '')
  where id = p_gym_id;

  -- The main location is the oldest one; it carries the address members see and the opening hours.
  select id into v_location from public.gym_locations where gym_id = p_gym_id order by created_at, id limit 1 for update;
  if v_location is null then
    insert into public.gym_locations (gym_id, name, address, city, opening_hours)
    values (p_gym_id, 'Hauptstandort', trim(p_profile ->> 'address'), trim(p_profile ->> 'city'), v_hours) returning id into v_location;
  else
    update public.gym_locations set address = trim(p_profile ->> 'address'), city = trim(p_profile ->> 'city'), opening_hours = v_hours
    where id = v_location;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.profile_updated', 'gym', p_gym_id, jsonb_build_object('location_id', v_location));
  return jsonb_build_object('gym_id', p_gym_id, 'location_id', v_location);
end;
$$;

create or replace function public.admin_set_gym_status(p_gym_id uuid, p_status public.gym_status, p_reason text default null)
returns public.gym_status language plpgsql security definer set search_path = public as $$
declare v_gym public.gyms;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  select * into v_gym from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  if v_gym.status = p_status then return p_status; end if;
  -- Allowed moves: new or in review → approved / rejected / under_review; approved ↔ suspended; rejected stays rejected.
  if not (
    (v_gym.status in ('pending', 'under_review') and p_status in ('under_review', 'approved', 'rejected'))
    or (v_gym.status = 'approved' and p_status = 'suspended')
    or (v_gym.status = 'suspended' and p_status in ('approved', 'rejected'))
  ) then raise exception 'status_change_not_allowed' using errcode = 'P0001'; end if;
  if p_status in ('suspended', 'rejected') and char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if p_status = 'approved' and not exists (select 1 from public.gym_locations where gym_id = p_gym_id and active) then
    raise exception 'location_required' using errcode = 'P0001';
  end if;
  update public.gyms set status = p_status where id = p_gym_id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.status_changed', 'gym', p_gym_id,
    jsonb_build_object('from', v_gym.status, 'to', p_status, 'reason', nullif(left(trim(coalesce(p_reason, '')), 500), '')));
  return p_status;
end;
$$;

create or replace function public.admin_assign_gym_owner(p_gym_id uuid, p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_user public.profiles;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  if not exists (select 1 from public.gyms where id = p_gym_id) then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  select * into v_user from public.profiles where lower(email) = lower(trim(p_email)) for update;
  if not found or v_user.deleted_at is not null then raise exception 'account_not_found' using errcode = 'P0002'; end if;
  -- Admins keep their role; a member account becomes a gym owner (as in approve_partner_application).
  if v_user.role = 'platform_admin' then raise exception 'role_not_supported' using errcode = 'P0001'; end if;
  insert into public.gym_staff (gym_id, user_id, role) values (p_gym_id, v_user.id, 'gym_owner')
    on conflict (gym_id, user_id) do update set role = 'gym_owner';
  update public.gyms set owner_id = coalesce(owner_id, v_user.id) where id = p_gym_id;
  update public.profiles set role = 'gym_owner' where id = v_user.id and role in ('member', 'gym_manager');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.owner_assigned', 'gym', p_gym_id, jsonb_build_object('user_id', v_user.id));
  return v_user.id;
end;
$$;

revoke all on function public.valid_opening_hours(jsonb) from public;
revoke all on function public.can_edit_gym_profile(uuid) from public, anon;
revoke all on function public.update_gym_profile(uuid, jsonb) from public, anon;
revoke all on function public.admin_set_gym_status(uuid, public.gym_status, text) from public, anon;
revoke all on function public.admin_assign_gym_owner(uuid, text) from public, anon;
grant execute on function public.valid_opening_hours(jsonb) to authenticated, service_role;
grant execute on function public.can_edit_gym_profile(uuid) to authenticated, service_role;
grant execute on function public.update_gym_profile(uuid, jsonb) to authenticated;
grant execute on function public.admin_set_gym_status(uuid, public.gym_status, text) to authenticated;
grant execute on function public.admin_assign_gym_owner(uuid, text) to authenticated;
