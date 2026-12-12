-- Gymora Live Floor: usage history (Auslastung).
-- Stores only status intervals per device (from, to, free/occupied/clearing). No images, no people, no identifiers.
-- Utilisation = time occupied / time observed by the camera, so camera outages and closed hours do not count.

create table if not exists public.gym_device_status_log (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.gym_devices(id) on delete cascade,
  gym_id uuid not null references public.gyms(id) on delete cascade,
  status public.device_occupancy not null check (status <> 'offline'),
  started_at timestamptz not null,
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index if not exists gym_device_status_log_open_idx on public.gym_device_status_log(device_id) where ended_at is null;
create index if not exists gym_device_status_log_gym_time_idx on public.gym_device_status_log(gym_id, started_at);
create index if not exists gym_device_status_log_device_time_idx on public.gym_device_status_log(device_id, started_at);

alter table public.gym_device_status_log enable row level security;
drop policy if exists gym_device_status_log_read on public.gym_device_status_log;
create policy gym_device_status_log_read on public.gym_device_status_log for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'platform_admin')
  or exists (select 1 from public.gym_staff s where s.gym_id = gym_device_status_log.gym_id and s.user_id = auth.uid())
);
-- Only the trigger below writes the log.
revoke insert, update, delete, truncate on public.gym_device_status_log from anon, authenticated;

-- The camera worker reports every ~2 s. A new interval starts only when the status changes,
-- or after a reporting gap of more than 2 minutes (camera or network outage): the previous
-- interval then ends 30 s after the last report, so the outage is not counted as observed time.
create or replace function public.log_gym_device_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz := new.last_observed_at;
  v_gap boolean := false;
begin
  if v_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_gap := old.last_observed_at is null or v_at - old.last_observed_at > interval '2 minutes';
    if new.occupancy is not distinct from old.occupancy and new.gym_id is not distinct from old.gym_id and not v_gap then
      return new;
    end if;
    update public.gym_device_status_log
       set ended_at = greatest(started_at, case
         when v_gap and old.last_observed_at is not null then least(v_at, old.last_observed_at + interval '30 seconds')
         else v_at end)
     where device_id = new.id and ended_at is null;
  end if;
  if new.occupancy <> 'offline' then
    insert into public.gym_device_status_log(device_id, gym_id, status, started_at)
    values (new.id, new.gym_id, new.occupancy, v_at);
  end if;
  return new;
end;
$$;
revoke all on function public.log_gym_device_status() from public, anon, authenticated;

drop trigger if exists gym_devices_status_log on public.gym_devices;
create trigger gym_devices_status_log
  after insert or update of occupancy, last_observed_at, gym_id on public.gym_devices
  for each row execute function public.log_gym_device_status();

