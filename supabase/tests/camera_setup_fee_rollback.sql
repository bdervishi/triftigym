-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0032: the setup fee is charged once, with the first monthly payment.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b4111111-1111-4111-8111-111111111111','sf-owner@example.test','{}'),
 ('b4222222-2222-4222-8222-222222222222','sf-admin@example.test','{}');
update public.profiles set role='platform_admin' where id='b4222222-2222-4222-8222-222222222222';
insert into public.gyms(id,owner_id,name,slug,address,city,status) values
 ('b4333333-3333-4333-8333-333333333333','b4111111-1111-4111-8111-111111111111','SF One','sf-one','Weg 1','Zürich','approved'),
 ('b4444444-4444-4444-8444-444444444444','b4111111-1111-4111-8111-111111111111','SF Two','sf-two','Weg 2','Bern','approved');
insert into public.gym_staff(gym_id,user_id,role) values
 ('b4333333-3333-4333-8333-333333333333','b4111111-1111-4111-8111-111111111111','gym_owner'),
 ('b4444444-4444-4444-8444-444444444444','b4111111-1111-4111-8111-111111111111','gym_owner')
on conflict do nothing;
set local role authenticated;
set local request.jwt.claim.sub='b4111111-1111-4111-8111-111111111111';
do $$ begin perform set_config('sf.one', public.request_camera_package('b4333333-3333-4333-8333-333333333333','standard',10,400,3,true,false,false,'Mai','Olga Owner','+41 79 111 11 11','')::text, true),
       set_config('sf.two', public.request_camera_package('b4444444-4444-4444-8444-444444444444','standard',10,400,3,true,false,false,'Mai','Olga Owner','+41 79 111 11 11','')::text, true); end $$;
set local request.jwt.claim.sub='b4222222-2222-4222-8222-222222222222';
update public.camera_orders set status='quoted', quote_setup=1200.50, quote_monthly=149 where id in (current_setting('sf.one')::uuid, current_setting('sf.two')::uuid);
update public.camera_orders set status='accepted' where id in (current_setting('sf.one')::uuid, current_setting('sf.two')::uuid);
set local request.jwt.claim.sub='b4111111-1111-4111-8111-111111111111';
do $$ declare o uuid := current_setting('sf.one')::uuid; begin
  if (public.camera_billing_checkout(o)->>'quote_setup')::numeric is distinct from 1200.50 then raise exception 'Setup fee missing in the checkout'; end if;
  begin perform public.set_camera_setup_paid(o, true); raise exception 'Studio marked the fee as paid'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$ declare
  o uuid := current_setting('sf.one')::uuid;
  t uuid := current_setting('sf.two')::uuid;
  m jsonb := jsonb_build_object('kind','camera_package','order_id',o,'setup_amount','1200.50');
begin
  -- Not paid yet, or a payment without the setup fee: stays open.
  perform public.apply_camera_billing_event('evt_sf1','checkout.session.completed','h', jsonb_build_object('subscription','sub_sf','payment_status','unpaid','metadata',m), 1000);
  perform public.apply_camera_billing_event('evt_sf2','invoice.paid','h', jsonb_build_object('billing_reason','subscription_cycle','subscription_details',jsonb_build_object('metadata',m)), 1001);
  perform public.apply_camera_billing_event('evt_sf3','checkout.session.completed','h', jsonb_build_object('subscription','sub_sf2','payment_status','paid','metadata',m - 'setup_amount' || jsonb_build_object('order_id',t)), 1000);
  if exists (select 1 from public.camera_orders where id in (o,t) and setup_paid_at is not null) then raise exception 'Fee marked as paid too early'; end if;
  perform public.apply_camera_billing_event('evt_sf4','invoice.paid','h', jsonb_build_object('billing_reason','subscription_create','parent',jsonb_build_object('subscription_details',jsonb_build_object('metadata',m))), 1002);
  if (select setup_paid_via from public.camera_orders where id=o) is distinct from 'stripe' then raise exception 'Paid invoice not applied'; end if;
  perform public.apply_camera_billing_event('evt_sf5','customer.subscription.deleted','h', jsonb_build_object('id','sub_sf','metadata',m), 2000);
  perform public.apply_camera_billing_event('evt_sf6','customer.subscription.deleted','h', jsonb_build_object('id','sub_sf2','metadata',m || jsonb_build_object('order_id',t)), 2000);
end $$;
reset role;
do $$ begin
  if (select count(*) from public.camera_order_events where order_id=current_setting('sf.one')::uuid and message='Einrichtungsgebühr bezahlt') <> 1 then raise exception 'Payment not in the history once'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='b4111111-1111-4111-8111-111111111111';
do $$ begin
  if public.camera_billing_checkout(current_setting('sf.one')::uuid)->>'quote_setup' is not null then raise exception 'Setup fee charged again'; end if;
end $$;
set local request.jwt.claim.sub='b4222222-2222-4222-8222-222222222222';
do $$ begin
  begin perform public.set_camera_setup_paid(current_setting('sf.one')::uuid, false); raise exception 'Stripe payment reopened'; exception when object_not_in_prerequisite_state then null; end;
  perform public.set_camera_setup_paid(current_setting('sf.two')::uuid, true);
  if public.camera_billing_checkout(current_setting('sf.two')::uuid)->>'quote_setup' is not null then raise exception 'Separately paid fee charged'; end if;
  perform public.set_camera_setup_paid(current_setting('sf.two')::uuid, false);
  if (public.camera_billing_checkout(current_setting('sf.two')::uuid)->>'quote_setup')::numeric <> 1200.50 then raise exception 'Reopened fee missing'; end if;
  raise notice 'camera_setup_fee_rollback: ok';
end $$;
rollback;
