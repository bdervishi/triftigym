-- Run only against a disposable test database. All fixtures roll back.
-- Camera package phase 2: installers see only assigned orders and report through installer_report(), site photos
-- (limit, path, status lock, storage policies when Supabase Storage exists), acceptance protocol signed by the
-- owner only with all checks passed, Stripe billing events with deduplication and ordering, offline alerts.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.camera_acceptances') is null then
    raise exception 'Migration 0021_camera_phase2.sql is not applied: table camera_acceptances missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1111111-1111-4111-8111-111111111111','p2-admin@example.test','{}'),
 ('a2222222-2222-4222-8222-222222222222','p2-owner@example.test','{}'),
 ('a3333333-3333-4333-8333-333333333333','p2-manager@example.test','{}'),
 ('a4444444-4444-4444-8444-444444444444','p2-other@example.test','{}'),
 ('a6666666-6666-4666-8666-666666666666','p2-installer@example.test','{}'),
 ('a7777777-7777-4777-8777-777777777777','p2-installer2@example.test','{}');
update public.profiles set role='platform_admin' where id='a1111111-1111-4111-8111-111111111111';
insert into public.gyms(id,name,slug,status,address,postal_code,city) values
 ('b1111111-1111-4111-8111-111111111111','P2 Studio','p2-studio','approved','Bahnhofstrasse 1','8001','Zürich'),
 ('b2222222-2222-4222-8222-222222222222','P2 Other','p2-other','approved','Weg 2','3000','Bern');
insert into public.gym_staff(gym_id,user_id,role) values
 ('b1111111-1111-4111-8111-111111111111','a2222222-2222-4222-8222-222222222222','gym_owner'),
 ('b1111111-1111-4111-8111-111111111111','a3333333-3333-4333-8333-333333333333','gym_manager'),
 ('b2222222-2222-4222-8222-222222222222','a4444444-4444-4444-8444-444444444444','gym_owner');

set local role authenticated;

-- Admin creates two installer companies; members only see their own company.
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
insert into public.installers(id,name,contact_email,phone) values
 ('d1111111-1111-4111-8111-111111111111','Montage Partner AG','info@montage.test','+41 44 000 00 00'),
 ('d2222222-2222-4222-8222-222222222222','Andere Montage GmbH','',''),
 ('d3333333-3333-4333-8333-333333333333','Inaktiv AG','','');
insert into public.installer_members(installer_id,user_id) values
 ('d1111111-1111-4111-8111-111111111111','a6666666-6666-4666-8666-666666666666'),
 ('d2222222-2222-4222-8222-222222222222','a7777777-7777-4777-8777-777777777777');
update public.installers set active=false where id='d3333333-3333-4333-8333-333333333333';

set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
do $$ begin
  if not public.is_installer() then raise exception 'Installer member not recognised'; end if;
  if (select count(*) from public.installers) <> 1 then raise exception 'Installer sees other companies'; end if;
  begin
    insert into public.installer_members(installer_id,user_id) values ('d2222222-2222-4222-8222-222222222222','a6666666-6666-4666-8666-666666666666');
    raise exception 'Installer joined another company';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ begin
  if public.is_installer() then raise exception 'Studio manager counted as installer'; end if;
  if (select count(*) from public.installers) <> 0 then raise exception 'Studio sees installer companies'; end if;
end $$;

