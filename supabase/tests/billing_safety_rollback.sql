-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0038: late "payment failed" events and subscriptions that belong to no membership.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b5111111-1111-4111-8111-111111111111','bs-mia@example.test','{"full_name":"Mia Mitglied"}'),
 ('b5222222-2222-4222-8222-222222222222','bs-ada@example.test','{"full_name":"Ada Admin"}');
update public.profiles set role='platform_admin' where id='b5222222-2222-4222-8222-222222222222';
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('b5333333-3333-4333-8333-333333333333','BS Plan',150,'CHF',5,150,'price_bsafety0001');
create function pg_temp.sub(p_id text, p_status text, p_user text) returns jsonb language sql as $$
  select jsonb_build_object('id',p_id,'status',p_status,'customer','cus_bs','metadata',jsonb_build_object('user_id',p_user,'plan_id','b5333333-3333-4333-8333-333333333333'),
    'items','{"data":[{"price":{"id":"price_bsafety0001"},"current_period_start":1770000000,"current_period_end":1772419200}]}'::jsonb) $$;
create function pg_temp.status() returns text language sql as $$ select status::text from public.memberships where stripe_subscription_id='sub_bs_1' $$;
create function pg_temp.problems() returns jsonb language sql as $$ select public.open_billing_problems() $$;

do $$ begin
  perform public.apply_stripe_event('evt_bs_1','customer.subscription.created','h1',pg_temp.sub('sub_bs_1','active','b5111111-1111-4111-8111-111111111111'),1770000000);
  perform public.apply_stripe_event('evt_bs_2','invoice.payment_failed','h2','{"id":"in_1","subscription":"sub_bs_1"}',1770003600);
  if pg_temp.status() <> 'past_due' then raise exception 'Failed payment ignored: %', pg_temp.status(); end if;
  perform public.apply_stripe_event('evt_bs_3','customer.subscription.updated','h3',pg_temp.sub('sub_bs_1','active','b5111111-1111-4111-8111-111111111111'),1770007200);
  -- Stripe delivers an earlier failure only now: the member has paid since.
  perform public.apply_stripe_event('evt_bs_4','invoice.payment_failed','h4','{"id":"in_1","subscription":"sub_bs_1"}',1770003700);
  if pg_temp.status() <> 'active' then raise exception 'Late failure locked out a paying member: %', pg_temp.status(); end if;

  -- A second subscription of the same member, and one of an unknown account.
  perform public.apply_stripe_event('evt_bs_5','customer.subscription.created','h5',pg_temp.sub('sub_bs_2','active','b5111111-1111-4111-8111-111111111111'),1770007300);
  perform public.apply_stripe_event('evt_bs_6','customer.subscription.created','h6',pg_temp.sub('sub_bs_3','active','b5999999-9999-4999-8999-999999999999'),1770007300);
end $$;

set local role authenticated;
set local request.jwt.claim.sub='b5111111-1111-4111-8111-111111111111';
do $$ begin
  begin perform public.open_billing_problems(); raise exception 'accepted'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='b5222222-2222-4222-8222-222222222222';
do $$ declare v jsonb := pg_temp.problems(); begin
  if jsonb_array_length(v) <> 2 or not v @> '[{"subscription_id":"sub_bs_2","kind":"duplicate","name":"Mia Mitglied","email":"bs-mia@example.test"},{"subscription_id":"sub_bs_3","kind":"unmatched"}]' then raise exception 'Problems wrong: %', v; end if;
end $$;
reset role;

-- Both cancelled at Stripe: nothing is left to do, and the real membership stays.
do $$ begin
  perform public.apply_stripe_event('evt_bs_7','customer.subscription.deleted','h7',pg_temp.sub('sub_bs_2','canceled','b5111111-1111-4111-8111-111111111111'),1770007400);
  perform public.apply_stripe_event('evt_bs_8','customer.subscription.deleted','h8',pg_temp.sub('sub_bs_3','canceled','b5999999-9999-4999-8999-999999999999'),1770007400);
  update public.audit_logs set created_at = created_at + interval '1 second' where metadata->>'event_id' = 'evt_bs_8'; -- one transaction, one clock
  if pg_temp.problems() <> '[]'::jsonb then raise exception 'Solved problems stay: %', pg_temp.problems(); end if;
  if pg_temp.status() <> 'active' then raise exception 'Real membership changed'; end if;
  raise notice 'billing_safety_rollback: ok';
end $$;
rollback;
