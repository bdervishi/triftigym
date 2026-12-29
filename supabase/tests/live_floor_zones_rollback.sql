-- Run only against a disposable test database. All fixtures roll back.
-- Zone editor: max_minutes per device, owners may edit and delete only their own devices and cameras,
-- members may not; the usage report names the busiest hour per device (bottleneck hint).
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'gym_devices' and column_name = 'max_minutes') then
    raise exception 'Migration 0018_live_floor_zones.sql is not applied: column gym_devices.max_minutes missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c1111111-1111-4111-8111-111111111111','lz-owner@example.test','{}'),
 ('c2222222-2222-4222-8222-222222222222','lz-member@example.test','{}'),
 ('c3333333-3333-4333-8333-333333333333','lz-manager@example.test','{}');
insert into public.gyms(id,name,slug,status) values
 ('b1111111-1111-4111-8111-111111111111','LZ Own','lz-own','approved'),
 ('b2222222-2222-4222-8222-222222222222','LZ Other','lz-other','approved');
insert into public.gym_staff(gym_id,user_id,role) values
 ('b1111111-1111-4111-8111-111111111111','c1111111-1111-4111-8111-111111111111','gym_owner'),
 ('b1111111-1111-4111-8111-111111111111','c3333333-3333-4333-8333-333333333333','gym_manager');
insert into public.gym_cameras(id,gym_id,name,enabled,last_seen_at) values
 ('a1111111-1111-4111-8111-111111111111','b1111111-1111-4111-8111-111111111111','LZ Cam Own',true,now()),
 ('a2222222-2222-4222-8222-222222222222','b2222222-2222-4222-8222-222222222222','LZ Cam Other',true,now()),
 ('a3333333-3333-4333-8333-333333333333','b1111111-1111-4111-8111-111111111111','LZ Cam Empty',false,null);
insert into public.gym_devices(id,gym_id,camera_id,name,category,occupancy,zone_polygon) values
 ('a0000011-0000-4000-8000-000000000011','b1111111-1111-4111-8111-111111111111','a1111111-1111-4111-8111-111111111111','Bankdrücken','Kraft','offline','[[0.1,0.1],[0.4,0.1],[0.4,0.5]]'),
 ('a0000012-0000-4000-8000-000000000012','b1111111-1111-4111-8111-111111111111','a1111111-1111-4111-8111-111111111111','Kabelzug','Kraft','offline','[]'),
 ('a0000013-0000-4000-8000-000000000013','b2222222-2222-4222-8222-222222222222','a2222222-2222-4222-8222-222222222222','Fremdgerät','Cardio','offline','[]');

do $$ begin
  begin
    update public.gym_devices set max_minutes = 0 where id = 'a0000011-0000-4000-8000-000000000011';
    raise exception 'max_minutes 0 was accepted';
  exception when check_violation then null; end;
  begin
    update public.gym_devices set max_minutes = 241 where id = 'a0000011-0000-4000-8000-000000000011';
    raise exception 'max_minutes 241 was accepted';
  exception when check_violation then null; end;
end $$;

-- Bankdrücken: occupied for 45 of 60 minutes in one hour yesterday, Kabelzug: 10 of 60 minutes.
-- Times are whole hours in Europe/Zurich so the slot is the same on every server.
insert into public.gym_device_status_log(device_id,gym_id,status,started_at,ended_at)
select v.device_id, 'b1111111-1111-4111-8111-111111111111', v.status::public.device_occupancy,
       (date_trunc('day', now() at time zone 'Europe/Zurich') - interval '1 day' + interval '18 hours' + v.s) at time zone 'Europe/Zurich',
       (date_trunc('day', now() at time zone 'Europe/Zurich') - interval '1 day' + interval '18 hours' + v.e) at time zone 'Europe/Zurich'
  from (values
    ('a0000011-0000-4000-8000-000000000011'::uuid, 'occupied',  interval '0 minutes', interval '45 minutes'),
    ('a0000011-0000-4000-8000-000000000011'::uuid, 'available', interval '45 minutes', interval '60 minutes'),
    ('a0000012-0000-4000-8000-000000000012'::uuid, 'occupied',  interval '0 minutes', interval '10 minutes'),
    ('a0000012-0000-4000-8000-000000000012'::uuid, 'available', interval '10 minutes', interval '60 minutes')
  ) as v(device_id, status, s, e);

