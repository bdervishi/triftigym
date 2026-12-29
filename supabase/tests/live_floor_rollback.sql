-- Run only against a disposable test database. All fixtures roll back.
-- Members see enabled cameras of approved gyms (heartbeat for device freshness), nothing else, and cannot change them.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='gym_cameras' and policyname='gym_cameras_member_read') then
    raise exception 'Migration 0013_live_floor_member_camera_read.sql is not applied: policy gym_cameras_member_read missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1111111-1111-4111-8111-111111111111','lf-member@example.test','{}'),
 ('a2222222-2222-4222-8222-222222222222','lf-owner@example.test','{}');
insert into public.gyms(id,name,slug,status) values
 ('b1111111-1111-4111-8111-111111111111','LF Approved','lf-approved','approved'),
 ('b2222222-2222-4222-8222-222222222222','LF Review','lf-review','under_review');
insert into public.gym_staff(gym_id,user_id,role) values('b1111111-1111-4111-8111-111111111111','a2222222-2222-4222-8222-222222222222','gym_owner');
insert into public.gym_cameras(id,gym_id,name,enabled,last_seen_at) values
 ('c1111111-1111-4111-8111-111111111111','b1111111-1111-4111-8111-111111111111','Approved enabled',true,now()),
 ('c2222222-2222-4222-8222-222222222222','b1111111-1111-4111-8111-111111111111','Approved disabled',false,now()),
 ('c3333333-3333-4333-8333-333333333333','b2222222-2222-4222-8222-222222222222','Review enabled',true,now());
insert into public.gym_devices(gym_id,camera_id,name,occupancy) values
 ('b1111111-1111-4111-8111-111111111111','c1111111-1111-4111-8111-111111111111','Laufband 01','available');

set local role authenticated;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
do $$ begin
  if (select array_agg(id::text order by id) from public.gym_cameras where gym_id in ('b1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222'))
     is distinct from array['c1111111-1111-4111-8111-111111111111'] then
    raise exception 'Member must see exactly the enabled camera of the approved gym';
  end if;
  if (select count(*) from public.gym_devices d join public.gym_cameras c on c.id = d.camera_id where c.last_seen_at is not null and d.gym_id='b1111111-1111-4111-8111-111111111111') <> 1 then
    raise exception 'Member must see the device together with its camera heartbeat';
  end if;
  update public.gym_cameras set enabled=false, name='hijacked' where id='c1111111-1111-4111-8111-111111111111';
  if not exists(select 1 from public.gym_cameras where id='c1111111-1111-4111-8111-111111111111' and enabled and name='Approved enabled') then raise exception 'Member changed a camera'; end if;
  begin
    insert into public.gym_cameras(gym_id,name,enabled) values('b1111111-1111-4111-8111-111111111111','Member camera',true);
    raise exception 'Member created a camera';
  exception when insufficient_privilege then null; end;
end $$;

set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ begin
  if (select count(*) from public.gym_cameras where gym_id='b1111111-1111-4111-8111-111111111111') <> 2 then raise exception 'Owner must still see all own cameras'; end if;
  if exists(select 1 from public.gym_cameras where id='c3333333-3333-4333-8333-333333333333') then raise exception 'Owner must not see cameras of an unapproved foreign gym'; end if;
end $$;
rollback;
