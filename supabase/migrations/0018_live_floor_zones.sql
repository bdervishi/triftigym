-- Gymora Live Floor: zone editor and traffic light.
-- * gym_devices.max_minutes: how long a device may be used before the Live Floor shows it yellow
--   ("Sollte bald frei werden"). Empty = no limit. Set per device in the zone editor.
-- * device_usage_report: per device also the busiest weekday hour (peak_load, peak_dow, peak_hour),
--   used for the bottleneck hint ("zusätzliches Gerät prüfen"), plus camera_id and max_minutes.
-- Idempotent: safe to run again.

alter table public.gym_devices add column if not exists max_minutes integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'gym_devices_max_minutes_check') then
    alter table public.gym_devices add constraint gym_devices_max_minutes_check check (max_minutes is null or max_minutes between 1 and 240);
  end if;
end $$;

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
    select d.id, d.gym_id, d.camera_id, d.name, d.category, d.max_minutes, d.occupancy, d.last_observed_at,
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
  ), slots as (
    select p.device_id,
           extract(isodow from p.h at time zone 'Europe/Zurich')::int as dow,
           extract(hour from p.h at time zone 'Europe/Zurich')::int as hour,
           coalesce(sum(p.minutes) filter (where p.status = 'occupied'), 0) as occupied,
           sum(p.minutes) as observed
      from parts p group by 1, 2, 3
  ), peaks as (
    -- Busiest weekday hour per device, only where the camera watched at least 30 minutes in total.
    select distinct on (device_id) device_id, dow, hour, occupied / observed as load
      from slots where observed >= 30
     order by device_id, occupied / observed desc, observed desc, dow, hour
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
        'longest_minutes', round(coalesce(se.longest, 0), 1),
        'camera_id', d.camera_id,
        'max_minutes', d.max_minutes,
        'peak_load', round(pk.load, 3),
        'peak_dow', pk.dow,
        'peak_hour', pk.hour
      ) order by d.gym_name, d.name)
      from devs d join per_device pd on pd.device_id = d.id
      left join sessions se on se.device_id = d.id
      left join peaks pk on pk.device_id = d.id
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
