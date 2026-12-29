-- Run only against a disposable test database. All fixtures roll back.
-- Repetition counting: only with consent, one set per member and device, private to the member,
-- ends by itself, revoking deletes the history.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.pose_sessions') is null then
    raise exception 'Migration 0019_pose_sessions.sql is not applied: table pose_sessions missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('91111111-1111-4111-8111-111111111111','ps-lena@example.test','{}'),
 ('92222222-2222-4222-8222-222222222222','ps-noah@example.test','{}'),
 ('93333333-3333-4333-8333-333333333333','ps-owner@example.test','{}');
insert into public.gyms(id,name,slug,status) values
 ('94111111-1111-4111-8111-111111111111','PS Approved','ps-approved','approved'),
 ('94222222-2222-4222-8222-222222222222','PS Review','ps-review','under_review');
insert into public.gym_staff(gym_id,user_id,role) values ('94111111-1111-4111-8111-111111111111','93333333-3333-4333-8333-333333333333','gym_owner');
insert into public.gym_cameras(id,gym_id,name,enabled,last_seen_at) values
 ('95111111-1111-4111-8111-111111111111','94111111-1111-4111-8111-111111111111','PS Cam live',true,now()),
 ('95222222-2222-4222-8222-222222222222','94111111-1111-4111-8111-111111111111','PS Cam stale',true,now() - interval '10 minutes'),
 ('95333333-3333-4333-8333-333333333333','94222222-2222-4222-8222-222222222222','PS Cam review',true,now());
insert into public.gym_devices(id,gym_id,camera_id,name,category,occupancy) values
 ('96000001-0000-4000-8000-000000000001','94111111-1111-4111-8111-111111111111','95111111-1111-4111-8111-111111111111','Kniebeugen-Rack','Kraft','available'),
 ('96000002-0000-4000-8000-000000000002','94111111-1111-4111-8111-111111111111','95111111-1111-4111-8111-111111111111','Bankdrücken','Kraft','available'),
 ('96000003-0000-4000-8000-000000000003','94222222-2222-4222-8222-222222222222','95333333-3333-4333-8333-333333333333','Fremd','Kraft','available'),
 ('96000004-0000-4000-8000-000000000004','94111111-1111-4111-8111-111111111111','95222222-2222-4222-8222-222222222222','Latzug','Kraft','available');

set local role anon;
do $$ begin
  begin
    perform public.start_pose_session('96000001-0000-4000-8000-000000000001', 'squat');
    raise exception 'anon could start a set';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub='91111111-1111-4111-8111-111111111111';
do $$ declare first_id uuid; second_id uuid; begin
  begin
    perform public.start_pose_session('96000001-0000-4000-8000-000000000001', 'squat');
    raise exception 'set started without consent';
  exception when insufficient_privilege then
    if sqlerrm <> 'consent_required' then raise; end if;
  end;
  perform public.grant_pose_consent('2026-12');
  if (select version from public.pose_consents where user_id = auth.uid()) <> '2026-12' then raise exception 'consent not stored'; end if;
  begin
    perform public.start_pose_session('96000001-0000-4000-8000-000000000001', 'deadlift');
    raise exception 'unknown exercise accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.start_pose_session('96000003-0000-4000-8000-000000000003', 'squat');
    raise exception 'device of a gym under review accepted';
  exception when no_data_found then null; end;
  begin
    perform public.start_pose_session('96000004-0000-4000-8000-000000000004', 'lat_pulldown');
    raise exception 'device with a stale camera accepted';
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'camera_offline' then raise; end if;
  end;
  first_id := public.start_pose_session('96000001-0000-4000-8000-000000000001', 'squat');
  second_id := public.start_pose_session('96000002-0000-4000-8000-000000000002', 'bench_press');
  if (select status from public.pose_sessions where id = first_id) <> 'ended' then raise exception 'switching device must end the previous set'; end if;
  if (select count(*) from public.pose_sessions where status = 'active') <> 1 then raise exception 'exactly one active set expected'; end if;
  if (select device_name from public.pose_sessions where id = second_id) <> 'Bankdrücken' then raise exception 'device name not kept'; end if;
  begin
    update public.pose_sessions set reps = 99 where id = second_id;
    raise exception 'member could write counts directly';
  exception when insufficient_privilege then null; end;
end $$;

-- Second member: may not take a device in use, may not see or end another member's set.
set local request.jwt.claim.sub='92222222-2222-4222-8222-222222222222';
do $$ begin
  perform public.grant_pose_consent('2026-12');
  begin
    perform public.start_pose_session('96000002-0000-4000-8000-000000000002', 'bench_press');
    raise exception 'device in use could be taken';
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'device_busy' then raise; end if;
  end;
  if (select count(*) from public.pose_sessions) <> 0 then raise exception 'another member''s sets are visible'; end if;
  if public.end_pose_session((select id from public.pose_sessions limit 1)) then raise exception 'ended a foreign set'; end if;
end $$;

-- Gym owner: no access to individual sets.
set local request.jwt.claim.sub='93333333-3333-4333-8333-333333333333';
do $$ begin
  if (select count(*) from public.pose_sessions) <> 0 then raise exception 'gym staff can read pose sessions'; end if;
  if (select count(*) from public.pose_consents) <> 0 then raise exception 'gym staff can read consents'; end if;
end $$;
reset role;

-- Counts arrive (server with camera token = table owner here); a set without movement expires.
update public.pose_sessions set reps = 8, hints = '{"partial_range": 1}', last_update_at = now() - interval '11 minutes'
 where user_id = '91111111-1111-4111-8111-111111111111' and status = 'active';
do $$ begin
  if public.expire_pose_sessions() <> 1 then raise exception 'idle set did not expire'; end if;
  if exists (select 1 from public.pose_sessions where status = 'active') then raise exception 'set still active'; end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='91111111-1111-4111-8111-111111111111';
do $$ begin
  if (select reps from public.pose_sessions where status = 'expired') <> 8 then raise exception 'member cannot read own counts'; end if;
  perform public.revoke_pose_consent();
  if exists (select 1 from public.pose_consents) or exists (select 1 from public.pose_sessions) then
    raise exception 'revoking must delete consent and history';
  end if;
  begin
    perform public.start_pose_session('96000001-0000-4000-8000-000000000001', 'squat');
    raise exception 'set started after revoking';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
