-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0016: ordering, plan changes, newer API payloads, duplicate subscriptions, failed invoices.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a7111111-1111-4111-8111-111111111111','sw-member@example.test','{}'),
 ('a7222222-2222-4222-8222-222222222222','sw-other@example.test','{}');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('a7333333-3333-4333-8333-333333333333','SW Basic',100,'CHF',5,100,'price_swbasic0001'),
 ('a7444444-4444-4444-8444-444444444444','SW Plus',150,'CHF',5,150,'price_swplus00001');

do $$
declare
  v_meta jsonb := '{"user_id":"a7111111-1111-4111-8111-111111111111","plan_id":"a7333333-3333-4333-8333-333333333333"}';
  -- Old API shape: billing period on the subscription itself.
  v_old jsonb := jsonb_build_object('id','sub_sw_1','customer','cus_sw_1','status','active','metadata',v_meta,
    'current_period_start',1767225600,'current_period_end',1769904000,
    'items',jsonb_build_object('data',jsonb_build_array(jsonb_build_object('price',jsonb_build_object('id','price_swbasic0001')))));
  -- New API shape (basil+): billing period on the item, plan changed to SW Plus via price.
  v_new jsonb := jsonb_build_object('id','sub_sw_1','customer','cus_sw_1','status','active','metadata',v_meta,
    'items',jsonb_build_object('data',jsonb_build_array(jsonb_build_object('price',jsonb_build_object('id','price_swplus00001'),
      'current_period_start',1769904000,'current_period_end',1772323200))));
  v_m public.memberships;
begin
  -- Old signature (app before 0016) still works.
  if not public.apply_stripe_event('evt_sw_1','customer.subscription.created','h1',v_old) then raise exception 'Legacy call not applied'; end if;
  select * into v_m from public.memberships where stripe_subscription_id='sub_sw_1';
  if v_m.status <> 'active' or v_m.plan_id <> 'a7333333-3333-4333-8333-333333333333' or v_m.current_period_end <> to_timestamp(1769904000) then raise exception 'Created subscription not synced: %', row_to_json(v_m); end if;

  -- Plan change with newer payload shape.
  perform public.apply_stripe_event('evt_sw_2','customer.subscription.updated','h2',v_new,1769904100);
  select * into v_m from public.memberships where stripe_subscription_id='sub_sw_1';
  if v_m.plan_id <> 'a7444444-4444-4444-8444-444444444444' then raise exception 'Plan change not applied'; end if;
  if v_m.current_period_start <> to_timestamp(1769904000) or v_m.current_period_end <> to_timestamp(1772323200) then raise exception 'Item billing period not read'; end if;

  -- An older event arriving late must not overwrite newer state.
  perform public.apply_stripe_event('evt_sw_3','customer.subscription.updated','h3',jsonb_set(v_old,'{status}','"past_due"'),1767225700);
  select * into v_m from public.memberships where stripe_subscription_id='sub_sw_1';
  if v_m.status <> 'active' or v_m.plan_id <> 'a7444444-4444-4444-8444-444444444444' then raise exception 'Older event overwrote newer state'; end if;

  -- Duplicate delivery is ignored.
  if public.apply_stripe_event('evt_sw_2','customer.subscription.updated','h2',v_new,1769904100) then raise exception 'Duplicate event processed twice'; end if;

  -- Failed invoice in the new shape marks the membership past_due.
  perform public.apply_stripe_event('evt_sw_4','invoice.payment_failed','h4',
    jsonb_build_object('id','in_sw_1','parent',jsonb_build_object('subscription_details',jsonb_build_object('subscription','sub_sw_1'))),1769904200);
  if (select status from public.memberships where stripe_subscription_id='sub_sw_1') <> 'past_due' then raise exception 'Failed invoice (new shape) ignored'; end if;

  -- A second subscription of the same member: no error, no second current membership, audit entry for review.
  perform public.apply_stripe_event('evt_sw_5','customer.subscription.created','h5',
    jsonb_set(jsonb_set(v_new,'{id}','"sub_sw_2"'),'{customer}','"cus_sw_2"'),1769904300);
  if exists (select 1 from public.memberships where stripe_subscription_id='sub_sw_2') then raise exception 'Second current membership created'; end if;
  if not exists (select 1 from public.audit_logs where action='stripe.duplicate_subscription' and metadata->>'subscription_id'='sub_sw_2') then raise exception 'Duplicate subscription not recorded'; end if;

  -- Cancellation, then a late "active" update must not revive it.
  perform public.apply_stripe_event('evt_sw_6','customer.subscription.deleted','h6',
    jsonb_set(jsonb_set(v_new,'{status}','"canceled"'),'{ended_at}','1770000000'),1770000000);
  select * into v_m from public.memberships where stripe_subscription_id='sub_sw_1';
  if v_m.status <> 'cancelled' or v_m.cancelled_at <> to_timestamp(1770000000) then raise exception 'Cancellation not synced: %', row_to_json(v_m); end if;
  perform public.apply_stripe_event('evt_sw_7','customer.subscription.updated','h7',v_new,1770000500);
  if (select status from public.memberships where stripe_subscription_id='sub_sw_1') <> 'cancelled' then raise exception 'Ended subscription revived'; end if;
  perform public.apply_stripe_event('evt_sw_8','invoice.payment_failed','h8',jsonb_build_object('subscription','sub_sw_1'),1770000600);
  if (select status from public.memberships where stripe_subscription_id='sub_sw_1') <> 'cancelled' then raise exception 'Failed invoice revived cancelled membership'; end if;

  -- After the first one ended, the second subscription can become the current membership.
  perform public.apply_stripe_event('evt_sw_9','customer.subscription.updated','h9',
    jsonb_set(jsonb_set(v_new,'{id}','"sub_sw_2"'),'{customer}','"cus_sw_2"'),1770000700);
  if (select status from public.memberships where stripe_subscription_id='sub_sw_2') <> 'active' then raise exception 'Second subscription not synced after first ended'; end if;

  -- Unknown user or malformed metadata: recorded, no webhook failure.
  perform public.apply_stripe_event('evt_sw_10','customer.subscription.created','h10',
    jsonb_build_object('id','sub_sw_3','customer','cus_sw_3','status','active','metadata',jsonb_build_object('user_id','not-a-uuid')),1770000800);
  perform public.apply_stripe_event('evt_sw_11','customer.subscription.created','h11',
    jsonb_build_object('id','sub_sw_4','customer','cus_sw_4','status','active','metadata',jsonb_build_object('user_id','a7999999-9999-4999-8999-999999999999','plan_id','a7333333-3333-4333-8333-333333333333')),1770000900);
  if (select count(*) from public.audit_logs where action='stripe.subscription_unmatched' and metadata->>'subscription_id' in ('sub_sw_3','sub_sw_4')) <> 2 then raise exception 'Unmatched subscriptions not recorded'; end if;
  if (select count(*) from public.stripe_events where event_id in ('evt_sw_10','evt_sw_11') and status='processed') <> 2 then raise exception 'Unmatched events left unprocessed'; end if;
end $$;

-- Privileges: only the service role may apply events.
set local role authenticated;
do $$ begin
  begin perform public.apply_stripe_event('evt_sw_x','customer.subscription.created','hx','{}'::jsonb,1); raise exception 'Member applied a Stripe event';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
