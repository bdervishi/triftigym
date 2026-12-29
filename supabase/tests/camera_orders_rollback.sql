-- Run only against a disposable test database. All fixtures roll back.
-- Camera package: catalogue visibility, studio requests, quotes only by admins, binding answers only by owners,
-- internal notes hidden from studios, one open order per studio, full status history.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.camera_orders') is null then
    raise exception 'Migration 0020_camera_packages.sql is not applied: table camera_orders missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1111111-1111-4111-8111-111111111111','co-admin@example.test','{}'),
 ('a2222222-2222-4222-8222-222222222222','co-owner@example.test','{}'),
 ('a3333333-3333-4333-8333-333333333333','co-manager@example.test','{}'),
 ('a4444444-4444-4444-8444-444444444444','co-other@example.test','{}'),
 ('a5555555-5555-4555-8555-555555555555','co-member@example.test','{}');
update public.profiles set role='platform_admin' where id='a1111111-1111-4111-8111-111111111111';
insert into public.gyms(id,name,slug,status) values
 ('b1111111-1111-4111-8111-111111111111','CO Studio','co-studio','approved'),
 ('b2222222-2222-4222-8222-222222222222','CO Other','co-other','approved');
insert into public.gym_staff(gym_id,user_id,role) values
 ('b1111111-1111-4111-8111-111111111111','a2222222-2222-4222-8222-222222222222','gym_owner'),
 ('b1111111-1111-4111-8111-111111111111','a3333333-3333-4333-8333-333333333333','gym_manager'),
 ('b2222222-2222-4222-8222-222222222222','a4444444-4444-4444-8444-444444444444','gym_owner');

set local role anon;
do $$ begin
  begin
    perform 1 from public.camera_packages;
    raise exception 'Anonymous catalogue access allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- Admin: models in testing stay internal until approved.
set local role authenticated;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
insert into public.camera_models(id,manufacturer,model,specs,status) values
 ('c1111111-1111-4111-8111-111111111111','Testcam','T-400','4 MP, 103°, PoE, RTSP','approved'),
 ('c2222222-2222-4222-8222-222222222222','Testcam','T-800','8 MP, 110°, PoE, RTSP','testing');

set local request.jwt.claim.sub='a5555555-5555-4555-8555-555555555555';
do $$ declare changes integer; begin
  if (select count(*) from public.camera_packages) <> 3 then raise exception 'Member must see the three active packages'; end if;
  if (select count(*) from public.camera_models) <> 1 then raise exception 'Member must see approved models only'; end if;
  update public.camera_packages set setup_price=1; get diagnostics changes=row_count;
  if changes <> 0 then raise exception 'Member changed a package price'; end if;
  begin
    insert into public.camera_models(manufacturer,model) values('Member','Cam');
    raise exception 'Member inserted a camera model';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_camera_package('b1111111-1111-4111-8111-111111111111','standard',10,400,3.2,true,true,false,'','Mia Member','+41 79 000 00 00','');
    raise exception 'Member requested for a foreign studio';
  exception when insufficient_privilege then null; end;
end $$;

-- Manager sends the request; a second open request is refused.
set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ declare v_id uuid; begin
  v_id := public.request_camera_package('b1111111-1111-4111-8111-111111111111','standard',18,650,3.4,true,true,false,'Januar','Max Manager','+41 79 111 11 11','Bitte vormittags');
  perform set_config('co.order', v_id::text, true);
  if (select status from public.camera_orders where id=v_id) <> 'requested' then raise exception 'Request not stored'; end if;
  if (select count(*) from public.camera_order_events where order_id=v_id and kind='status' and status='requested') <> 1 then raise exception 'Missing request event'; end if;
  begin
    perform public.request_camera_package('b1111111-1111-4111-8111-111111111111','pro',30,900,3.4,true,true,true,'','Max Manager','+41 79 111 11 11','');
    raise exception 'Second open request was allowed';
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'order_open' then raise; end if;
  end;
  begin
    perform public.request_camera_package('b1111111-1111-4111-8111-111111111111','gold',5,100,3,false,false,false,'','Max Manager','+41 79 111 11 11','');
    raise exception 'Unknown package was allowed';
  exception when no_data_found then null; end;
end $$;
do $$ declare changes integer; begin
  update public.camera_orders set quote_setup=1, quote_monthly=1, status='quoted'; get diagnostics changes=row_count;
  if changes <> 0 then raise exception 'Studio staff can quote its own order'; end if;
  begin
    perform public.respond_camera_order(current_setting('co.order')::uuid,'accept','');
    raise exception 'Manager accepted a quote';
  exception when insufficient_privilege then
    if sqlerrm <> 'owner_required' then raise; end if;
  end;
  begin
    insert into public.camera_order_events(order_id,kind,message,actor_id) values(current_setting('co.order')::uuid,'note','hi','a3333333-3333-4333-8333-333333333333');
    raise exception 'Studio wrote into the order history directly';
  exception when insufficient_privilege then null; end;
