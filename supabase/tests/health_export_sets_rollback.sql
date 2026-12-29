-- Run only against a disposable test database. All fixtures roll back.
-- Training export, phase 4: camera coach sets as segments. Only with export consent, only the caller's own
-- completed trainings, only sets in the same gym with counted repetitions, cut to the training's time span.
-- A check-out ends a running set.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regprocedure('public.health_export_training_sets(uuid[])') is null then
    raise exception 'Migration 0023_health_export_sets.sql is not applied: function health_export_training_sets missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b1111111-1111-4111-8111-111111111111','hs-lena@example.test','{}'),
 ('b2222222-2222-4222-8222-222222222222','hs-noah@example.test','{}');
insert into public.gyms(id,name,slug,status,city) values
 ('b3111111-1111-4111-8111-111111111111','HS Studio','hs-studio','approved','Aarau'),
 ('b3222222-2222-4222-8222-222222222222','HS Andere','hs-andere','approved','Baden');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('b4111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','HS Standort','Bahnhofstrasse 1','Aarau');
insert into public.checkins(id,idempotency_key,user_id,gym_id,location_id,checked_in_at,checked_out_at,status) values
 ('b5000001-0000-4000-8000-000000000001',gen_random_uuid(),'b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','b4111111-1111-4111-8111-111111111111','2026-12-10 17:00+00','2026-12-10 18:00+00','checked_out'),
 ('b5000002-0000-4000-8000-000000000002',gen_random_uuid(),'b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','b4111111-1111-4111-8111-111111111111','2026-12-11 17:00+00','2026-12-11 18:00+00','checked_out'),
 ('b5000003-0000-4000-8000-000000000003',gen_random_uuid(),'b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','b4111111-1111-4111-8111-111111111111','2026-12-12 17:00+00',null,'checked_in'),
 ('b5000004-0000-4000-8000-000000000004',gen_random_uuid(),'b2222222-2222-4222-8222-222222222222','b3111111-1111-4111-8111-111111111111','b4111111-1111-4111-8111-111111111111','2026-12-10 17:00+00','2026-12-10 18:00+00','checked_out');
insert into public.pose_sessions(id,user_id,gym_id,device_name,exercise,status,reps,started_at,last_update_at,ended_at) values
 -- Lena, training 1 (17:00 to 18:00)
 ('b6000001-0000-4000-8000-000000000001','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Rack 1','squat','ended',10,'2026-12-10 17:05+00','2026-12-10 17:09+00','2026-12-10 17:10+00'),
 ('b6000002-0000-4000-8000-000000000002','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Bank 1','bench_press','expired',8,'2026-12-10 17:50+00','2026-12-10 18:20+00','2026-12-10 18:30+00'),
 ('b6000003-0000-4000-8000-000000000003','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Bank 1','bench_press','ended',0,'2026-12-10 17:12+00',null,'2026-12-10 17:13+00'),
 ('b6000004-0000-4000-8000-000000000004','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Rack 1','squat','ended',5,'2026-12-10 16:30+00','2026-12-10 17:01+00','2026-12-10 17:02+00'),
 ('b6000005-0000-4000-8000-000000000005','b1111111-1111-4111-8111-111111111111','b3222222-2222-4222-8222-222222222222','Fremd','row','ended',12,'2026-12-10 17:15+00','2026-12-10 17:18+00','2026-12-10 17:19+00'),
 ('b6000006-0000-4000-8000-000000000006','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Rack 1','squat','ended',6,'2026-12-10 18:30+00','2026-12-10 18:35+00','2026-12-10 18:40+00'),
 ('b6000007-0000-4000-8000-000000000007','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Zug 1','row','expired',9,'2026-12-10 17:20+00','2026-12-10 17:30+00','2026-12-10 17:40+00'),
 -- Lena, open training 3: a set still running
 ('b6000008-0000-4000-8000-000000000008','b1111111-1111-4111-8111-111111111111','b3111111-1111-4111-8111-111111111111','Rack 1','squat','active',4,'2026-12-12 17:10+00','2026-12-12 17:12+00',null),
 -- Noah, his own training
 ('b6000009-0000-4000-8000-000000000009','b2222222-2222-4222-8222-222222222222','b3111111-1111-4111-8111-111111111111','Rack 2','squat','ended',7,'2026-12-10 17:05+00','2026-12-10 17:08+00','2026-12-10 17:09+00');

