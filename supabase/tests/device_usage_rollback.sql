-- Run only against a disposable test database. All fixtures roll back.
-- Device usage history: intervals from status changes, camera outages excluded, access only for admins and gym staff.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.gym_device_status_log') is null then
    raise exception 'Migration 0017_device_usage.sql is not applied: table gym_device_status_log missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('d1111111-1111-4111-8111-111111111111','du-admin@example.test','{}'),
 ('d2222222-2222-4222-8222-222222222222','du-owner@example.test','{}'),
 ('d3333333-3333-4333-8333-333333333333','du-member@example.test','{}');
update public.profiles set role='platform_admin' where id='d1111111-1111-4111-8111-111111111111';
insert into public.gyms(id,name,slug,status) values
 ('e1111111-1111-4111-8111-111111111111','DU Approved','du-approved','approved'),
 ('e2222222-2222-4222-8222-222222222222','DU Review','du-review','under_review');
insert into public.gym_staff(gym_id,user_id,role) values('e1111111-1111-4111-8111-111111111111','d2222222-2222-4222-8222-222222222222','gym_owner');
insert into public.gym_cameras(id,gym_id,name,enabled,last_seen_at) values
 ('f1111111-1111-4111-8111-111111111111','e1111111-1111-4111-8111-111111111111','DU Cam A',true,now()),
 ('f2222222-2222-4222-8222-222222222222','e2222222-2222-4222-8222-222222222222','DU Cam B',true,now());
insert into public.gym_devices(id,gym_id,camera_id,name,category,occupancy) values
 ('a0000001-0000-4000-8000-000000000001','e1111111-1111-4111-8111-111111111111','f1111111-1111-4111-8111-111111111111','Laufband 01','Cardio','offline'),
 ('a0000002-0000-4000-8000-000000000002','e1111111-1111-4111-8111-111111111111','f1111111-1111-4111-8111-111111111111','Beinpresse','Kraft','offline'),
 ('a0000003-0000-4000-8000-000000000003','e2222222-2222-4222-8222-222222222222','f2222222-2222-4222-8222-222222222222','Rudergerät','Cardio','offline');

-- Camera reports for Laufband 01, one per minute from t0 = 3 hours ago (the worker really sends every 2 s):
-- free 0-30 min, occupied 30-60, free 60-90, no reports 91-149 (camera outage), free 150-159, occupied at 160 (last report).
do $$ declare t int; begin
  for t in 0..160 loop
    continue when t > 90 and t < 150;
    update public.gym_devices
       set occupancy = (case when t < 30 then 'available' when t < 60 then 'occupied' when t < 160 then 'available' else 'occupied' end)::public.device_occupancy,
           last_observed_at = now() - interval '180 minutes' + make_interval(mins => t)
     where id = 'a0000001-0000-4000-8000-000000000001';
  end loop;
end $$;
update public.gym_devices set name='Laufband 1' where id='a0000001-0000-4000-8000-000000000001';

do $$ begin
  if (select count(*) from public.gym_device_status_log where device_id='a0000001-0000-4000-8000-000000000001') <> 5 then
    raise exception 'Expected 5 intervals (status changes and the outage), got %', (select count(*) from public.gym_device_status_log where device_id='a0000001-0000-4000-8000-000000000001');
  end if;
  if (select count(*) from public.gym_device_status_log where device_id='a0000001-0000-4000-8000-000000000001' and ended_at is null) <> 1 then
    raise exception 'Exactly one interval must stay open';
  end if;
  if not exists (select 1 from public.gym_device_status_log where device_id='a0000001-0000-4000-8000-000000000001'
                 and status='available' and ended_at = now()-interval '90 minutes'+interval '30 seconds') then
    raise exception 'Outage must end the interval 30 s after the last report';
  end if;
end $$;

-- Same weekday one week ago: Beinpresse occupied for 6 hours, Rudergerät (gym under review) too. Used by the forecast.
insert into public.gym_device_status_log(device_id,gym_id,status,started_at,ended_at) values
 ('a0000002-0000-4000-8000-000000000002','e1111111-1111-4111-8111-111111111111','occupied',now()-interval '7 days'-interval '3 hours',now()-interval '7 days'+interval '3 hours'),
 ('a0000003-0000-4000-8000-000000000003','e2222222-2222-4222-8222-222222222222','occupied',now()-interval '7 days'-interval '3 hours',now()-interval '7 days'+interval '3 hours');

