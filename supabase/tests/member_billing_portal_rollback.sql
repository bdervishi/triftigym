-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0027: the planned end of a cancelled-but-running subscription (cancel_at).
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values ('a8111111-1111-4111-8111-111111111111','bp-member@example.test','{}');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('a8333333-3333-4333-8333-333333333333','BP Basic',100,'CHF',5,100,'price_bpbasic0001');

do $$
declare
  v_sub jsonb := jsonb_build_object('id','sub_bp_1','customer','cus_bp_1','status','active',
    'metadata',jsonb_build_object('user_id','a8111111-1111-4111-8111-111111111111','plan_id','a8333333-3333-4333-8333-333333333333'),
    'items',jsonb_build_object('data',jsonb_build_array(jsonb_build_object('price',jsonb_build_object('id','price_bpbasic0001'),
      'current_period_start',1769904000,'current_period_end',1772323200))));
  v_m public.memberships;
begin
  perform public.apply_stripe_event('evt_bp_1','customer.subscription.created','b1',v_sub,1769904000);
  select * into v_m from public.memberships where stripe_subscription_id='sub_bp_1';
  if v_m.status <> 'active' or v_m.cancel_at is not null then raise exception 'Renewing subscription has a planned end: %', row_to_json(v_m); end if;

  -- Cancelled in the portal "at period end" (flag only, end on the item): stays active, ends with the period.
  perform public.apply_stripe_event('evt_bp_2','customer.subscription.updated','b2',jsonb_set(v_sub,'{cancel_at_period_end}','true'),1769904100);
  select * into v_m from public.memberships where stripe_subscription_id='sub_bp_1';
  if v_m.status <> 'active' or v_m.cancel_at is distinct from to_timestamp(1772323200) then raise exception 'Period-end cancellation not stored: %', row_to_json(v_m); end if;

  -- A late, older event (before the cancellation) must not clear it.
  perform public.apply_stripe_event('evt_bp_3','customer.subscription.updated','b3',v_sub,1769904050);
  if (select cancel_at from public.memberships where stripe_subscription_id='sub_bp_1') is distinct from to_timestamp(1772323200) then raise exception 'Late event cleared the cancellation'; end if;

  -- Newer API: an explicit cancel_at wins.
  perform public.apply_stripe_event('evt_bp_4','customer.subscription.updated','b4',jsonb_set(v_sub,'{cancel_at}','1771000000'),1769904200);
  if (select cancel_at from public.memberships where stripe_subscription_id='sub_bp_1') is distinct from to_timestamp(1771000000) then raise exception 'cancel_at not read'; end if;

  -- The member resumes the subscription in the portal.
  perform public.apply_stripe_event('evt_bp_5','customer.subscription.updated','b5',jsonb_set(jsonb_set(v_sub,'{cancel_at}','null'),'{cancel_at_period_end}','false'),1769904300);
  if (select cancel_at from public.memberships where stripe_subscription_id='sub_bp_1') is not null then raise exception 'Resumed subscription still ends'; end if;

  -- The subscription ends: cancelled, no planned end left.
  perform public.apply_stripe_event('evt_bp_6','customer.subscription.deleted','b6',
    jsonb_set(jsonb_set(jsonb_set(v_sub,'{status}','"canceled"'),'{ended_at}','1772323200'),'{cancel_at}','1772323200'),1772323200);
  select * into v_m from public.memberships where stripe_subscription_id='sub_bp_1';
  if v_m.status <> 'cancelled' or v_m.cancel_at is not null then raise exception 'Ended subscription keeps a planned end: %', row_to_json(v_m); end if;

  -- Only the service role may call the helper.
  if has_function_privilege('authenticated','public.sync_subscription_cancel_at(jsonb, timestamptz)','execute') then raise exception 'Helper callable by members'; end if;
  raise notice 'member_billing_portal_rollback: ok';
end $$;
rollback;
