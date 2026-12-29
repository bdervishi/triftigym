-- Run only against a disposable test database. All fixtures roll back.
-- Short check-in codes and review access: a short code checks in and out like the QR token; wrong codes are
-- limited; test gyms are invisible and closed to ordinary members; only the server role sets up review access.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regprocedure('public.admin_setup_review_access(text,uuid)') is null then
    raise exception 'Migration 0026_review_access.sql is not applied: function admin_setup_review_access missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('e1111111-1111-4111-8111-111111111111','ra-rita@example.test','{"full_name":"Rita Review"}'),
 ('e2222222-2222-4222-8222-222222222222','ra-max@example.test','{"full_name":"Max Mitglied"}'),
 ('e3333333-3333-4333-8333-333333333333','ra-olga@example.test','{"full_name":"Olga Owner"}');
update public.profiles set role='gym_owner' where id='e3333333-3333-4333-8333-333333333333';
insert into public.gyms(id,owner_id,name,slug,status,city) values
 ('e4111111-1111-4111-8111-111111111111','e3333333-3333-4333-8333-333333333333','RA Studio','ra-studio','approved','Bern');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('e4211111-1111-4111-8111-111111111111','e4111111-1111-4111-8111-111111111111','RA Standort','Marktgasse 1','Bern');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward) values
 ('e4311111-1111-4111-8111-111111111111','RA Plan',79,'CHF',5,60);
insert into public.memberships(user_id,plan_id,status,current_period_end) values
 ('e2222222-2222-4222-8222-222222222222','e4311111-1111-4111-8111-111111111111','active',now() + interval '20 days');

-- Nobody but the server reaches the setup and the review code.
set local role authenticated;
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$ begin
  begin perform public.admin_setup_review_access('ra-max@example.test'); raise exception 'member setup'; exception when insufficient_privilege then null; end;
  begin perform public.admin_remove_review_access('ra-max@example.test'); raise exception 'member remove'; exception when insufficient_privilege then null; end;
  begin perform public.issue_review_checkin_code('e2222222-2222-4222-8222-222222222222', repeat('x', 40), 'R2V3W4X5', now() + interval '2 minutes'); raise exception 'member review code'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local request.jwt.claim.sub='';

-- Setup: test gym with a location, membership without Stripe; a second call reuses everything.
do $$
declare v1 jsonb; v2 jsonb;
begin
  begin perform public.admin_setup_review_access('nobody@example.test'); raise exception 'unknown e-mail'; exception when sqlstate 'P0002' then null; end;
  begin perform public.admin_setup_review_access('ra-olga@example.test'); raise exception 'owner'; exception when sqlstate 'P0001' then null; end;
  v1 := public.admin_setup_review_access(' RA-Rita@example.test ', 'e4311111-1111-4111-8111-111111111111');
  v2 := public.admin_setup_review_access('ra-rita@example.test');
  if not (v1->>'membership_created')::boolean or (v2->>'membership_created')::boolean then raise exception 'membership created once: % %', v1, v2; end if;
  if v1->>'gym_id' <> v2->>'gym_id' or v1->>'membership_id' <> v2->>'membership_id' then raise exception 'setup not reused: % %', v1, v2; end if;
  if not exists (select 1 from public.gyms where id = (v1->>'gym_id')::uuid and is_test and status = 'approved') then raise exception 'test gym'; end if;
  if (select count(*) from public.memberships where user_id = 'e1111111-1111-4111-8111-111111111111' and status = 'active' and stripe_subscription_id is null) <> 1 then raise exception 'membership'; end if;
  if (select membership_id::text from public.review_accounts where user_id = 'e1111111-1111-4111-8111-111111111111') <> v1->>'membership_id' then raise exception 'review account'; end if;
end $$;

-- Ordinary members do not see the test gym; the review account does.
set local role authenticated;
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$ begin
  if exists (select 1 from public.gyms where is_test) then raise exception 'member sees test gym'; end if;
  if exists (select 1 from public.gym_locations l join public.gyms g on g.id = l.gym_id where g.slug = 'gymora-testgym-pruefung') then raise exception 'member sees test location'; end if;
  if not exists (select 1 from public.gyms where id = 'e4111111-1111-4111-8111-111111111111') then raise exception 'member lost real gym'; end if;
  begin perform 1 from public.review_accounts; raise exception 'review accounts readable'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='e1111111-1111-4111-8111-111111111111';
do $$ begin
  if not exists (select 1 from public.gyms where is_test) then raise exception 'reviewer misses test gym'; end if;
  if not exists (select 1 from public.gym_locations l join public.gyms g on g.id = l.gym_id where g.is_test) then raise exception 'reviewer misses test location'; end if;
end $$;

-- The studio issues a QR token with a short code; a malformed short code is refused.
set local request.jwt.claim.sub='e3333333-3333-4333-8333-333333333333';
do $$ begin
  perform public.issue_gym_qr_token('e4211111-1111-4111-8111-111111111111', repeat('a', 43), now() + interval '3 minutes', 'K7P4QX9M');
  begin perform public.issue_gym_qr_token('e4211111-1111-4111-8111-111111111111', repeat('b', 43), now() + interval '3 minutes', 'K7P4QX9O'); raise exception 'bad short code'; exception when sqlstate '22023' then null; end;
