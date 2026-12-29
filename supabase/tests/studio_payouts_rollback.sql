-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0035: which visits count, CHF 5 while the pool lasts, less for everyone after that, and closing months.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
delete from public.gym_payouts; delete from public.rewards; delete from public.fraud_events; delete from public.checkins;
delete from public.memberships;
insert into auth.users(id,email,raw_user_meta_data)
  select ('b355555' || n || '-1111-4111-8111-111111111111')::uuid, 'sp-' || n || '@example.test', '{}' from generate_series(1,5) n;
update public.profiles set role='platform_admin' where id='b3555551-1111-4111-8111-111111111111';
insert into public.review_accounts(user_id) values ('b3555555-1111-4111-8111-111111111111');
insert into public.gyms(id,name,slug,city,country_code,status,is_test) values
 ('b3551111-6666-4666-8666-666666666666','SP Nord','sp-nord','Baden','CH','approved',false),
 ('b3552222-6666-4666-8666-666666666666','SP Süd','sp-sued','Aarau','CH','approved',false),
 ('b3553333-6666-4666-8666-666666666666','SP Test','sp-test','Bern','CH','approved',true);
insert into public.gym_locations(id,gym_id,name,address,city) select replace(id::text,'6666-4666','7777-4666')::uuid,id,'Haupt','Weg 1','Baden' from public.gyms where slug like 'sp-%';

insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,stripe_price_id) values
 ('b3533333-3333-4333-8333-333333333333','SP Basic',150,'CHF',5,150,'price_spbasic0001');

create function pg_temp.visit(n int, gym text, at_ timestamp, minutes int default 60, status_ text default 'checked_out', fraud text default 'clear') returns uuid language sql as $$
  insert into public.checkins(idempotency_key,user_id,gym_id,location_id,checked_in_at,checked_out_at,status,fraud_status,minimum_session_minutes)
  select gen_random_uuid(),('b355555' || n || '-1111-4111-8111-111111111111')::uuid,g.id,l.id,at_ at time zone 'Europe/Zurich',(at_ + make_interval(mins=>minutes)) at time zone 'Europe/Zurich',status_::public.checkin_status,fraud::public.fraud_status,45
  from public.gyms g join public.gym_locations l on l.gym_id=g.id where g.slug=gym returning id $$;
create function pg_temp.money(net int) returns jsonb language sql as $$ select jsonb_build_object('payments',1,'collected',net,'refunded',0,'vat',0,'fees',0) $$;
create function pg_temp.refused(sql text, expected text) returns void language plpgsql as $$
begin execute sql; raise exception 'ACCEPTED %', sql;
exception when others then if sqlerrm not like expected then raise exception 'Expected %, got % for %', expected, sqlerrm, sql; end if; end $$;
create temp table keep(name text primary key, id uuid);

do $$ begin if public.payout_overview() ->> 'next' is not null then raise exception 'Next month without any data'; end if; end $$;

-- January 2026: four visits count (two at Nord, two at Süd).
select pg_temp.visit(2,'sp-nord','2026-01-01 00:10');            -- 31 December in UTC, January in Switzerland
select pg_temp.visit(2,'sp-nord','2026-01-31 23:30');            -- ends in February, belongs to January
select pg_temp.visit(3,'sp-sued','2026-01-10 18:00');
select pg_temp.visit(3,'sp-sued','2026-01-11 08:00',20);         -- too short, does not use up the day
select pg_temp.visit(3,'sp-sued','2026-01-11 18:00',45);
select pg_temp.visit(3,'sp-nord','2026-01-11 21:00');            -- second valid visit that day
insert into keep select 'flagged', pg_temp.visit(4,'sp-nord','2026-01-12 18:00',60,'checked_out','flagged');
select pg_temp.visit(4,'sp-nord','2026-01-13 18:00',60,'cancelled');
select pg_temp.visit(4,'sp-test','2026-01-14 18:00');            -- test gym
select pg_temp.visit(5,'sp-nord','2026-01-15 18:00');            -- review account
select pg_temp.visit(2,'sp-nord','2026-02-01 00:05');            -- February
-- February has three more.
select pg_temp.visit(4,'sp-sued',ts) from generate_series('2026-02-02 18:00'::timestamp,'2026-02-04 18:00','1 day') ts;

