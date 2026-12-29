-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0030: which subscription changes lead to which e-mail, once each.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b2111111-1111-4111-8111-111111111111','mm-member@example.test','{"full_name":"Mia Muster"}'),
 ('b2222222-2222-4222-8222-222222222222','mm-gone@example.test','{}');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('b2333333-3333-4333-8333-333333333333','MM Basic',100,'CHF',5,100,'price_mmbasic0001');

create function pg_temp.sub(p_event text, p_type text, p_status text, p_at bigint, p_extra jsonb default '{}', p_sub text default 'sub_mm_1', p_user text default 'b2111111-1111-4111-8111-111111111111') returns void language sql as $$
  select public.apply_stripe_event(p_event, p_type, p_event, jsonb_build_object('id',p_sub,'customer','cus_mm','status',p_status,
    'metadata',jsonb_build_object('user_id',p_user,'plan_id','b2333333-3333-4333-8333-333333333333'),
    'items',jsonb_build_object('data',jsonb_build_array(jsonb_build_object('price',jsonb_build_object('id','price_mmbasic0001'),'current_period_start',1769904000,'current_period_end',1772323200)))) || p_extra, p_at) $$;
create function pg_temp.kinds() returns text language sql as $$
  select coalesce(string_agg(kind, ',' order by ctid), '') from public.member_mails where user_id='b2111111-1111-4111-8111-111111111111' $$;

do $$
declare v jsonb;
begin
  perform pg_temp.sub('evt_mm_1','customer.subscription.created','incomplete',1769904000);
  if pg_temp.kinds() <> '' then raise exception 'Mail before the first payment: %', pg_temp.kinds(); end if;
  perform pg_temp.sub('evt_mm_2','customer.subscription.updated','active',1769904001);
  if pg_temp.kinds() <> 'welcome' then raise exception 'No welcome: %', pg_temp.kinds(); end if;
  -- Failed payment: one mail, whether the invoice or the subscription event comes first.
  perform public.apply_stripe_event('evt_mm_3','invoice.payment_failed','h3','{"id":"in_1","subscription":"sub_mm_1"}',1769904100);
  perform pg_temp.sub('evt_mm_4','customer.subscription.updated','past_due',1769904101);
  if pg_temp.kinds() <> 'welcome,payment_failed' then raise exception 'Failed payment wrong: %', pg_temp.kinds(); end if;
  -- Paid again: no second welcome.
  perform pg_temp.sub('evt_mm_5','customer.subscription.updated','active',1769904200);
  if pg_temp.kinds() <> 'welcome,payment_failed' then raise exception 'Second welcome: %', pg_temp.kinds(); end if;
  -- Cancelled at period end, later ended: only the cancellation is confirmed.
  perform pg_temp.sub('evt_mm_6','customer.subscription.updated','active',1769904300,'{"cancel_at_period_end":true}');
  perform pg_temp.sub('evt_mm_7','customer.subscription.deleted','canceled',1772323200,'{"ended_at":1772323200}');
  if pg_temp.kinds() <> 'welcome,payment_failed,cancelled' then raise exception 'Cancellation wrong: %', pg_temp.kinds(); end if;

  -- Claimed once, with what the text needs; after sending never again.
  v := public.claim_member_mails(10);
  if jsonb_array_length(v) <> 3 or v #>> '{0,email}' <> 'mm-member@example.test' or v #>> '{0,name}' <> 'Mia Muster' or v #>> '{0,plan}' <> 'MM Basic' or v #>> '{2,ends_at}' is null then raise exception 'Claim wrong: %', v; end if;
  if public.claim_member_mails(10) <> '[]' then raise exception 'Claimed twice'; end if;
  perform public.mark_member_mail_sent((v #>> '{0,id}')::uuid);
  update public.member_mails set claimed_at = now() - interval '11 minutes';
  if jsonb_array_length(public.claim_member_mails(10)) <> 2 then raise exception 'Retry wrong'; end if;
  update public.member_mails set claimed_at = null, created_at = now() - interval '3 days';
  if public.claim_member_mails(10) <> '[]' then raise exception 'Stale mail offered'; end if;

  -- Ended without announcement (e.g. unpaid): one mail. A deleted account gets none.
  perform pg_temp.sub('evt_mm_8','customer.subscription.created','active',1772400000,'{}','sub_mm_2');
  perform pg_temp.sub('evt_mm_9','customer.subscription.deleted','canceled',1772400100,'{}','sub_mm_2');
  if pg_temp.kinds() not like '%ended%' then raise exception 'End not noted: %', pg_temp.kinds(); end if;
  delete from public.member_mails;
  perform pg_temp.sub('evt_mm_10','customer.subscription.created','active',1772400000,'{}','sub_mm_3','b2222222-2222-4222-8222-222222222222');
  update public.profiles set deleted_at = now() where id = 'b2222222-2222-4222-8222-222222222222';
  if public.claim_member_mails(10) <> '[]' then raise exception 'Mail to a deleted account'; end if;
  if has_function_privilege('authenticated','public.claim_member_mails(integer)','execute') or has_table_privilege('authenticated','public.member_mails','select') then raise exception 'Mails open to members'; end if;
  raise notice 'member_mails_rollback: ok';
end $$;
rollback;
