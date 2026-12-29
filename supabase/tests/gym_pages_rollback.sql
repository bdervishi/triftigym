-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0033: photos, amenities and machine counts on studio pages.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b5111111-1111-4111-8111-111111111111','gp-owner@example.test','{}'),
 ('b5222222-2222-4222-8222-222222222222','gp-member@example.test','{}');
insert into public.gyms(id,owner_id,name,slug,address,city,status) values
 ('b5333333-3333-4333-8333-333333333333','b5111111-1111-4111-8111-111111111111','GP One','gp-one','Weg 1','Zürich','approved'),
 ('b5444444-4444-4444-8444-444444444444',null,'GP Two','gp-two','Weg 2','Bern','approved');
insert into public.gym_devices(gym_id,name,category) values
 ('b5333333-3333-4333-8333-333333333333','Laufband 1','Cardio'),('b5333333-3333-4333-8333-333333333333','Laufband 2','Cardio'),('b5333333-3333-4333-8333-333333333333','Beinpresse','Kraft');
create temp table gp(n integer, id uuid) on commit drop;
grant all on gp to authenticated;
create function pg_temp.photo(p_gym text, p_n integer) returns text language sql as $$ select p_gym || '/c0000000-0000-4000-8000-' || lpad(p_n::text, 12, '0') || '.jpg' $$;

set local role authenticated;
set local request.jwt.claim.sub='b5111111-1111-4111-8111-111111111111';
do $$ declare g text := 'b5333333-3333-4333-8333-333333333333'; begin
  for i in 1..8 loop
    insert into storage.objects(bucket_id,name) values ('gym-photos', pg_temp.photo(g, i));
    insert into gp values (i, public.add_gym_photo(g::uuid, pg_temp.photo(g, i)));
  end loop;
  if public.add_gym_photo(g::uuid, pg_temp.photo(g, 1)) <> (select id from gp where n=1) then raise exception 'Repeated registration made a new photo'; end if;
  begin perform public.add_gym_photo(g::uuid, pg_temp.photo(g, 9)); raise exception 'Ninth photo'; exception when raise_exception then if sqlerrm <> 'photo_limit' then raise; end if; end;
  begin perform public.add_gym_photo('b5444444-4444-4444-8444-444444444444', pg_temp.photo('b5444444-4444-4444-8444-444444444444', 1)); raise exception 'Photo for a foreign studio'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects(bucket_id,name) values ('gym-photos', pg_temp.photo('b5444444-4444-4444-8444-444444444444', 1)); raise exception 'Upload for a foreign studio'; exception when insufficient_privilege then null; end;
  begin perform public.add_gym_photo(g::uuid, pg_temp.photo('b5444444-4444-4444-8444-444444444444', 1)); raise exception 'Foreign path accepted'; exception when invalid_parameter_value then null; end;
  if (select n from gp join public.gym_photos p using (id) where p.is_cover) <> 1 then raise exception 'First photo is not the cover'; end if;
  perform public.set_gym_cover_photo((select id from gp where n=3));
  if (select array_agg(n) from gp join public.gym_photos p using (id) where p.is_cover) <> array[3] then raise exception 'Cover not moved'; end if;
  if public.remove_gym_photo((select id from gp where n=3)) <> pg_temp.photo(g, 3) then raise exception 'Path not returned'; end if;
  if (select n from gp join public.gym_photos p using (id) where p.is_cover) <> 1 then raise exception 'No new cover'; end if;
  perform public.set_gym_amenities(g::uuid, array['showers','cardio','showers']);
  begin perform public.set_gym_amenities(g::uuid, array['<b>']); raise exception 'Bad amenity'; exception when invalid_parameter_value then null; end;
end $$;

set local request.jwt.claim.sub='b5222222-2222-4222-8222-222222222222';
do $$ declare g uuid := 'b5333333-3333-4333-8333-333333333333'; begin
  if (select amenities from public.gyms where id=g) <> array['cardio','showers'] then raise exception 'Amenities wrong'; end if;
  if (select count(*) from public.gym_photos where gym_id=g) <> 7 then raise exception 'Member does not see the photos'; end if;
  -- The file of the removed photo is no longer readable for members.
  if (select count(*) from storage.objects where bucket_id='gym-photos') <> 7 then raise exception 'Member sees the wrong files'; end if;
  if public.gym_device_counts(g) <> '[{"category":"Cardio","count":2},{"category":"Kraft","count":1}]' then raise exception 'Counts wrong: %', public.gym_device_counts(g); end if;
  begin perform public.set_gym_amenities(g, '{}'); raise exception 'Member changed amenities'; exception when insufficient_privilege then null; end;
  begin perform public.remove_gym_photo((select id from gp where n=1)); raise exception 'Member removed a photo'; exception when insufficient_privilege then null; end;
  begin insert into public.gym_photos(gym_id,path) values (g, pg_temp.photo(g::text, 20)); raise exception 'Direct insert'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.gyms set status='suspended' where id='b5333333-3333-4333-8333-333333333333';
set local role authenticated;
do $$ begin
  if exists (select 1 from public.gym_photos where gym_id='b5333333-3333-4333-8333-333333333333') or exists (select 1 from storage.objects where bucket_id='gym-photos')
     or public.gym_device_counts('b5333333-3333-4333-8333-333333333333') <> '[]' then raise exception 'Suspended studio still visible'; end if;
  raise notice 'gym_pages_rollback: ok';
end $$;
rollback;
