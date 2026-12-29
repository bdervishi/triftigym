-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0044: who may edit a 360° tour, what is accepted, and who sees it when.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b6111111-1111-4111-8111-111111111111','gt-owner@example.test','{}'),
 ('b6222222-2222-4222-8222-222222222222','gt-member@example.test','{}');
insert into public.gyms(id,owner_id,name,slug,address,city,status) values
 ('b6333333-3333-4333-8333-333333333333','b6111111-1111-4111-8111-111111111111','GT One','gt-one','Weg 1','Zürich','pending'),
 ('b6444444-4444-4444-8444-444444444444',null,'GT Two','gt-two','Weg 2','Bern','approved');
create function pg_temp.scene(n integer, title text, links jsonb default '[]') returns jsonb language sql as $$ select jsonb_build_object('id', 'c0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), 'title', title, 'description', 'x', 'startYaw', 12.34, 'links', links) $$;
create function pg_temp.link(n integer, yaw numeric default 10) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('to', 'c0000000-0000-4000-8000-' || lpad(n::text, 12, '0'), 'yaw', yaw, 'pitch', -5)) $$;
create function pg_temp.try(p_gym uuid, p_published boolean, p_scenes jsonb) returns text language plpgsql as $$ begin perform public.save_gym_tour(p_gym, p_published, p_scenes); return 'saved'; exception when others then return sqlerrm; end $$;

set local role authenticated;
set local request.jwt.claim.sub='b6111111-1111-4111-8111-111111111111';
do $$ declare g uuid := 'b6333333-3333-4333-8333-333333333333'; o uuid := 'b6444444-4444-4444-8444-444444444444'; f text := '/c0000000-0000-4000-8000-000000000001'; t jsonb; begin
  if pg_temp.try(o, false, '[]') <> 'not_allowed' then raise exception 'Foreign studio'; end if;
  if pg_temp.try(g, true, '[]') <> 'tour_empty' then raise exception 'Published empty'; end if;
  if pg_temp.try(g, false, jsonb_build_array(pg_temp.scene(1, 'A'))) <> 'invalid_tour' then raise exception 'Short title'; end if;
  if pg_temp.try(g, false, jsonb_build_array(pg_temp.scene(1, 'Eins'), pg_temp.scene(1, 'Eins'))) <> 'invalid_tour' then raise exception 'Same scene twice'; end if;
  if pg_temp.try(g, false, jsonb_build_array(pg_temp.scene(1, 'Eins', pg_temp.link(2)))) <> 'invalid_tour' then raise exception 'Way to nowhere'; end if;
  if pg_temp.try(g, false, jsonb_build_array(pg_temp.scene(1, 'Eins', pg_temp.link(1)))) <> 'invalid_tour' then raise exception 'Way to itself'; end if;
  if pg_temp.try(g, false, jsonb_build_array(pg_temp.scene(1, 'Eins', pg_temp.link(2, 200)), pg_temp.scene(2, 'Zwei'))) <> 'invalid_tour' then raise exception 'Bad angle'; end if;
  if pg_temp.try(g, false, '{"id":1}') <> 'invalid_tour' or pg_temp.try(g, false, '[{"id":"x","title":"Eins"}]') <> 'invalid_tour' then raise exception 'Bad shape'; end if;
  if pg_temp.try(g, false, (select jsonb_agg(pg_temp.scene(n, 'Raum')) from generate_series(1, 16) n)) <> 'invalid_tour' then raise exception 'Too many scenes'; end if;
  if pg_temp.try(g, true, jsonb_build_array(pg_temp.scene(2, ' Zwei ', pg_temp.link(1)), pg_temp.scene(1, 'Eins', pg_temp.link(2)))) <> 'saved' then raise exception 'Not saved'; end if;
  t := public.gym_tour_for_editor(g);
  if t #>> '{scenes,0,title}' <> 'Zwei' or (t #>> '{scenes,0,startYaw}')::numeric <> 12.3 or (t #>> '{scenes,1,links,0,yaw}')::numeric <> 10 or (t ->> 'public')::boolean or not (t ->> 'published')::boolean then raise exception 'Tour wrong: %', t; end if;
  if public.gym_tour_for_editor(null, 'gt-one') <> t then raise exception 'By slug'; end if;
  insert into storage.objects(bucket_id,name) values ('gym-tours', g || f || '.jpg'), ('gym-tours', g || f || '-s.jpg');
  begin insert into storage.objects(bucket_id,name) values ('gym-tours', o || f || '.jpg'); raise exception 'Foreign upload'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects(bucket_id,name) values ('gym-tours', g || '/x.html'); raise exception 'Odd file name'; exception when insufficient_privilege then null; end;
  begin perform public.public_gym_tour('gt-one'); raise exception 'Public function open'; exception when insufficient_privilege then null; end;
  begin perform public.gym_tour_json(o); raise exception 'Helper open'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='b6222222-2222-4222-8222-222222222222';
do $$ begin
  if pg_temp.try('b6333333-3333-4333-8333-333333333333', false, '[]') <> 'not_allowed' then raise exception 'Member saved'; end if;
  begin perform public.gym_tour_for_editor('b6333333-3333-4333-8333-333333333333'); raise exception 'Member read the draft'; exception when insufficient_privilege then null; end;
  if exists (select 1 from public.gym_tours) or exists (select 1 from storage.objects where bucket_id = 'gym-tours') then raise exception 'Tour of a studio in review visible'; end if;
  begin perform 1 from public.gym_tour_scenes; raise exception 'Scenes open'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin if public.public_gym_tour('gt-one') is not null then raise exception 'Public before approval'; end if; end $$;
update public.gyms set status = 'approved' where slug = 'gt-one';
set local role authenticated;
do $$ begin if (select count(*) from public.gym_tours) <> 1 then raise exception 'Member does not see the tour'; end if; end $$;
reset role;
do $$ begin if jsonb_array_length(public.public_gym_tour('gt-one') -> 'scenes') <> 2 then raise exception 'Public tour missing'; end if; end $$;
-- A scene of another studio cannot be taken over, and a withdrawn tour is gone at once.
update public.gyms set owner_id = 'b6111111-1111-4111-8111-111111111111' where slug = 'gt-two';
set local role authenticated;
set local request.jwt.claim.sub='b6111111-1111-4111-8111-111111111111';
do $$ begin
  if pg_temp.try('b6444444-4444-4444-8444-444444444444', false, jsonb_build_array(pg_temp.scene(1, 'Eins'))) <> 'not_allowed' then raise exception 'Scene taken over'; end if;
  if pg_temp.try('b6333333-3333-4333-8333-333333333333', false, jsonb_build_array(pg_temp.scene(1, 'Eins'))) <> 'saved' then raise exception 'Not withdrawn'; end if;
end $$;
reset role;
do $$ begin
  if public.public_gym_tour('gt-one') is not null or public.public_gym_tour('nope') is not null then raise exception 'Withdrawn tour public'; end if;
  if (select count(*) from public.gym_tour_scenes where gym_id = 'b6333333-3333-4333-8333-333333333333') <> 1 then raise exception 'Old scenes left'; end if;
  raise notice 'gym_tours_rollback: ok';
end $$;
rollback;