set local role authenticated;
set local request.jwt.claim.sub='d2222222-2222-4222-8222-222222222222';
do $$ declare r jsonb; dev jsonb; begin
  r := public.device_usage_report(null, 2, null);
  if jsonb_array_length(r->'devices') <> 2 then raise exception 'Owner must see exactly the 2 devices of the own gym, got %', r->'devices'; end if;
  select x into dev from jsonb_array_elements(r->'devices') x where x->>'device_id'='a0000001-0000-4000-8000-000000000001';
  -- occupied: 30 + 0.5 (open interval until 30 s after the last report); observed: 30 + 30 + 30.5 + 10 + 0.5
  if (dev->>'occupied_minutes')::numeric <> 30.5 then raise exception 'occupied_minutes wrong: %', dev; end if;
  if (dev->>'observed_minutes')::numeric <> 101 then raise exception 'observed_minutes wrong: %', dev; end if;
  if (dev->>'sessions')::int <> 2 or (dev->>'longest_minutes')::numeric <> 30 then raise exception 'sessions wrong: %', dev; end if;
  if dev->>'status' <> 'occupied' or dev->>'name' <> 'Laufband 1' then raise exception 'status or name wrong: %', dev; end if;
  if (select sum((x->>'observed_minutes')::numeric) from jsonb_array_elements(r->'heatmap') x) <> 101 then raise exception 'heatmap does not add up: %', r->'heatmap'; end if;
  if (select sum((x->>'occupied_minutes')::numeric) from jsonb_array_elements(r->'daily') x) <> 30.5 then raise exception 'daily does not add up: %', r->'daily'; end if;
  if (select count(*) from public.gym_device_status_log) <> 6 then raise exception 'Owner must read the log of the own gym only'; end if;
  begin
    perform public.device_usage_report('e2222222-2222-4222-8222-222222222222', 7, null);
    raise exception 'Owner could read another gym';
  exception when insufficient_privilege then null; end;
  begin
    update public.gym_device_status_log set ended_at = now();
    raise exception 'Owner could change the log';
  exception when insufficient_privilege then null; end;
end $$;

set local request.jwt.claim.sub='d3333333-3333-4333-8333-333333333333';
do $$ declare f jsonb; begin
  begin
    perform public.device_usage_report(null, 7, null);
    raise exception 'Member could read the usage report';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.gym_device_status_log) <> 0 then raise exception 'Member can read the raw log'; end if;
  begin
    insert into public.gym_device_status_log(device_id,gym_id,status,started_at) values('a0000001-0000-4000-8000-000000000001','e1111111-1111-4111-8111-111111111111','occupied',now());
    raise exception 'Member could write the log';
  exception when insufficient_privilege then null; end;
  f := public.device_busy_forecast();
  if not (f ? 'a0000002-0000-4000-8000-000000000002') then raise exception 'Forecast misses the approved gym device: %', f; end if;
  if f ? 'a0000003-0000-4000-8000-000000000003' then raise exception 'Forecast leaks a device of a gym under review'; end if;
  if exists (select 1 from jsonb_array_elements(f->'a0000002-0000-4000-8000-000000000002') x where (x->>'load')::numeric <> 1) then raise exception 'Forecast load wrong: %', f; end if;
end $$;

set local request.jwt.claim.sub='d1111111-1111-4111-8111-111111111111';
do $$ declare r jsonb; begin
  r := public.device_usage_report(null, 2, 'a0000003-0000-4000-8000-000000000003');
  if jsonb_array_length(r->'devices') <> 1 then raise exception 'Admin must see any single device'; end if;
  begin
    perform public.device_usage_report(null, 0, null);
    raise exception 'Invalid period accepted';
  exception when invalid_parameter_value then null; end;
end $$;

set local role anon;
do $$ begin
  begin
    perform public.device_usage_report(null, 7, null);
    raise exception 'Anonymous report access allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
