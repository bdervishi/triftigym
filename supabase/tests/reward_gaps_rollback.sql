-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0015: QR-verified checkout, cancelled short sessions, expiry of forgotten check-ins.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('91111111-1111-4111-8111-111111111111','rg-member@example.test','{}'),
 ('92222222-2222-4222-8222-222222222222','rg-forgetful@example.test','{}');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward,minimum_session_minutes) values
 ('93333333-3333-4333-8333-333333333333','RG Monthly',150,'CHF',5,150,45);
insert into public.gyms(id,name,slug,status) values('94444444-4444-4444-8444-444444444444','RG Gym','rg-gym','approved');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('95555555-5555-4555-8555-555555555555','94444444-4444-4444-8444-444444444444','Nord','Nordstrasse 1','Zürich'),
 ('96666666-6666-4666-8666-666666666666','94444444-4444-4444-8444-444444444444','Süd','Südstrasse 1','Zürich');
insert into public.gym_qr_tokens(gym_id,location_id,token_hash,valid_until) values
 ('94444444-4444-4444-8444-444444444444','95555555-5555-4555-8555-555555555555',extensions.digest(repeat('n',43),'sha256'),now()+interval '3 minutes'),
 ('94444444-4444-4444-8444-444444444444','96666666-6666-4666-8666-666666666666',extensions.digest(repeat('s',43),'sha256'),now()+interval '3 minutes');
insert into public.memberships(user_id,plan_id,status) values
 ('91111111-1111-4111-8111-111111111111','93333333-3333-4333-8333-333333333333','active'),
 ('92222222-2222-4222-8222-222222222222','93333333-3333-4333-8333-333333333333','active');
-- IDs are passed between steps as transaction-local settings (no temp tables: not visible in every SQL client).

do $$ begin
  if to_regprocedure('public.complete_checkin(uuid)') is not null then raise exception 'Checkout without QR code must no longer exist'; end if;
  if has_function_privilege('authenticated', 'public.expire_stale_checkins(uuid)', 'execute') then raise exception 'Members must not run the global expiry'; end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='91111111-1111-4111-8111-111111111111';
-- First session: check in at Nord, a second check-in is refused while it runs.
do $$ declare r jsonb; begin
  r := public.process_checkin(repeat('n',43), gen_random_uuid());
  perform set_config('rg.first', ((r->'checkin'->>'id')::uuid)::text, true);
  if r->'reward'->>'status' <> 'pending' then raise exception 'Expected pending reward: %', r; end if;
  begin perform public.process_checkin(repeat('n',43), gen_random_uuid()); raise exception 'Second open check-in allowed';
  exception when raise_exception then if sqlerrm <> 'checkin_already_open' then raise; end if; end;
end $$;
-- Checkout needs the current code of the same location.
do $$ declare v uuid := current_setting('rg.first')::uuid; begin
  begin perform public.complete_checkin(v, repeat('x',43)); raise exception 'Unknown code accepted';
  exception when raise_exception then if sqlerrm <> 'qr_not_valid' then raise; end if; end;
  begin perform public.complete_checkin(v, repeat('s',43)); raise exception 'Code of another location accepted';
  exception when raise_exception then if sqlerrm <> 'qr_wrong_location' then raise; end if; end;
  if (select status from public.checkins where id=v) <> 'checked_in' then raise exception 'Failed checkout must not end the session'; end if;
end $$;

-- 10 minutes in: too short. The reward is cancelled, no review case, and the day stays open.
reset role;
update public.checkins set checked_in_at = now() - interval '10 minutes' where id = current_setting('rg.first')::uuid;
set local role authenticated;
do $$ declare r jsonb; v uuid := current_setting('rg.first')::uuid; begin
  r := public.complete_checkin(v, repeat('n',43));
  if r->>'reward_status' <> 'cancelled' or r->>'reason' <> 'session_too_short' then raise exception 'Expected cancelled short session: %', r; end if;
  if (select status from public.rewards where checkin_id=v) <> 'cancelled' then raise exception 'Short-session reward not cancelled'; end if;
  if exists(select 1 from public.fraud_events where checkin_id=v) then raise exception 'Short session must not create a review case'; end if;
  r := public.complete_checkin(v, repeat('n',43));
  if (r->>'idempotent')::boolean is not true then raise exception 'Repeated checkout must be idempotent: %', r; end if;
end $$;

-- Second session the same day: gets a fresh reward (not flagged) and pays out after 60 minutes.
do $$ declare r jsonb; begin
  r := public.process_checkin(repeat('n',43), gen_random_uuid());
  perform set_config('rg.second', ((r->'checkin'->>'id')::uuid)::text, true);
  if r->'reward'->>'status' <> 'pending' then raise exception 'Later valid session must still earn: %', r; end if;
end $$;
reset role;
update public.checkins set checked_in_at = now() - interval '60 minutes' where id = current_setting('rg.second')::uuid;
set local role authenticated;
do $$ declare r jsonb; v uuid := current_setting('rg.second')::uuid; begin
  r := public.complete_checkin(v, repeat('n',43));
  if r->>'reward_status' <> 'available' or (r->>'amount')::numeric <> 5 then raise exception 'Expected paid reward: %', r; end if;
  if (select count(*) from public.wallet_transactions where reference_id = (select id from public.rewards where checkin_id=v)) <> 1 then raise exception 'Missing ledger entry'; end if;
end $$;

-- Forgotten check-in: after 5 hours it expires without reward and frees the day.
set local request.jwt.claim.sub='92222222-2222-4222-8222-222222222222';
do $$ declare r jsonb; begin
  r := public.process_checkin(repeat('n',43), gen_random_uuid());
  perform set_config('rg.forgotten', ((r->'checkin'->>'id')::uuid)::text, true);
end $$;
reset role;
update public.checkins set checked_in_at = now() - interval '6 hours' where id = current_setting('rg.forgotten')::uuid;
set local role authenticated;
do $$ declare r jsonb; v uuid := current_setting('rg.forgotten')::uuid; begin
  r := public.process_checkin(repeat('n',43), gen_random_uuid());
  if r->'reward'->>'status' <> 'pending' then raise exception 'New check-in after a forgotten one must earn again: %', r; end if;
  if (select status from public.checkins where id=v) <> 'cancelled' then raise exception 'Forgotten check-in not expired'; end if;
  if (select status from public.rewards where checkin_id=v) <> 'cancelled' then raise exception 'Forgotten reward not cancelled'; end if;
  begin perform public.complete_checkin(v, repeat('n',43)); raise exception 'Expired check-in could be completed';
  exception when raise_exception then if sqlerrm <> 'checkin_not_open' then raise; end if; end;
end $$;
-- Checking out a stale session directly also expires it, without a code.
reset role;
update public.checkins set checked_in_at = now() - interval '6 hours' where user_id = '92222222-2222-4222-8222-222222222222' and status = 'checked_in';
set local role authenticated;
do $$ declare r jsonb; v uuid := (select id from public.checkins where user_id = '92222222-2222-4222-8222-222222222222' and status = 'checked_in'); begin
  r := public.complete_checkin(v, null);
  if r->>'reason' <> 'session_expired' then raise exception 'Expected expiry on late checkout: %', r; end if;
  if (select status from public.checkins where id=v) <> 'cancelled' then raise exception 'Late checkout did not expire the session'; end if;
end $$;
rollback;
