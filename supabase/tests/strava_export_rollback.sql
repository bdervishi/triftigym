-- Run only against a disposable test database. All fixtures roll back.
-- Strava export: members never see tokens or other members' connections, only the server role lists and claims
-- trainings, only trainings after the connection count, a claim is taken once, forgetting removes everything.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.strava_connections') is null then
    raise exception 'Migration 0024_strava_export.sql is not applied: table strava_connections missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c1111111-1111-4111-8111-111111111111','sv-lena@example.test','{}'),
 ('c2222222-2222-4222-8222-222222222222','sv-noah@example.test','{}');
insert into public.gyms(id,name,slug,status,city) values ('c3111111-1111-4111-8111-111111111111','SV Studio','sv-studio','approved','Aarau');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('c4111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','SV Standort','Bahnhofstrasse 1','Zürich');
insert into public.checkins(id,idempotency_key,user_id,gym_id,location_id,checked_in_at,checked_out_at,status) values
 -- Lena: one training before she connected, two after, one still open
 ('c5000001-0000-4000-8000-000000000001',gen_random_uuid(),'c1111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','c4111111-1111-4111-8111-111111111111','2026-12-01 17:00+00','2026-12-01 18:00+00','checked_out'),
 ('c5000002-0000-4000-8000-000000000002',gen_random_uuid(),'c1111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','c4111111-1111-4111-8111-111111111111','2026-12-10 17:00+00','2026-12-10 18:00+00','checked_out'),
 ('c5000003-0000-4000-8000-000000000003',gen_random_uuid(),'c1111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','c4111111-1111-4111-8111-111111111111','2026-12-11 06:00+00','2026-12-11 07:00+00','checked_out'),
 ('c5000004-0000-4000-8000-000000000004',gen_random_uuid(),'c1111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','c4111111-1111-4111-8111-111111111111','2026-12-12 06:00+00',null,'checked_in'),
 -- Noah: not connected
 ('c5000005-0000-4000-8000-000000000005',gen_random_uuid(),'c2222222-2222-4222-8222-222222222222','c3111111-1111-4111-8111-111111111111','c4111111-1111-4111-8111-111111111111','2026-12-10 17:00+00','2026-12-10 18:00+00','checked_out');
insert into public.pose_sessions(user_id,gym_id,device_name,exercise,status,reps,started_at,last_update_at,ended_at) values
 ('c1111111-1111-4111-8111-111111111111','c3111111-1111-4111-8111-111111111111','Rack 1','squat','ended',10,'2026-12-10 17:05+00','2026-12-10 17:09+00','2026-12-10 17:10+00');
insert into public.strava_connections(user_id,athlete_id,scope,token_ciphertext,expires_at,consent_version,connected_at) values
 ('c1111111-1111-4111-8111-111111111111',4242,'activity:write','v1.secret','2026-12-20 00:00+00','2026-12-18','2026-12-05 00:00+00');

-- Members and anonymous callers reach neither the tables nor the server functions.
set local role anon;
do $$ begin
  begin perform 1 from public.strava_connections; raise exception 'anon read connections'; exception when insufficient_privilege then null; end;
  begin perform public.strava_connection_status(); raise exception 'anon read status'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub='c1111111-1111-4111-8111-111111111111';
