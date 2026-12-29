-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0029: deducting the reward balance from renewal invoices.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b1111111-1111-4111-8111-111111111111','rr-member@example.test','{}'),
 ('b1222222-2222-4222-8222-222222222222','rr-other@example.test','{}');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('b1333333-3333-4333-8333-333333333333','RR Basic',100,'CHF',5,100,'price_rrbasic0001');
insert into public.memberships(user_id,plan_id,status,stripe_customer_id,stripe_subscription_id,current_period_end) values
 ('b1111111-1111-4111-8111-111111111111','b1333333-3333-4333-8333-333333333333','active','cus_rr_1','sub_rr_1','2027-01-06T00:00:00Z');
insert into public.wallet_accounts(id,user_id,currency) values ('b1444444-4444-4444-8444-444444444444','b1111111-1111-4111-8111-111111111111','CHF');
insert into public.wallet_transactions(wallet_id,type,amount,currency,status,reference_type,reference_id,description) values
 ('b1444444-4444-4444-8444-444444444444','reward',130,'CHF','available','reward',gen_random_uuid(),'t'),
 ('b1444444-4444-4444-8444-444444444444','reward',50,'CHF','held','reward',gen_random_uuid(),'t');

create function pg_temp.balance() returns numeric language sql as $$
  select coalesce(sum(amount),0) from public.wallet_transactions where wallet_id='b1444444-4444-4444-8444-444444444444' and status='available' $$;

do $$
declare v jsonb;
begin
  -- Capped at the invoice; held rewards do not count.
  v := public.reserve_invoice_credit('in_rr_1','sub_rr_1',10000,'chf');
  if (v->>'amount_cents')::int <> 10000 or (v->>'existing')::boolean or pg_temp.balance() <> 30 then raise exception 'First reservation wrong: % / %', v, pg_temp.balance(); end if;
  -- A repeated delivery books nothing again.
  v := public.reserve_invoice_credit('in_rr_1','sub_rr_1',10000,'chf');
  if not (v->>'existing')::boolean or v->>'status' <> 'reserved' or pg_temp.balance() <> 30 then raise exception 'Repeated reservation wrong: %', v; end if;
  if not public.confirm_invoice_credit('in_rr_1','ii_1') or public.confirm_invoice_credit('in_rr_1','ii_1') then raise exception 'Confirm not once'; end if;
  -- The rest goes to the next month, then nothing is left.
  v := public.reserve_invoice_credit('in_rr_2','sub_rr_1',10000,'chf');
  if (v->>'amount_cents')::int <> 3000 or pg_temp.balance() <> 0 then raise exception 'Carry-over wrong: %', v; end if;
  if public.reserve_invoice_credit('in_rr_3','sub_rr_1',10000,'chf') is not null then raise exception 'Deducted from an empty wallet'; end if;
  -- Voided invoice: the credit returns once, and the same invoice never deducts again.
  if not public.return_invoice_credit('in_rr_2','invoice.voided') or public.return_invoice_credit('in_rr_2','invoice.voided') then raise exception 'Return not once'; end if;
  if pg_temp.balance() <> 30 then raise exception 'Credit not returned: %', pg_temp.balance(); end if;
  v := public.reserve_invoice_credit('in_rr_2','sub_rr_1',10000,'chf');
  if v->>'status' <> 'returned' or pg_temp.balance() <> 30 then raise exception 'Returned credit reserved again: %', v; end if;
  if public.confirm_invoice_credit('in_rr_2','ii_2') then raise exception 'Returned credit confirmed'; end if;
  -- Nothing for other currencies, zero invoices and unknown subscriptions.
  if public.reserve_invoice_credit('in_rr_4','sub_rr_1',10000,'eur') is not null or public.reserve_invoice_credit('in_rr_5','sub_rr_1',0,'chf') is not null
     or public.reserve_invoice_credit('in_rr_6','sub_unknown',10000,'chf') is not null or public.return_invoice_credit('in_unknown','x') then raise exception 'Unexpected credit'; end if;
  -- Rappen stay exact.
  v := public.reserve_invoice_credit('in_rr_7','sub_rr_1',1295,'chf');
  if (v->>'amount_cents')::int <> 1295 or pg_temp.balance() <> 17.05 then raise exception 'Rappen wrong: % / %', v, pg_temp.balance(); end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='b1111111-1111-4111-8111-111111111111';
do $$ declare v jsonb := public.my_reward_wallet(); begin
  if (v #>> '{balances,0,amount}')::numeric <> 17.05 or jsonb_array_length(v->'deductions') <> 3 or v #>> '{membership,renews_at}' is null then raise exception 'Wallet wrong: %', v; end if;
  begin perform public.reserve_invoice_credit('in_x','sub_rr_1',100,'chf'); raise exception 'Member reserved a credit';
  exception when insufficient_privilege then null; end;
  begin insert into public.invoice_credits(stripe_invoice_id,user_id,wallet_id,amount,currency) values ('in_y','b1111111-1111-4111-8111-111111111111','b1444444-4444-4444-8444-444444444444',1,'CHF'); raise exception 'Member wrote a credit';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='b1222222-2222-4222-8222-222222222222';
do $$ declare v jsonb := public.my_reward_wallet(); begin
  if v->'balances' <> '[]' or v->'deductions' <> '[]' or exists (select 1 from public.invoice_credits) then raise exception 'Foreign wallet visible: %', v; end if;
end $$;
reset role;

-- After the account is deleted, a voided invoice does not fill the wallet again and nothing more is deducted.
do $$ begin
  perform public.account_delete_member('b1111111-1111-4111-8111-111111111111', true);
  perform public.return_invoice_credit('in_rr_7','invoice.voided');
  if pg_temp.balance() <> 0 then raise exception 'Deleted account has a balance: %', pg_temp.balance(); end if;
  if public.reserve_invoice_credit('in_rr_8','sub_rr_1',10000,'chf') is not null then raise exception 'Deducted for a deleted account'; end if;
  raise notice 'reward_redemption_rollback: ok';
end $$;
rollback;
