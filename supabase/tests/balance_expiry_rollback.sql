-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0034: the reward balance lapses 12 months after the last subscription ended, never before.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data)
  select ('b344444' || n || '-1111-4111-8111-111111111111')::uuid, 'be-' || n || '@example.test', '{}' from generate_series(1,5) n;
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('b3433333-3333-4333-8333-333333333333','BE Basic',100,'CHF',5,100,'price_bebasic0001');
-- 1: ended 13 months ago. 2: ended 11 months ago. 3: ended 13 months ago, new subscription running.
-- 4: ended without cancellation date, last period 13 months ago. 5: never had a subscription.
insert into public.memberships(user_id,plan_id,status,stripe_subscription_id,cancelled_at,current_period_end) values
 ('b3444441-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','cancelled','sub_be_1',now()-interval '13 months',now()-interval '13 months'),
 ('b3444442-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','cancelled','sub_be_2a',now()-interval '20 months',now()-interval '20 months'),
 ('b3444442-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','cancelled','sub_be_2b',now()-interval '11 months',now()-interval '11 months'),
 ('b3444443-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','cancelled','sub_be_3a',now()-interval '13 months',now()-interval '13 months'),
 ('b3444443-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','active','sub_be_3b',null,now()+interval '10 days'),
 ('b3444444-1111-4111-8111-111111111111','b3433333-3333-4333-8333-333333333333','expired','sub_be_4',null,now()-interval '13 months');
insert into public.wallet_accounts(id,user_id,currency)
  select ('b344444' || n || '-4444-4444-8444-444444444444')::uuid, ('b344444' || n || '-1111-4111-8111-111111111111')::uuid, 'CHF' from generate_series(1,5) n;
insert into public.wallet_transactions(wallet_id,type,amount,currency,status,reference_type,reference_id,description)
  select ('b344444' || n || '-4444-4444-8444-444444444444')::uuid,'reward',20,'CHF','available','reward',gen_random_uuid(),'t' from generate_series(1,5) n;

create function pg_temp.balance(n int) returns numeric language sql as $$
  select coalesce(sum(amount),0) from public.wallet_transactions where wallet_id=('b344444' || n || '-4444-4444-8444-444444444444')::uuid and status='available' $$;

do $$ begin
  if public.expire_reward_balances() <> 2 then raise exception 'Wrong number of lapsed balances'; end if;
  if pg_temp.balance(1) <> 0 or pg_temp.balance(4) <> 0 then raise exception 'Due balance stayed: % / %', pg_temp.balance(1), pg_temp.balance(4); end if;
  if pg_temp.balance(2) <> 20 or pg_temp.balance(3) <> 20 or pg_temp.balance(5) <> 20 then raise exception 'Balance lapsed too early: % / % / %', pg_temp.balance(2), pg_temp.balance(3), pg_temp.balance(5); end if;
  if public.expire_reward_balances() <> 0 then raise exception 'Lapsed twice'; end if;
  -- A credit that comes back later (voided invoice) lapses too, without a conflict in the ledger.
  insert into public.wallet_transactions(wallet_id,type,amount,currency,status,reference_type,reference_id,description)
    values ('b3444441-4444-4444-8444-444444444444','refund',7,'CHF','available','invoice_credit',gen_random_uuid(),'t');
  if public.expire_reward_balances() <> 1 or pg_temp.balance(1) <> 0 then raise exception 'Late credit wrong: %', pg_temp.balance(1); end if;
  if (select count(*) from public.audit_logs where action='reward.expired' and entity_id::text like 'b344444%') <> 3 then raise exception 'Audit incomplete'; end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='b3444442-1111-4111-8111-111111111111';
do $$ declare v jsonb := public.my_reward_wallet(); begin
  if (v->>'expires_at')::timestamptz <> now()-interval '11 months'+interval '12 months' or (v #>> '{balances,0,amount}')::numeric <> 20 then raise exception 'Wallet of an ended member wrong: %', v; end if;
  begin perform public.expire_reward_balances(); raise exception 'Member ran the expiry';
  exception when insufficient_privilege then null; end;
  begin perform public.reward_balance_expires_at('b3444441-1111-4111-8111-111111111111'); raise exception 'Member read a foreign expiry';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='b3444443-1111-4111-8111-111111111111';
do $$ declare v jsonb := public.my_reward_wallet(); begin
  if v->>'expires_at' is not null or v->'membership'->>'renews_at' is null then raise exception 'Wallet of a current member wrong: %', v; end if;
end $$;
reset role;
do $$ begin raise notice 'balance_expiry_rollback: ok'; end $$;
rollback;