do $$
declare admin constant uuid := 'b3555551-1111-4111-8111-111111111111'; o jsonb; c jsonb; r public.payout_runs; run uuid;
begin
  o := public.payout_overview();
  if o #>> '{next,month}' <> '2026-01-01' or not (o #>> '{next,complete}')::boolean
    or (o #>> '{next,from}')::bigint <> extract(epoch from timestamptz '2025-12-31 23:00+00') or (o #>> '{next,to}')::bigint <> extract(epoch from timestamptz '2026-01-31 23:00+00') then raise exception 'First month wrong: %', o; end if;

  -- 15000 gross, 1000 refunded, 1050 VAT, 465 fees: 124.85 net, pool 74.91, four visits at CHF 5.
  c := public.payout_calculation('2026-01-01','{"payments":1,"collected":15000,"refunded":1000,"vat":1050,"fees":465}');
  if (c->>'net')::numeric <> 124.85 or (c->>'pool')::numeric <> 74.91 or (c->>'visits')::int <> 4 or (c->>'visit_rate')::numeric <> 5 or (c->>'total')::numeric <> 20 then raise exception 'Full rate wrong: %', c; end if;
  if (select sum((g->>'visits')::int) from jsonb_array_elements(c->'gyms') g where g->>'name' in ('SP Nord','SP Süd') and (g->>'visits')::int = 2) <> 4 then raise exception 'Studios wrong: %', c->'gyms'; end if;
  -- Exactly enough, then one Rappen of income less; always rounded down.
  c := public.payout_calculation('2026-01-01', pg_temp.money(3334)); if (c->>'visit_rate')::numeric <> 5 then raise exception 'Exact pool wrong: %', c; end if;
  c := public.payout_calculation('2026-01-01', pg_temp.money(3333)); if (c->>'visit_rate')::numeric <> 4.99 or (c->>'total')::numeric <> 19.96 then raise exception 'Reduced rate wrong: %', c; end if;
  c := public.payout_calculation('2026-01-01', pg_temp.money(-500)); if (c->>'pool')::numeric <> 0 or (c->>'total')::numeric <> 0 then raise exception 'Loss month wrong: %', c; end if;

  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,pg_temp.money(3333),20)',admin,'2026-01-01'),'figures_changed');
  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,pg_temp.money(3333),19.96)',admin,'2026-02-01'),'not_the_next_month');
  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,pg_temp.money(3333),19.96)','b3555552-1111-4111-8111-111111111111','2026-01-01'),'not_authorized');
  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,%L,0)',admin,'2026-01-01','{}'),'invalid_input');
  if exists(select 1 from public.payout_runs) or exists(select 1 from public.checkins where payout_run_id is not null) then raise exception 'A refusal stored something'; end if;

  run := public.close_payout_month(admin,'2026-01-01',pg_temp.money(3333),19.96);
  select * into r from public.payout_runs where id=run;
  if r.total <> 19.96 or r.pool <> 19.99 or r.visits <> 4 or (select sum(amount) from public.gym_payouts where run_id=run) <> 19.96
    or (select count(*) from public.gym_payouts where run_id=run and visits=2 and visit_rate=4.99 and amount=9.98 and status='pending' and period_end='2026-01-31') <> 2
    or (select count(*) from public.checkins where payout_run_id=run) <> 4 then raise exception 'Closing wrong: %', to_jsonb(r); end if;
  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,pg_temp.money(3333),0)',admin,'2026-01-01'),'not_the_next_month');

  -- A visit cleared after the month was closed counts in the next one; the second visit of a settled day never does.
  update public.checkins set fraud_status='clear' where id=(select id from keep where name='flagged');
  perform public.set_payout_settings(admin,50,4.5);
  c := public.payout_calculation('2026-02-01', pg_temp.money(100000));
  if (c->>'visits')::int <> 5 or (c->>'visit_rate')::numeric <> 4.5 or (c->>'pool')::numeric <> 500 then raise exception 'February wrong: %', c; end if;
  if (select visit_amount from public.payout_runs where id=run) <> 5 then raise exception 'Settings changed a closed month'; end if;
  perform pg_temp.refused(format('select public.set_payout_settings(%L,101,5)',admin),'invalid_input');
  perform pg_temp.refused(format('select public.set_payout_settings(%L,60,5.005)',admin),'invalid_input');

  -- Paid and back; a month with a paid studio stays closed.
  perform public.set_gym_payout_paid(admin,(select id from public.gym_payouts where run_id=run order by gym_id limit 1),true);
  if (select count(*) from public.gym_payouts where run_id=run and status='paid' and paid_at is not null) <> 1 then raise exception 'Not marked as paid'; end if;
  perform pg_temp.refused(format('select public.set_gym_payout_paid(%L,%L,true)',admin,(select id from public.gym_payouts where run_id=run order by gym_id limit 1)),'payout_not_open');
  perform pg_temp.refused(format('select public.reopen_payout_month(%L,%L)',admin,'2026-01-01'),'already_paid');
  perform public.set_gym_payout_paid(admin,(select id from public.gym_payouts where run_id=run order by gym_id limit 1),false);
  if (select (x->>'paid')::int from jsonb_array_elements(public.payout_overview()->'runs') x) <> 0 then raise exception 'Overview wrong'; end if;
  perform pg_temp.refused(format('select public.reopen_payout_month(%L,%L)',admin,'2025-12-01'),'not_the_latest_month');
  perform public.reopen_payout_month(admin,'2026-01-01');
  if exists(select 1 from public.payout_runs) or exists(select 1 from public.gym_payouts) or exists(select 1 from public.checkins where payout_run_id is not null)
    or public.payout_overview() #>> '{next,month}' <> '2026-01-01' then raise exception 'Reopening left something'; end if;