set local role anon;
do $$ begin
  begin
    perform * from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]);
    raise exception 'anon could list sets';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub='b1111111-1111-4111-8111-111111111111';
do $$ declare n integer; r record; begin
  begin
    perform * from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]);
    raise exception 'sets listed without consent';
  exception when insufficient_privilege then
    if sqlerrm <> 'consent_required' then raise; end if;
  end;
  perform public.grant_health_export_consent('2026-12');

  -- Training 1: four sets, oldest first, cut to 17:00 to 18:00. Left out: no repetitions, other gym, after the training.
  select count(*) into n from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]);
  if n <> 4 then raise exception 'expected 4 sets, got %', n; end if;
  select * into r from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]) limit 1;
  if r.exercise <> 'squat' or r.reps <> 5 or r.started_at <> '2026-12-10 17:00+00' or r.ended_at <> '2026-12-10 17:02+00' then
    raise exception 'set before check-in not cut to the training: %', r;
  end if;
  select * into r from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]) offset 2 limit 1;
  if r.exercise <> 'row' or r.started_at <> '2026-12-10 17:20+00' or r.ended_at <> '2026-12-10 17:30+00' then
    raise exception 'expired set should end at its last counted movement: %', r;
  end if;
  select * into r from public.health_export_training_sets(array['b5000001-0000-4000-8000-000000000001'::uuid]) offset 3 limit 1;
  if r.exercise <> 'bench_press' or r.reps <> 8 or r.ended_at <> '2026-12-10 18:00+00' then
    raise exception 'set after check-out not cut to the training: %', r;
  end if;

  -- A training without sets, an open training and another member's training give nothing.
  select count(*) into n from public.health_export_training_sets(array[
    'b5000002-0000-4000-8000-000000000002','b5000003-0000-4000-8000-000000000003','b5000004-0000-4000-8000-000000000004']::uuid[]);
  if n <> 0 then raise exception 'expected no sets, got %', n; end if;
  select count(*) into n from public.health_export_training_sets(null);
  if n <> 0 then raise exception 'null ids should give nothing, got %', n; end if;

  begin
    perform * from public.health_export_training_sets(array(select gen_random_uuid() from generate_series(1, 201)));
    raise exception '201 trainings accepted';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;

-- Checking out ends the running set at the check-out time; then it belongs to the training.
update public.checkins set status = 'checked_out', checked_out_at = '2026-12-12 17:30+00' where id = 'b5000003-0000-4000-8000-000000000003';
do $$ begin
  if (select status from public.pose_sessions where id = 'b6000008-0000-4000-8000-000000000008') <> 'ended'
     or (select ended_at from public.pose_sessions where id = 'b6000008-0000-4000-8000-000000000008') <> '2026-12-12 17:30+00' then
    raise exception 'check-out did not end the running set';
  end if;
  if (select status from public.pose_sessions where id = 'b6000009-0000-4000-8000-000000000009') <> 'ended' then
    raise exception 'other member''s set touched';
  end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='b1111111-1111-4111-8111-111111111111';
do $$ declare n integer; begin
  select count(*) into n from public.health_export_training_sets(array['b5000003-0000-4000-8000-000000000003'::uuid]);
  if n <> 1 then raise exception 'set ended by check-out not exported, got %', n; end if;
end $$;
reset role;

rollback;
select 'health_export_sets_rollback: ok' as result;