end $$;

-- Other studios never see the order.
set local request.jwt.claim.sub='a4444444-4444-4444-8444-444444444444';
do $$ begin
  if (select count(*) from public.camera_orders) <> 0 then raise exception 'Foreign owner sees the order'; end if;
  if (select count(*) from public.camera_order_events) <> 0 then raise exception 'Foreign owner sees the history'; end if;
  begin
    perform public.respond_camera_order(current_setting('co.order')::uuid,'withdraw','');
    raise exception 'Foreign owner withdrew the order';
  exception when no_data_found then null; end;
end $$;

-- Admin quotes: prices are required, then quoted_at is set; one internal and one shared note.
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
do $$ begin
  begin
    update public.camera_orders set status='quoted' where id=current_setting('co.order')::uuid;
    raise exception 'Quote without prices was allowed';
  exception when check_violation then null; end;
  begin
    update public.camera_orders set gym_id='b2222222-2222-4222-8222-222222222222' where id=current_setting('co.order')::uuid;
    raise exception 'Order moved to another studio';
  exception when insufficient_privilege then null; end;
end $$;
update public.camera_orders set quote_setup=3990, quote_monthly=149, quote_note='inkl. Display', installer_name='Partner AG', status='quoted' where id=current_setting('co.order')::uuid;
insert into public.camera_order_events(order_id,kind,message,internal,actor_id) values
 (current_setting('co.order')::uuid,'note','Marge geprüft',true,'a1111111-1111-4111-8111-111111111111'),
 (current_setting('co.order')::uuid,'note','Angebot per E-Mail gesendet',false,'a1111111-1111-4111-8111-111111111111');
do $$ begin
  if (select quoted_at from public.camera_orders where id=current_setting('co.order')::uuid) is null then raise exception 'quoted_at not set'; end if;
  if (select count(*) from public.audit_logs where entity_type='camera_order' and action='camera_order.quoted') <> 1 then raise exception 'Missing audit entry'; end if;
end $$;

set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ begin
  if (select count(*) from public.camera_order_events where kind='note') <> 1 then raise exception 'Studio must see the shared note only'; end if;
  if exists (select 1 from public.camera_order_events where internal) then raise exception 'Studio sees an internal note'; end if;
end $$;

-- Owner accepts; afterwards it can no longer be withdrawn.
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ begin
  if public.respond_camera_order(current_setting('co.order')::uuid,'accept','Passt, danke') <> 'accepted' then raise exception 'Accept failed'; end if;
  if (select accepted_at from public.camera_orders where id=current_setting('co.order')::uuid) is null then raise exception 'accepted_at not set'; end if;
  begin
    perform public.respond_camera_order(current_setting('co.order')::uuid,'withdraw','');
    raise exception 'Accepted order was withdrawn';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    perform public.respond_camera_order(current_setting('co.order')::uuid,'accept','');
    raise exception 'Accepted twice';
  exception when object_not_in_prerequisite_state then null; end;
end $$;

-- Admin moves it to live; the studio may then send a new request.
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
update public.camera_orders set status='site_visit', site_visit_at=now() + interval '3 days' where id=current_setting('co.order')::uuid;
update public.camera_orders set status='live' where id=current_setting('co.order')::uuid;
update public.camera_packages set active=false where id='pro';
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ declare v_id uuid; begin
  if (select live_at from public.camera_orders where id=current_setting('co.order')::uuid) is null then raise exception 'live_at not set'; end if;
  if (select string_agg(status, ',' order by created_at, status) from public.camera_order_events where order_id=current_setting('co.order')::uuid and kind='status') is null then raise exception 'History missing'; end if;
  if (select count(*) from public.camera_order_events where order_id=current_setting('co.order')::uuid and kind='status') <> 5 then raise exception 'Expected 5 status events'; end if;
  if (select count(*) from public.camera_packages) <> 2 then raise exception 'Inactive package still visible'; end if;
  begin
    perform public.request_camera_package('b1111111-1111-4111-8111-111111111111','pro',30,900,3.4,true,true,true,'','Olga Owner','+41 79 222 22 22','');
    raise exception 'Inactive package was requested';
  exception when no_data_found then null; end;
  v_id := public.request_camera_package('b1111111-1111-4111-8111-111111111111','starter',6,200,null,false,false,false,'','Olga Owner','+41 79 222 22 22','Zweiter Bereich');
  if public.respond_camera_order(v_id,'withdraw','Doch nicht') <> 'cancelled' then raise exception 'Withdraw failed'; end if;
end $$;
rollback;
