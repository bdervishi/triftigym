-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0039: the timer expires forgotten check-ins and deletes used-up codes. pg_net is replaced by a stand-in.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
create schema if not exists net;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 1000)
  returns bigint language sql as $$ select 1::bigint $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c3911111-1111-4111-8111-111111111111','su-mia@example.test','{"full_name":"Mia"}'),
 ('c3922222-2222-4222-8222-222222222222','su-tom@example.test','{"full_name":"Tom"}');
insert into public.gyms(id,name,slug,city,country_code,status) values ('c3933333-3333-4333-8333-333333333333','SU Gym','su-gym','Zürich','CH','approved');
insert into public.gym_locations(id,gym_id,name,address,city,country_code) values ('c3944444-4444-4444-8444-444444444444','c3933333-3333-4333-8333-333333333333','Mitte','Weg 1','Zürich','CH');
insert into public.checkins(id,idempotency_key,user_id,gym_id,location_id,checked_in_at) values
 ('c3955555-5555-4555-8555-555555555551',gen_random_uuid(),'c3911111-1111-4111-8111-111111111111','c3933333-3333-4333-8333-333333333333','c3944444-4444-4444-8444-444444444444',now()-interval '6 hours'),
 ('c3955555-5555-4555-8555-555555555552',gen_random_uuid(),'c3922222-2222-4222-8222-222222222222','c3933333-3333-4333-8333-333333333333','c3944444-4444-4444-8444-444444444444',now()-interval '4 hours');
insert into public.rewards(user_id,checkin_id,reward_date,amount,currency,status) values
 ('c3911111-1111-4111-8111-111111111111','c3955555-5555-4555-8555-555555555551',current_date,5,'CHF','pending'),
 ('c3922222-2222-4222-8222-222222222222','c3955555-5555-4555-8555-555555555552',current_date,5,'CHF','pending');
insert into public.gym_qr_tokens(gym_id,location_id,token_hash,valid_from,valid_until) values
 ('c3933333-3333-4333-8333-333333333333','c3944444-4444-4444-8444-444444444444','\x3901',now()-interval '3 days',now()-interval '2 days'),
 ('c3933333-3333-4333-8333-333333333333','c3944444-4444-4444-8444-444444444444','\x3902',now()-interval '2 hours',now()-interval '1 hour'),
 ('c3933333-3333-4333-8333-333333333333','c3944444-4444-4444-8444-444444444444','\x3903',now(),now()+interval '3 minutes');
insert into public.app_timer(app_url) values ('https://www.example.ch');

do $$ begin
  if public.run_app_timer() <> 2 then raise exception 'Calls missing'; end if;
  if (select array_agg(status::text order by id) from public.checkins where id::text like 'c3955555%') <> array['cancelled','checked_in'] then raise exception 'Wrong check-ins expired'; end if;
  if (select array_agg(r.status::text order by r.checkin_id) from public.rewards r where r.checkin_id::text like 'c3955555%') <> array['cancelled','pending'] then raise exception 'Wrong rewards released'; end if;
  if (select array_agg(encode(token_hash,'hex') order by token_hash) from public.gym_qr_tokens where location_id='c3944444-4444-4444-8444-444444444444') <> array['3902','3903'] then raise exception 'Wrong codes deleted'; end if;
  if has_function_privilege('authenticated','public.tidy_studio_data()','execute') or has_function_privilege('service_role','public.run_app_timer()','execute') then raise exception 'Wrong permissions'; end if;
end $$;

-- A failure while tidying never stops the calls.
create or replace function public.tidy_studio_data() returns jsonb language plpgsql as $$ begin raise exception 'broken'; end $$;
do $$ begin
  if public.run_app_timer() <> 2 then raise exception 'Calls stopped'; end if;
  raise notice 'studio_upkeep_rollback: ok';
end $$;
rollback;
