-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0041: a second training opens no review case; other cases can be closed by an administrator only.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('b4111111-1111-4111-8111-111111111111','rc-member@example.test','{}'),
 ('b4122222-2222-4222-8222-222222222222','rc-admin@example.test','{}');
update public.profiles set role = 'platform_admin' where id = 'b4122222-2222-4222-8222-222222222222';
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,minimum_session_minutes) values
 ('b4133333-3333-4333-8333-333333333333','RC Monthly',150,'CHF',5,150,45);
insert into public.gyms(id,name,slug,status) values('b4144444-4444-4444-8444-444444444444','RC Gym','rc-gym','approved');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('b4155555-5555-4555-8555-555555555555','b4144444-4444-4444-8444-444444444444','Nord','Nordstrasse 1','Zürich');
insert into public.gym_qr_tokens(gym_id,location_id,token_hash,valid_until) values
 ('b4144444-4444-4444-8444-444444444444','b4155555-5555-4555-8555-555555555555',extensions.digest(repeat('r',43),'sha256'),now()+interval '3 minutes');
insert into public.memberships(user_id,plan_id,status) values ('b4111111-1111-4111-8111-111111111111','b4133333-3333-4333-8333-333333333333','active');

do $$
declare r jsonb; first_id uuid; second_id uuid; case_id uuid;
begin
  perform set_config('request.jwt.claim.sub', 'b4111111-1111-4111-8111-111111111111', true);
  r := public.process_checkin(repeat('r',43), gen_random_uuid()); first_id := (r #>> '{checkin,id}')::uuid;
  if r #>> '{reward,status}' <> 'pending' then raise exception 'First training must earn: %', r; end if;
  update public.checkins set checked_in_at = now() - interval '60 minutes' where id = first_id;
  r := public.complete_checkin(first_id, repeat('r',43));
  if r ->> 'reward_status' <> 'available' then raise exception 'First training not paid: %', r; end if;

  -- Second training the same day: allowed, no reward, marked on the check-in, no case.
  r := public.process_checkin(repeat('r',43), gen_random_uuid()); second_id := (r #>> '{checkin,id}')::uuid;
  if r #>> '{reward,status}' <> 'not_eligible' then raise exception 'Second training must not earn: %', r; end if;
  update public.checkins set checked_in_at = now() - interval '60 minutes' where id = second_id;
  r := public.complete_checkin(second_id, repeat('r',43));
  if r ->> 'reward_status' <> 'not_eligible' then raise exception 'Second training paid: %', r; end if;
  if (select fraud_status from public.checkins where id = second_id) <> 'flagged' then raise exception 'Second training not marked'; end if;
  if exists (select 1 from public.fraud_events where user_id = 'b4111111-1111-4111-8111-111111111111') then raise exception 'Case for a second training'; end if;
  if (select count(*) from public.rewards where user_id = 'b4111111-1111-4111-8111-111111111111') <> 1 then raise exception 'More than one reward'; end if;

  -- Other cases: an administrator closes them, once.
  insert into public.fraud_events(user_id,checkin_id,type,severity) values ('b4111111-1111-4111-8111-111111111111',second_id,'reward_review','medium') returning id into case_id;
  begin perform public.admin_close_review_case(case_id); raise exception 'Member closed a case';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'b4122222-2222-4222-8222-222222222222', true);
  perform public.admin_close_review_case(case_id);
  perform public.admin_close_review_case(case_id);
  if (select status from public.fraud_events where id = case_id) <> 'resolved' then raise exception 'Case still open'; end if;
  if (select count(*) from public.audit_logs where action = 'review.closed' and entity_id = case_id) <> 1 then raise exception 'Audit entry wrong'; end if;
  begin perform public.admin_close_review_case(gen_random_uuid()); raise exception 'Unknown case accepted';
  exception when no_data_found then null; end;
  if has_function_privilege('anon','public.admin_close_review_case(uuid)','execute') then raise exception 'Open to visitors'; end if;
  raise notice 'review_cases_rollback: ok';
end $$;
rollback;