end $$;

-- Max checks in and out with the short code, typed in any case and with a hyphen or space.
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$
declare v jsonb; v_id uuid;
begin
  v := public.process_checkin('k7p4-qx9m', gen_random_uuid());
  if v ? 'error' or v->'gym'->>'name' <> 'RA Studio' then raise exception 'short check-in: %', v; end if;
  v_id := (v->'checkin'->>'id')::uuid;
  v := public.complete_checkin(v_id, 'K7P4 QX9M');
  if v ? 'error' or v->>'reason' <> 'session_too_short' then raise exception 'short checkout: %', v; end if;
  if (select status from public.checkins where id = v_id) <> 'checked_out' then raise exception 'not checked out'; end if;
  -- The long token keeps working.
  v := public.process_checkin(repeat('a', 43), gen_random_uuid());
  if v ? 'error' then raise exception 'long token: %', v; end if;
  v := public.complete_checkin((v->'checkin'->>'id')::uuid, repeat('a', 43));
  if v ? 'error' then raise exception 'long checkout: %', v; end if;
end $$;

-- The review code belongs to the test gym: the review account checks in there, Max cannot.
reset role;
set local request.jwt.claim.sub='';
do $$
declare v jsonb;
begin
  begin perform public.issue_review_checkin_code('e2222222-2222-4222-8222-222222222222', repeat('r', 43), 'R2V3W4X5', now() + interval '2 minutes'); raise exception 'non-reviewer code'; exception when sqlstate '42501' then null; end;
  v := public.issue_review_checkin_code('e1111111-1111-4111-8111-111111111111', repeat('r', 43), 'R2V3W4X5', now() + interval '2 minutes');
  if v->>'gym_name' <> 'Gymora Testgym' then raise exception 'review code: %', v; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$
declare v jsonb;
begin
  v := public.process_checkin('R2V3W4X5', gen_random_uuid());
  if v->>'error' <> 'qr_not_valid' then raise exception 'member at test gym: %', v; end if;
  begin perform public.process_checkin(repeat('r', 43), gen_random_uuid()); raise exception 'member long token at test gym'; exception when others then if sqlerrm <> 'qr_not_valid' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='e1111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
  v := public.process_checkin('r2v3w4x5', gen_random_uuid());
  if v ? 'error' or v->'gym'->>'name' <> 'Gymora Testgym' then raise exception 'reviewer check-in: %', v; end if;
  v := public.complete_checkin((v->'checkin'->>'id')::uuid, 'R2V3-W4X5');
  if v ? 'error' or v->>'reason' <> 'session_too_short' then raise exception 'reviewer checkout: %', v; end if;
end $$;

-- Wrong codes are kept and limited: after 10 in 15 minutes even a correct short code waits.
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$
declare v jsonb;
begin
  for i in 1..9 loop
    v := public.process_checkin('ZZZZZZZZ', gen_random_uuid());
    if v->>'error' <> 'qr_not_valid' then raise exception 'wrong code %: %', i, v; end if;
  end loop;
  begin perform public.process_checkin('K7P4QX9M', gen_random_uuid()); raise exception 'limit not applied'; exception when others then if sqlerrm <> 'too_many_attempts' then raise; end if; end;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$ begin
  if (select count(*) from public.checkin_code_failures where user_id = 'e2222222-2222-4222-8222-222222222222') <> 10 then raise exception 'failures not kept'; end if;
  if exists (select 1 from public.checkin_code_failures where user_id = 'e1111111-1111-4111-8111-111111111111') then raise exception 'reviewer counted'; end if;
end $$;

-- Removing review access cancels only the membership it created and hides the test gym again.
do $$
declare v jsonb;
begin
  v := public.admin_remove_review_access('ra-rita@example.test');
  if not (v->>'removed')::boolean then raise exception 'remove: %', v; end if;
  if exists (select 1 from public.memberships where user_id = 'e1111111-1111-4111-8111-111111111111' and status = 'active') then raise exception 'membership still active'; end if;
  if (public.admin_remove_review_access('ra-rita@example.test')->>'removed')::boolean then raise exception 'second remove'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='e1111111-1111-4111-8111-111111111111';
do $$ begin
  if exists (select 1 from public.gyms where is_test) then raise exception 'former reviewer sees test gym'; end if;
end $$;
reset role;
set local request.jwt.claim.sub='';

-- A deleted account loses review access and its failure counter.
do $$ begin
  perform public.admin_setup_review_access('ra-rita@example.test');
  perform public.account_delete_member('e1111111-1111-4111-8111-111111111111', true);
  perform public.account_delete_member('e2222222-2222-4222-8222-222222222222', true);
  if exists (select 1 from public.review_accounts where user_id = 'e1111111-1111-4111-8111-111111111111') then raise exception 'review access kept'; end if;
  if exists (select 1 from public.checkin_code_failures where user_id = 'e2222222-2222-4222-8222-222222222222') then raise exception 'failures kept'; end if;
end $$;

select 'review_access_rollback: ok' as result;
rollback;