-- Manager requests and adds photos: own folder only, ten at most.
do $$ declare v_id uuid; i integer; begin
  v_id := public.request_camera_package('b1111111-1111-4111-8111-111111111111','standard',18,650,3.4,true,true,false,'Januar','Max Manager','+41 79 111 11 11','');
  perform set_config('p2.order', v_id::text, true);
  perform public.add_camera_order_photo(v_id, v_id::text || '/eingang.jpg');
  perform public.add_camera_order_photo(v_id, v_id::text || '/eingang.jpg');
  if (select count(*) from public.camera_order_photos where order_id=v_id) <> 1 then raise exception 'Same path stored twice'; end if;
  begin
    perform public.add_camera_order_photo(v_id, 'b1111111-1111-4111-8111-111111111111/x.jpg');
    raise exception 'Photo outside the order folder accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.add_camera_order_photo(v_id, v_id::text || '/../x.jpg');
    raise exception 'Nested photo path accepted';
  exception when invalid_parameter_value then null; end;
  for i in 2..10 loop perform public.add_camera_order_photo(v_id, v_id::text || '/raum' || i || '.jpg'); end loop;
  begin
    perform public.add_camera_order_photo(v_id, v_id::text || '/elf.jpg');
    raise exception 'Eleventh photo accepted';
  exception when program_limit_exceeded then null; end;
  perform public.remove_camera_order_photo((select id from public.camera_order_photos where path = v_id::text || '/raum10.jpg'));
  if (select count(*) from public.camera_order_photos where order_id=v_id) <> 9 then raise exception 'Photo not removed'; end if;
end $$;

-- Storage policies (only when Supabase Storage is installed).
do $$ begin
  if to_regclass('storage.objects') is not null then
    execute format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'camera-order-photos', current_setting('p2.order') || '/eingang.jpg');
    begin
      execute format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'camera-order-photos', 'not-an-order/x.jpg');
      raise exception 'Upload outside an order folder allowed';
    exception when insufficient_privilege then null; end;
  end if;
end $$;

-- Other studio and unassigned installers see nothing.
set local request.jwt.claim.sub='a4444444-4444-4444-8444-444444444444';
do $$ begin
  if (select count(*) from public.camera_order_photos) <> 0 then raise exception 'Foreign owner sees photos'; end if;
  if (select count(*) from public.camera_order_sites()) <> 0 then raise exception 'Foreign owner sees the site'; end if;
  begin
    perform public.add_camera_order_photo(current_setting('p2.order')::uuid, current_setting('p2.order') || '/fremd.jpg');
    raise exception 'Foreign owner added a photo';
  exception when no_data_found then null; end;
  if to_regclass('storage.objects') is not null then
    if (select count(*) from storage.objects) <> 0 then raise exception 'Foreign owner sees stored photos'; end if;
    begin
      execute format('insert into storage.objects(bucket_id,name) values (%L,%L)', 'camera-order-photos', current_setting('p2.order') || '/fremd.jpg');
      raise exception 'Foreign owner uploaded into the order folder';
    exception when insufficient_privilege then null; end;
  end if;
end $$;
set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
do $$ begin
  if (select count(*) from public.camera_orders) <> 0 then raise exception 'Installer sees an unassigned order'; end if;
  if (select count(*) from public.camera_order_photos) <> 0 then raise exception 'Installer sees photos of an unassigned order'; end if;
end $$;

-- Admin quotes, adds an internal note and assigns installer 1.
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
update public.camera_orders set quote_setup=3990, quote_monthly=149, status='quoted', installer_id='d1111111-1111-4111-8111-111111111111', installer_name='Montage Partner AG'
  where id=current_setting('p2.order')::uuid;
insert into public.camera_order_events(order_id,kind,message,internal,actor_id) values
 (current_setting('p2.order')::uuid,'note','Marge knapp',true,'a1111111-1111-4111-8111-111111111111');

set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
do $$ declare changes integer; begin
  if (select count(*) from public.camera_orders) <> 1 then raise exception 'Installer does not see the assigned order'; end if;
  if (select count(*) from public.camera_order_photos) <> 9 then raise exception 'Installer does not see the photos'; end if;
  if exists (select 1 from public.camera_order_events where internal) then raise exception 'Installer sees an internal note'; end if;
  if (select gym_name || '|' || address || '|' || city from public.camera_order_sites()) <> 'P2 Studio|Bahnhofstrasse 1|Zürich' then raise exception 'Site data missing'; end if;
  update public.camera_orders set status='installed'; get diagnostics changes=row_count;
  if changes <> 0 then raise exception 'Installer updated the order directly'; end if;
  begin
    perform public.add_camera_order_photo(current_setting('p2.order')::uuid, current_setting('p2.order') || '/inst.jpg');
    raise exception 'Installer added a photo';
  exception when no_data_found then null; end;
  begin
    perform public.installer_report(current_setting('p2.order')::uuid,'site_visit_done','');
    raise exception 'Site visit reported before acceptance';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
