-- Gymora Live Floor: voluntary repetition counting and form hints (pose estimation).
-- Only for members who consented in the app, and only while they run a set they started themselves.
-- The camera worker evaluates joint angles of the person in that device zone and sends counts only:
-- no images, no keypoints, no body measurements are stored. Gym staff cannot read these sessions.
-- Idempotent: safe to run again.

create table if not exists public.pose_consents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  granted_at timestamptz not null default now()
);

create table if not exists public.pose_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  gym_id uuid not null references public.gyms(id) on delete cascade,
  device_id uuid references public.gym_devices(id) on delete set null,
  device_name text not null,
  exercise text not null check (exercise in ('squat', 'leg_press', 'bench_press', 'shoulder_press', 'biceps_curl', 'row', 'lat_pulldown')),
  status text not null default 'active' check (status in ('active', 'ended', 'expired')),
  reps integer not null default 0 check (reps between 0 and 500),
  hints jsonb not null default '{}'::jsonb check (jsonb_typeof(hints) = 'object'),
  last_hint text check (last_hint in ('partial_range', 'too_fast', 'uneven')),
  last_hint_at timestamptz,
  started_at timestamptz not null default now(),
  last_update_at timestamptz,
  ended_at timestamptz
);
create unique index if not exists pose_sessions_active_user_idx on public.pose_sessions(user_id) where status = 'active';
create unique index if not exists pose_sessions_active_device_idx on public.pose_sessions(device_id) where status = 'active';
create index if not exists pose_sessions_user_time_idx on public.pose_sessions(user_id, started_at desc);

alter table public.pose_consents enable row level security;
alter table public.pose_sessions enable row level security;
drop policy if exists pose_consents_own on public.pose_consents;
create policy pose_consents_own on public.pose_consents for select to authenticated using (user_id = auth.uid());
-- Own sessions only. Platform admins may read them for support; gym staff may not (individual body data).
drop policy if exists pose_sessions_own on public.pose_sessions;
create policy pose_sessions_own on public.pose_sessions for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
);
-- Writes only through the functions below (members) and the server with the camera token (counts).
revoke insert, update, delete, truncate on public.pose_consents from anon, authenticated;
revoke insert, update, delete, truncate on public.pose_sessions from anon, authenticated;

-- A set ends by itself after 10 minutes without a counted movement or after 45 minutes.
create or replace function public.expire_pose_sessions()
returns integer
language sql
security definer
set search_path = public
as $$
  with expired as (
    update pose_sessions
       set status = 'expired', ended_at = now()
     where status = 'active'
       and (coalesce(last_update_at, started_at) < now() - interval '10 minutes' or started_at < now() - interval '45 minutes')
    returning 1
  )
  select count(*)::int from expired;
$$;

create or replace function public.grant_pose_consent(p_version text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_version is null or length(p_version) not between 1 and 20 then raise exception 'invalid_version' using errcode = '22023'; end if;
  insert into pose_consents(user_id, version, granted_at) values (auth.uid(), p_version, now())
    on conflict (user_id) do update set version = excluded.version, granted_at = excluded.granted_at
    returning granted_at into v_at;
  return v_at;
end;
$$;

-- Revoking stops any running set at once; by default the stored counts are deleted too.
create or replace function public.revoke_pose_consent(p_delete_history boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from pose_consents where user_id = auth.uid();
  update pose_sessions set status = 'ended', ended_at = now() where user_id = auth.uid() and status = 'active';
  if coalesce(p_delete_history, true) then
    delete from pose_sessions where user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.start_pose_session(p_device_id uuid, p_exercise text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_device record;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from pose_consents where user_id = v_uid) then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  if p_exercise is null or p_exercise not in ('squat', 'leg_press', 'bench_press', 'shoulder_press', 'biceps_curl', 'row', 'lat_pulldown') then
    raise exception 'invalid_exercise' using errcode = '22023';
  end if;
  select d.id, d.gym_id, d.name, c.enabled as camera_enabled, c.last_seen_at
    into v_device
    from gym_devices d
    join gyms g on g.id = d.gym_id and g.status = 'approved'
    left join gym_cameras c on c.id = d.camera_id
   where d.id = p_device_id;
  if not found then raise exception 'device_not_found' using errcode = 'P0002'; end if;
  if not coalesce(v_device.camera_enabled, false) or v_device.last_seen_at is null or v_device.last_seen_at < now() - interval '1 minute' then
    raise exception 'camera_offline' using errcode = '55000';
  end if;
  perform expire_pose_sessions();
  -- Switching to another device ends the previous set.
  update pose_sessions set status = 'ended', ended_at = now() where user_id = v_uid and status = 'active';
  if exists (select 1 from pose_sessions where device_id = p_device_id and status = 'active') then
    raise exception 'device_busy' using errcode = '55000';
  end if;
  insert into pose_sessions(user_id, gym_id, device_id, device_name, exercise)
  values (v_uid, v_device.gym_id, v_device.id, v_device.name, p_exercise)
  returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'device_busy' using errcode = '55000'; -- two starts at the same moment
end;
$$;

create or replace function public.end_pose_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  update pose_sessions set status = 'ended', ended_at = now()
   where id = p_session_id and user_id = auth.uid() and status = 'active';
  return found;
end;
$$;

revoke all on function public.expire_pose_sessions() from public, anon;
revoke all on function public.grant_pose_consent(text) from public, anon;
revoke all on function public.revoke_pose_consent(boolean) from public, anon;
revoke all on function public.start_pose_session(uuid, text) from public, anon;
revoke all on function public.end_pose_session(uuid) from public, anon;
grant execute on function public.expire_pose_sessions() to authenticated, service_role;
grant execute on function public.grant_pose_consent(text) to authenticated;
grant execute on function public.revoke_pose_consent(boolean) to authenticated;
grant execute on function public.start_pose_session(uuid, text) to authenticated;
grant execute on function public.end_pose_session(uuid) to authenticated;
