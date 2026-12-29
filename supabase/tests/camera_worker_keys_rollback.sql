-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0031: one camera worker key per studio.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b3111111-1111-4111-8111-111111111111','ck-owner@example.test','{}'),
 ('b3222222-2222-4222-8222-222222222222','ck-manager@example.test','{}');
insert into public.gyms(id,owner_id,name,slug,address,city,status) values
 ('b3333333-3333-4333-8333-333333333333','b3111111-1111-4111-8111-111111111111','CK One','ck-one','Weg 1','Zürich','approved'),
 ('b3444444-4444-4444-8444-444444444444',null,'CK Two','ck-two','Weg 2','Bern','approved');
insert into public.gym_staff(gym_id,user_id,role) values ('b3333333-3333-4333-8333-333333333333','b3222222-2222-4222-8222-222222222222','gym_manager');
insert into public.gym_cameras(id,gym_id,name) values
 ('b3555555-5555-4555-8555-555555555555','b3333333-3333-4333-8333-333333333333','Eins'),
 ('b3666666-6666-4666-8666-666666666666','b3444444-4444-4444-8444-444444444444','Zwei');
create temp table ck(id uuid, key text) on commit drop;
grant all on ck to authenticated;

set local role authenticated;
set local request.jwt.claim.sub='b3111111-1111-4111-8111-111111111111';
do $$ declare v jsonb := public.create_camera_worker_key('b3333333-3333-4333-8333-333333333333'); begin
  if v->>'key' !~ '^gymcam_[0-9a-f]{48}$' or right(v->>'key',4) <> v->>'hint' then raise exception 'Key wrong: %', v; end if;
  insert into ck values ((v->>'id')::uuid, v->>'key');
  if (public.list_camera_worker_keys('b3333333-3333-4333-8333-333333333333'))::text ~ 'gymcam_|hash' then raise exception 'List shows the key'; end if;
  begin perform public.create_camera_worker_key('b3444444-4444-4444-8444-444444444444'); raise exception 'Key for a foreign studio'; exception when insufficient_privilege then null; end;
  begin perform public.check_camera_worker('b3555555-5555-4555-8555-555555555555', null); raise exception 'Check open to users'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.camera_worker_keys; raise exception 'Table readable'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='b3222222-2222-4222-8222-222222222222';
do $$ begin
  begin perform public.list_camera_worker_keys('b3333333-3333-4333-8333-333333333333'); raise exception 'Manager lists keys'; exception when insufficient_privilege then null; end;
  begin perform public.revoke_camera_worker_key((select id from ck)); raise exception 'Manager revokes a key'; exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ declare v_key text := (select key from ck); begin
  -- The shared token works until the own key is used for the first time, then no longer; other studios keep it.
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', null) <> 'ok' then raise exception 'Shared token refused too early'; end if;
  if public.check_camera_worker('b3666666-6666-4666-8666-666666666666', v_key) <> 'wrong_gym' then raise exception 'Key works for a foreign camera'; end if;
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', null) <> 'ok' then raise exception 'Foreign attempt counted as use'; end if;
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', v_key) <> 'ok' then raise exception 'Own key refused'; end if;
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', null) <> 'invalid' then raise exception 'Shared token still accepted'; end if;
  if public.check_camera_worker('b3666666-6666-4666-8666-666666666666', null) <> 'ok' then raise exception 'Shared token refused elsewhere'; end if;
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', 'gymcam_x') <> 'invalid' then raise exception 'Unknown key accepted'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='b3111111-1111-4111-8111-111111111111';
do $$ begin
  perform public.revoke_camera_worker_key((select id from ck));
  if public.list_camera_worker_keys('b3333333-3333-4333-8333-333333333333') <> '[]' then raise exception 'Revoked key listed'; end if;
  for i in 1..5 loop perform public.create_camera_worker_key('b3333333-3333-4333-8333-333333333333'); end loop;
  begin perform public.create_camera_worker_key('b3333333-3333-4333-8333-333333333333'); raise exception 'Sixth key'; exception when raise_exception then if sqlerrm <> 'too_many_keys' then raise; end if; end;
end $$;
reset role;
do $$ begin
  if public.check_camera_worker('b3555555-5555-4555-8555-555555555555', (select key from ck)) <> 'invalid' or public.check_camera_worker('b3555555-5555-4555-8555-555555555555', null) <> 'invalid' then raise exception 'Revoked key or shared token accepted'; end if;
  raise notice 'camera_worker_keys_rollback: ok';
end $$;
rollback;