set local request.jwt.claim.sub='a7777777-7777-4777-8777-777777777777';
do $$ begin
  if (select count(*) from public.camera_orders) <> 0 then raise exception 'Other installer sees the order'; end if;
  begin
    perform public.installer_report(current_setting('p2.order')::uuid,'site_visit_done','');
    raise exception 'Other installer reported';
  exception when no_data_found then null; end;
end $$;

-- Owner accepts; photos are locked for the studio from now on.
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
select public.respond_camera_order(current_setting('p2.order')::uuid,'accept','');
set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ begin
  begin
    perform public.add_camera_order_photo(current_setting('p2.order')::uuid, current_setting('p2.order') || '/spaet.jpg');
    raise exception 'Photo added after acceptance';
  exception when object_not_in_prerequisite_state then null; end;
  -- Billing: only the owner may start it.
  begin
    perform public.camera_billing_checkout(current_setting('p2.order')::uuid);
    raise exception 'Manager started billing';
  exception when insufficient_privilege then null; end;
end $$;

-- Installer: site visit keeps the status; installation only after the site visit stage.
set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
do $$ begin
  if public.installer_report(current_setting('p2.order')::uuid,'site_visit_done','Kabelweg ok') <> 'accepted' then raise exception 'Site visit changed the status'; end if;
  if (select count(*) from public.camera_order_events where kind='note' and message='Begehung erledigt: Kabelweg ok' and not internal) <> 1 then raise exception 'Site visit note missing'; end if;
  begin
    perform public.installer_report(current_setting('p2.order')::uuid,'installation_done','');
    raise exception 'Installation reported straight from accepted';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    perform public.installer_report(current_setting('p2.order')::uuid,'go_live','');
    raise exception 'Unknown step accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.prepare_camera_acceptance(current_setting('p2.order')::uuid,'[{"camera":"A","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":true}]','');
    raise exception 'Protocol prepared before installation';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
update public.camera_orders set status='site_visit' where id=current_setting('p2.order')::uuid;
set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
do $$ begin
  if public.installer_report(current_setting('p2.order')::uuid,'installation_done','') <> 'installed' then raise exception 'Installation not reported'; end if;
  if (select status from public.camera_orders) <> 'installed' then raise exception 'Order not installed'; end if;
  begin
    perform public.prepare_camera_acceptance(current_setting('p2.order')::uuid,'[{"camera":"A","stream_stable":"ja"}]','');
    raise exception 'Malformed checks accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.prepare_camera_acceptance(current_setting('p2.order')::uuid,'{}','');
    raise exception 'Checks object accepted';
  exception when invalid_parameter_value then null; end;
  perform public.prepare_camera_acceptance(current_setting('p2.order')::uuid,
    '[{"camera":"Kraft","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":true},
      {"camera":"Cardio","stream_stable":true,"zones_visible":false,"no_taboo_zones":true,"worker_online":true,"display_ok":null}]','Zone 3 verdeckt');
end $$;
set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ begin
  if (select notes from public.camera_acceptances) <> 'Zone 3 verdeckt' then raise exception 'Studio does not see the protocol'; end if;
  begin
    perform public.prepare_camera_acceptance(current_setting('p2.order')::uuid,'[]','');
    raise exception 'Manager prepared the protocol';
  exception when no_data_found then null; end;
  begin
    perform public.sign_camera_acceptance(current_setting('p2.order')::uuid,'Max Manager');
    raise exception 'Manager signed';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ begin
  begin
    perform public.sign_camera_acceptance(current_setting('p2.order')::uuid,'Olga Owner');
    raise exception 'Signed with an open check';
  exception when object_not_in_prerequisite_state then
    if sqlerrm <> 'checks_open' then raise; end if;
  end;