-- Usage report for admins (all gyms) and gym staff (their gyms).
-- p_days: 1 = today, 7 = this and the previous 6 days, ... (Europe/Zurich calendar days, max 92).
create or replace function public.device_usage_report(p_gym_id uuid default null, p_days integer default 7, p_device_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_to timestamptz := now();
  v_from timestamptz;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 92 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  select exists (select 1 from profiles where id = v_uid and role = 'platform_admin') into v_admin;
  if not v_admin and not exists (
    select 1 from gym_staff s where s.user_id = v_uid and (p_gym_id is null or s.gym_id = p_gym_id)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_from := (date_trunc('day', v_to at time zone 'Europe/Zurich') - make_interval(days => p_days - 1)) at time zone 'Europe/Zurich';

  with gyms_allowed as (
    select g.id, g.name, g.city
      from gyms g
     where (p_gym_id is null or g.id = p_gym_id)
       and (v_admin or exists (select 1 from gym_staff s where s.gym_id = g.id and s.user_id = v_uid))
  ), devs as (
    select d.id, d.gym_id, d.name, d.category, d.occupancy, d.last_observed_at,
           ga.name as gym_name, ga.city as gym_city, c.name as camera_name, c.enabled as camera_enabled, c.last_seen_at as camera_seen
      from gym_devices d
      join gyms_allowed ga on ga.id = d.gym_id
      left join gym_cameras c on c.id = d.camera_id
     where p_device_id is null or d.id = p_device_id
  ), iv as (
    select l.device_id, l.status, l.started_at,
           greatest(l.started_at, v_from) as s,
           least(coalesce(l.ended_at, least(v_to, d.last_observed_at + interval '30 seconds')), v_to) as e
      from gym_device_status_log l
      join devs d on d.id = l.device_id
     where l.started_at < v_to and (l.ended_at is null or l.ended_at > v_from)
  ), iv2 as (
    select * from iv where e > s
  ), parts as (
    select iv2.device_id, iv2.status, h,
           extract(epoch from least(iv2.e, h + interval '1 hour') - greatest(iv2.s, h))::numeric / 60 as minutes
      from iv2, generate_series(date_trunc('hour', iv2.s), iv2.e - interval '1 microsecond', interval '1 hour') as h
  ), per_device as (
    select d.id as device_id,
           coalesce(sum(p.minutes) filter (where p.status = 'occupied'), 0) as occupied,
           coalesce(sum(p.minutes), 0) as observed
      from devs d left join parts p on p.device_id = d.id
     group by d.id
  ), sessions as (
    select device_id,
           count(*) filter (where started_at >= v_from) as n,
           max(extract(epoch from e - s)::numeric / 60) as longest
      from iv2 where status = 'occupied'
     group by device_id
  ), daily as (
    select (h at time zone 'Europe/Zurich')::date as day,
           coalesce(sum(minutes) filter (where status = 'occupied'), 0) as occupied,
           sum(minutes) as observed
      from parts group by 1
  ), heat as (
    select extract(isodow from h at time zone 'Europe/Zurich')::int as dow,
           extract(hour from h at time zone 'Europe/Zurich')::int as hour,
           coalesce(sum(minutes) filter (where status = 'occupied'), 0) as occupied,
           sum(minutes) as observed
      from parts group by 1, 2
  )
  select jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'days', p_days,
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'device_id', d.id, 'name', d.name, 'category', d.category,
        'gym_id', d.gym_id, 'gym_name', d.gym_name, 'gym_city', d.gym_city, 'camera_name', d.camera_name,
        'status', case when d.camera_enabled and d.camera_seen > v_to - interval '20 seconds' then d.occupancy::text else 'offline' end,
        'occupied_minutes', round(pd.occupied, 1),
        'observed_minutes', round(pd.observed, 1),
        'sessions', coalesce(se.n, 0),
        'longest_minutes', round(coalesce(se.longest, 0), 1)
      ) order by d.gym_name, d.name)
      from devs d join per_device pd on pd.device_id = d.id left join sessions se on se.device_id = d.id
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'occupied_minutes', round(occupied, 1), 'observed_minutes', round(observed, 1)) order by day) from daily
    ), '[]'::jsonb),
    'heatmap', coalesce((
      select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'occupied_minutes', round(occupied, 1), 'observed_minutes', round(observed, 1)) order by dow, hour) from heat
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.device_usage_report(uuid, integer, uuid) from public, anon;
grant execute on function public.device_usage_report(uuid, integer, uuid) to authenticated;

-- Typical load per hour for today's weekday (last 4 weeks), for every device the caller may see on the Live Floor.
-- Aggregated over many days, so it reveals nothing about individual visits. Hours with under 60 observed minutes are left out.
create or replace function public.device_busy_forecast()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select auth.uid() as uid, now() as t, now() - interval '28 days' as f,
           extract(isodow from now() at time zone 'Europe/Zurich')::int as dow
  ), devs as (
    select d.id, d.last_observed_at
      from gym_devices d, me
     where me.uid is not null and (
       exists (select 1 from profiles p where p.id = me.uid and p.role = 'platform_admin')
       or exists (select 1 from gym_staff s where s.gym_id = d.gym_id and s.user_id = me.uid)
       or exists (select 1 from gyms g where g.id = d.gym_id and g.status = 'approved'))
  ), iv as (
    select l.device_id, l.status,
           greatest(l.started_at, me.f) as s,
           least(coalesce(l.ended_at, least(me.t, d.last_observed_at + interval '30 seconds')), me.t) as e
      from gym_device_status_log l join devs d on d.id = l.device_id, me
     where l.started_at < me.t and (l.ended_at is null or l.ended_at > me.f)
  ), parts as (
    select iv.device_id, iv.status, h,
           extract(epoch from least(iv.e, h + interval '1 hour') - greatest(iv.s, h))::numeric / 60 as minutes
      from iv, generate_series(date_trunc('hour', iv.s), iv.e - interval '1 microsecond', interval '1 hour') as h
     where iv.e > iv.s
  ), hours as (
    select p.device_id, extract(hour from p.h at time zone 'Europe/Zurich')::int as hour,
           coalesce(sum(p.minutes) filter (where p.status = 'occupied'), 0) as occupied, sum(p.minutes) as observed
      from parts p, me
     where extract(isodow from p.h at time zone 'Europe/Zurich')::int = me.dow
     group by 1, 2
  )
  select coalesce(jsonb_object_agg(device_id, hours), '{}'::jsonb)
    from (
      select device_id, jsonb_agg(jsonb_build_object('hour', hour, 'load', round(occupied / observed, 2)) order by hour) as hours
        from hours where observed >= 60
       group by device_id
    ) per_device;
$$;
revoke all on function public.device_busy_forecast() from public, anon;
grant execute on function public.device_busy_forecast() to authenticated;