do $$ declare r record; begin
  begin perform 1 from public.strava_connections; raise exception 'member read token table'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.strava_exports; raise exception 'member read export table'; exception when insufficient_privilege then null; end;
  begin
    insert into public.strava_connections(user_id,athlete_id,scope,token_ciphertext,expires_at,consent_version)
    values (auth.uid(),1,'x','x',now(),'x');
    raise exception 'member wrote a connection';
  exception when insufficient_privilege then null; end;
  begin perform * from public.strava_pending_trainings(auth.uid(), 10); raise exception 'member listed pending trainings'; exception when insufficient_privilege then null; end;
  begin perform public.strava_claim_export(auth.uid(), 'c5000002-0000-4000-8000-000000000002'); raise exception 'member claimed'; exception when insufficient_privilege then null; end;
  begin perform public.strava_forget('c2222222-2222-4222-8222-222222222222'); raise exception 'member forgot someone'; exception when insufficient_privilege then null; end;
  begin perform * from public.training_sets_of(auth.uid(), array['c5000002-0000-4000-8000-000000000002'::uuid]); raise exception 'member called internal sets'; exception when insufficient_privilege then null; end;

  select * into r from public.strava_connection_status();
  if not r.connected or r.athlete_id <> 4242 or r.exported <> 0 or r.consent_version <> '2026-12-18' then raise exception 'own status wrong: %', r; end if;
end $$;
set local request.jwt.claim.sub='c2222222-2222-4222-8222-222222222222';
do $$ begin
  if exists (select 1 from public.strava_connection_status()) then raise exception 'unconnected member sees a connection'; end if;
end $$;
reset role;

set local role service_role;
do $$ declare n integer; r record; begin
  -- Only Lena's two completed trainings after the connection, oldest first, with the camera coach set.
  select count(*) into n from public.strava_pending_trainings('c1111111-1111-4111-8111-111111111111', 10);
  if n <> 2 then raise exception 'expected 2 pending trainings, got %', n; end if;
  select * into r from public.strava_pending_trainings('c1111111-1111-4111-8111-111111111111', 10) limit 1;
  if r.id <> 'c5000002-0000-4000-8000-000000000002' or r.gym_city <> 'Zürich' then raise exception 'wrong first training: %', r; end if;
  if jsonb_array_length(r.sets) <> 1 or r.sets->0->>'exercise' <> 'squat' or (r.sets->0->>'reps')::int <> 10 then raise exception 'sets missing: %', r.sets; end if;
  select count(*) into n from public.strava_pending_trainings('c2222222-2222-4222-8222-222222222222', 10);
  if n <> 0 then raise exception 'unconnected member has pending trainings'; end if;

  -- A claim is taken once; a released claim can be taken again; a finished one leaves the list.
  if not public.strava_claim_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002') then raise exception 'first claim refused'; end if;
  if public.strava_claim_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002') then raise exception 'second claim allowed'; end if;
  perform public.strava_finish_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002', false);
  if not public.strava_claim_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002') then raise exception 'released claim not available'; end if;
  perform public.strava_finish_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002', true);
  perform public.strava_finish_export('c1111111-1111-4111-8111-111111111111', 'c5000002-0000-4000-8000-000000000002', false);
  if (select status from public.strava_exports where checkin_id = 'c5000002-0000-4000-8000-000000000002') <> 'done' then raise exception 'release removed a finished export'; end if;
  select count(*) into n from public.strava_pending_trainings('c1111111-1111-4111-8111-111111111111', 10);
  if n <> 1 then raise exception 'exported training still pending, got %', n; end if;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub='c1111111-1111-4111-8111-111111111111';
do $$ begin
  if (select exported from public.strava_connection_status()) <> 1 then raise exception 'exported count wrong'; end if;
end $$;
reset role;

-- Forgetting removes the connection and the export marks.
set local role service_role;
do $$ begin
  if not public.strava_forget('c1111111-1111-4111-8111-111111111111') then raise exception 'forget found nothing'; end if;
  if exists (select 1 from public.strava_connections where user_id = 'c1111111-1111-4111-8111-111111111111') then raise exception 'connection left'; end if;
  if exists (select 1 from public.strava_exports where user_id = 'c1111111-1111-4111-8111-111111111111') then raise exception 'export marks left'; end if;
  if public.strava_forget('c1111111-1111-4111-8111-111111111111') then raise exception 'second forget reported data'; end if;
end $$;
reset role;

rollback;
select 'strava_export_rollback: ok' as result;