set local role authenticated;
set local request.jwt.claim.sub='c1111111-1111-4111-8111-111111111111';
do $$ declare n int; r jsonb; dev jsonb; begin
  update public.gym_devices set name = 'Bankdrücken 1', max_minutes = 15, zone_polygon = '[[0.2,0.2],[0.5,0.2],[0.5,0.6],[0.2,0.6]]'
   where id = 'a0000011-0000-4000-8000-000000000011';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Owner could not edit an own device'; end if;
  update public.gym_devices set name = 'Übernommen' where id = 'a0000013-0000-4000-8000-000000000013';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Owner could edit a device of another gym'; end if;
  update public.gym_cameras set name = 'Kraftbereich' where id = 'a1111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Owner could not rename an own camera'; end if;
  delete from public.gym_cameras where id = 'a2222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Owner could delete a camera of another gym'; end if;

  r := public.device_usage_report(null, 3, null);
  select x into dev from jsonb_array_elements(r->'devices') x where x->>'device_id' = 'a0000011-0000-4000-8000-000000000011';
  if (dev->>'max_minutes')::int <> 15 or dev->>'name' <> 'Bankdrücken 1' or dev->>'camera_id' <> 'a1111111-1111-4111-8111-111111111111' then
    raise exception 'max_minutes, name or camera_id missing in the report: %', dev;
  end if;
  if (dev->>'peak_load')::numeric <> 0.75 or (dev->>'peak_hour')::int <> 18
     or (dev->>'peak_dow')::int <> extract(isodow from (now() at time zone 'Europe/Zurich') - interval '1 day')::int then
    raise exception 'Peak of Bankdrücken wrong: %', dev;
  end if;
  select x into dev from jsonb_array_elements(r->'devices') x where x->>'device_id' = 'a0000012-0000-4000-8000-000000000012';
  if (dev->>'peak_load')::numeric <> 0.167 then raise exception 'Peak of Kabelzug wrong: %', dev; end if;

  delete from public.gym_devices where id = 'a0000012-0000-4000-8000-000000000012';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Owner could not delete an own device'; end if;
  if exists (select 1 from public.gym_device_status_log where device_id = 'a0000012-0000-4000-8000-000000000012') then
    raise exception 'History of a deleted device must go with it';
  end if;
  delete from public.gym_cameras where id = 'a3333333-3333-4333-8333-333333333333';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Owner could not delete an own camera'; end if;
end $$;

-- Manager: staff, but not owner. May read, may not change zones.
set local request.jwt.claim.sub='c3333333-3333-4333-8333-333333333333';
do $$ declare n int; begin
  update public.gym_devices set max_minutes = 60 where id = 'a0000011-0000-4000-8000-000000000011';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Manager could change a zone'; end if;
  if (select count(*) from public.gym_devices where gym_id = 'b1111111-1111-4111-8111-111111111111') <> 1 then
    raise exception 'Manager must still read the devices of the gym';
  end if;
end $$;

-- Member: sees nothing offline, changes nothing.
set local request.jwt.claim.sub='c2222222-2222-4222-8222-222222222222';
do $$ declare n int; begin
  update public.gym_devices set max_minutes = 60;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Member could change devices'; end if;
  delete from public.gym_cameras;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Member could delete cameras'; end if;
  begin
    insert into public.gym_devices(gym_id,name,category) values ('b1111111-1111-4111-8111-111111111111','Hack','Kraft');
    raise exception 'Member could add a device';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