end $$;
-- Display was ordered: a missing display check also blocks signing.
set local request.jwt.claim.sub='a6666666-6666-4666-8666-666666666666';
select public.prepare_camera_acceptance(current_setting('p2.order')::uuid,
  '[{"camera":"Kraft","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":true},
    {"camera":"Cardio","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":null}]','');
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ begin
  begin
    perform public.sign_camera_acceptance(current_setting('p2.order')::uuid,'Olga Owner');
    raise exception 'Signed without the display check';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
select public.prepare_camera_acceptance(current_setting('p2.order')::uuid,
  '[{"camera":"Kraft","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":true},
    {"camera":"Cardio","stream_stable":true,"zones_visible":true,"no_taboo_zones":true,"worker_online":true,"display_ok":true}]','Alles ok');
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ declare v jsonb; begin
  begin
    perform public.sign_camera_acceptance(current_setting('p2.order')::uuid,' ');
    raise exception 'Empty signature accepted';
  exception when invalid_parameter_value then null; end;
  if public.sign_camera_acceptance(current_setting('p2.order')::uuid,'Olga Owner') <> 'live' then raise exception 'Signing failed'; end if;
  if (select status from public.camera_orders where id=current_setting('p2.order')::uuid) <> 'live' then raise exception 'Order not live'; end if;
  if (select signed_name from public.camera_acceptances) <> 'Olga Owner' then raise exception 'Signature not stored'; end if;
  if (select count(*) from public.camera_order_photos) <> 0 then raise exception 'Photo rows survived go-live'; end if;
  begin
    perform public.sign_camera_acceptance(current_setting('p2.order')::uuid,'Olga Owner');
    raise exception 'Signed twice';
  exception when object_not_in_prerequisite_state then null; end;
  v := public.camera_billing_checkout(current_setting('p2.order')::uuid);
  if (v->>'quote_monthly')::numeric <> 149 or v->>'package_name' <> 'Standard' then raise exception 'Checkout data wrong: %', v; end if;
  if (select billing_status from public.camera_orders where id=current_setting('p2.order')::uuid) <> 'pending' then raise exception 'Billing not pending'; end if;
  begin
    perform public.apply_camera_billing_event('evt_x','checkout.session.completed','h','{}'::jsonb,1);
    raise exception 'Owner called the webhook function';
  exception when insufficient_privilege then null; end;
end $$;

