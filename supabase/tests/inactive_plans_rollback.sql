-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0037: a plan that is switched off stops new bookings, not the check-ins of its paying members.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('e5111111-1111-4111-8111-111111111111','ip-mia@example.test','{"full_name":"Mia Mitglied"}'),
 ('e5222222-2222-4222-8222-222222222222','ip-ben@example.test','{"full_name":"Ben Beendet"}'),
 ('e5333333-3333-4333-8333-333333333333','ip-olga@example.test','{"full_name":"Olga Owner"}'),
 ('e5444444-4444-4444-8444-444444444444','ip-neu@example.test','{"full_name":"Nina Neu"}');
update public.profiles set role='gym_owner' where id='e5333333-3333-4333-8333-333333333333';
insert into public.gyms(id,owner_id,name,slug,status,city) values
 ('e5411111-1111-4111-8111-111111111111','e5333333-3333-4333-8333-333333333333','IP Studio','ip-studio','approved','Bern');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('e5421111-1111-4111-8111-111111111111','e5411111-1111-4111-8111-111111111111','IP Standort','Marktgasse 1','Bern');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,active) values
 ('e5431111-1111-4111-8111-111111111111','IP Alt',79,'CHF',5,60,false),
 ('e5432222-2222-4222-8222-222222222222','IP Alt ohne Mitglied',79,'CHF',5,60,false);
insert into public.memberships(id,user_id,plan_id,status,current_period_end) values
 ('e5441111-1111-4111-8111-111111111111','e5111111-1111-4111-8111-111111111111','e5431111-1111-4111-8111-111111111111','active',now() + interval '20 days'),
 ('e5442222-2222-4222-8222-222222222222','e5222222-2222-4222-8222-222222222222','e5431111-1111-4111-8111-111111111111','cancelled',now() - interval '2 days');

set local role authenticated;
set local request.jwt.claim.sub='e5333333-3333-4333-8333-333333333333';
do $$ begin perform public.issue_gym_qr_token('e5421111-1111-4111-8111-111111111111', repeat('c', 43), now() + interval '3 minutes', 'K7P4QX9M'); end $$;

-- The paying member checks in with the reward of the plan and sees this plan, but no other one that is switched off.
set local request.jwt.claim.sub='e5111111-1111-4111-8111-111111111111';
do $$ declare v jsonb; begin
  v := public.process_checkin(repeat('c', 43), gen_random_uuid());
  if v->'checkin'->>'status' <> 'checked_in' or (v->'reward'->>'amount')::numeric <> 5 then raise exception 'Check-in on a switched-off plan: %', v; end if;
  if (select array_agg(name) from public.membership_plans where name like 'IP %') is distinct from array['IP Alt'] then raise exception 'Wrong plans visible'; end if;
end $$;

-- Without a running membership nothing changes: no check-in, and the switched-off plan is not offered.
set local request.jwt.claim.sub='e5222222-2222-4222-8222-222222222222';
do $$ begin
  begin perform public.process_checkin(repeat('c', 43), gen_random_uuid()); raise exception 'accepted'; exception when others then
    if sqlerrm <> 'membership_not_active' then raise exception 'Ended membership: %', sqlerrm; end if; end;
end $$;
set local request.jwt.claim.sub='e5444444-4444-4444-8444-444444444444';
do $$ begin
  if exists (select 1 from public.membership_plans where name like 'IP %') then raise exception 'Switched-off plan visible to others'; end if;
end $$;
reset role;

-- A review account keeps its membership when its plan is switched off; no second one is created.
insert into public.membership_plans(name,price,currency,reward_per_visit,max_reward) values ('IP Neu',150,'CHF',5,150);
do $$ declare v jsonb; begin
  v := public.admin_setup_review_access('ip-mia@example.test');
  if (v->>'membership_created')::boolean or v->>'membership_id' <> 'e5441111-1111-4111-8111-111111111111' then raise exception 'Review membership: %', v; end if;
  raise notice 'inactive_plans_rollback: ok';
end $$;
rollback;