end $$;

-- A running month is shown but cannot be closed.
do $$ declare m date := date_trunc('month', now() at time zone 'Europe/Zurich')::date; begin
  delete from public.checkins;
  insert into public.memberships(user_id,plan_id,status,stripe_subscription_id,started_at) values ('b3555552-1111-4111-8111-111111111111','b3533333-3333-4333-8333-333333333333','active','sub_sp_1',now());
  if (public.payout_overview() #>> '{next,month}')::date is distinct from m or (public.payout_overview() #>> '{next,complete}')::boolean is distinct from false then raise exception 'Running month wrong: %', public.payout_overview(); end if;
  perform pg_temp.refused(format('select public.close_payout_month(%L,%L,pg_temp.money(100),0)','b3555551-1111-4111-8111-111111111111',m),'month_not_over');
end $$;

-- Neither members nor signed-in admins reach the figures or functions directly.
set local role authenticated;
set local request.jwt.claim.sub='b3555551-1111-4111-8111-111111111111';
do $$ declare q text; begin
  foreach q in array array['select * from public.payout_runs','select * from public.payout_settings','select public.payout_overview()','select public.payout_calculation(''2026-01-01'',''{}'')',
    'select public.set_payout_settings(''b3555551-1111-4111-8111-111111111111'',60,5)','select public.close_payout_month(''b3555551-1111-4111-8111-111111111111'',''2026-01-01'',''{}'',0)'] loop
    begin execute q; raise exception 'Reached: %', q; exception when insufficient_privilege then null; end;
  end loop;
end $$;
rollback;