-- Stripe events (service role): completed checkout, stale event ignored, duplicates skipped, failures, cancellation.
reset role;
set local role service_role;
do $$ declare o uuid := current_setting('p2.order')::uuid; begin
  if not public.apply_camera_billing_event('evt_c1','checkout.session.completed','h1',
      jsonb_build_object('id','cs_1','customer','cus_1','subscription','sub_cam_1','payment_status','paid','metadata',jsonb_build_object('kind','camera_package','order_id',o)), 2000) then
    raise exception 'Checkout event not applied';
  end if;
  if public.apply_camera_billing_event('evt_c1','checkout.session.completed','h1','{}'::jsonb, 2000) then raise exception 'Duplicate applied'; end if;
  if (select billing_status || '|' || stripe_customer_id || '|' || stripe_subscription_id from public.camera_orders where id=o) is distinct from 'active|cus_1|sub_cam_1' then
    raise exception 'Billing fields not set';
  end if;
  perform public.apply_camera_billing_event('evt_s0','customer.subscription.updated','h2',
    jsonb_build_object('id','sub_cam_1','customer','cus_1','status','incomplete','metadata',jsonb_build_object('kind','camera_package','order_id',o)), 1000);
  if (select billing_status from public.camera_orders where id=o) is distinct from 'active' then raise exception 'Older event overwrote newer state'; end if;
  perform public.apply_camera_billing_event('evt_i1','invoice.payment_failed','h3',
    jsonb_build_object('id','in_1','metadata','{}'::jsonb,'parent',jsonb_build_object('subscription_details',jsonb_build_object('subscription','sub_cam_1','metadata',jsonb_build_object('kind','camera_package','order_id',o)))), 3000);
  if (select billing_status from public.camera_orders where id=o) is distinct from 'past_due' then raise exception 'Failed invoice not applied'; end if;
  perform public.apply_camera_billing_event('evt_s1','customer.subscription.updated','h4',
    jsonb_build_object('id','sub_cam_1','customer','cus_1','status','active','metadata',jsonb_build_object('kind','camera_package')), 4000);
  if (select billing_status from public.camera_orders where id=o) is distinct from 'active' then raise exception 'Subscription matched by id failed'; end if;
  perform public.apply_camera_billing_event('evt_s2','customer.subscription.deleted','h5',
    jsonb_build_object('id','sub_cam_1','status','canceled','metadata',jsonb_build_object('kind','camera_package','order_id',o)), 5000);
  if (select billing_status from public.camera_orders where id=o) is distinct from 'cancelled' then raise exception 'Cancellation not applied'; end if;
  if (select count(*) from public.stripe_events where event_id like 'evt_%' and status='processed') <> 5 then raise exception 'Events not marked processed'; end if;
  if exists (select 1 from public.audit_logs where action='stripe.subscription_unmatched') then raise exception 'Member subscription logic was touched'; end if;
end $$;

-- Offline alerts: one per silent camera, owners' addresses, resolved when the camera is back.
reset role;
insert into public.gym_cameras(id,gym_id,name,enabled,last_seen_at) values
 ('e1111111-1111-4111-8111-111111111111','b1111111-1111-4111-8111-111111111111','Kraft',true,now() - interval '2 hours'),
 ('e2222222-2222-4222-8222-222222222222','b1111111-1111-4111-8111-111111111111','Cardio',true,now() - interval '5 minutes'),
 ('e3333333-3333-4333-8333-333333333333','b1111111-1111-4111-8111-111111111111','Neu',true,null),
 ('e4444444-4444-4444-8444-444444444444','b1111111-1111-4111-8111-111111111111','Aus',false,now() - interval '3 days');
set local role service_role;
do $$ declare r jsonb; begin
  r := public.sync_camera_alerts(30);
  if (r->>'opened')::int <> 1 or jsonb_array_length(r->'pending') <> 1 then raise exception 'Expected one new alert: %', r; end if;
  if r->'pending'->0->>'camera_name' <> 'Kraft' or not (r->'pending'->0->'emails') ? 'p2-owner@example.test' then raise exception 'Alert data wrong: %', r; end if;
  r := public.sync_camera_alerts(30);
  if (r->>'opened')::int <> 0 then raise exception 'Second alert opened for the same camera'; end if;
  perform public.mark_camera_alert_notified((r->'pending'->0->>'alert_id')::uuid, true);
  r := public.sync_camera_alerts(30);
  if jsonb_array_length(r->'pending') <> 0 then raise exception 'Notified alert still pending'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='a3333333-3333-4333-8333-333333333333';
do $$ begin
  if (select count(*) from public.camera_alerts where resolved_at is null and email_sent) <> 1 then raise exception 'Studio does not see its alert'; end if;
end $$;
set local request.jwt.claim.sub='a4444444-4444-4444-8444-444444444444';
do $$ begin
  if (select count(*) from public.camera_alerts) <> 0 then raise exception 'Foreign owner sees alerts'; end if;
  begin
    perform public.sync_camera_alerts(30);
    raise exception 'Studio ran the alert sync';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.gym_cameras set last_seen_at=now() where id='e1111111-1111-4111-8111-111111111111';
set local role service_role;
do $$ declare r jsonb; begin
  r := public.sync_camera_alerts(30);
  if (r->>'resolved')::int <> 1 then raise exception 'Alert not resolved: %', r; end if;
end $$;
rollback;
