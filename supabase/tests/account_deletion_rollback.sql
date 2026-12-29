-- Run only against a disposable test database. All fixtures roll back.
-- Account deletion: only the server role may call it; an open balance lapses only when confirmed; personal data
-- goes, the bookkeeping stays without name, e-mail or location; studio owners cannot delete themselves; other
-- members are untouched; a second call changes nothing.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regprocedure('public.account_delete_member(uuid,boolean)') is null then
    raise exception 'Migration 0025_account_deletion.sql is not applied: function account_delete_member missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('d1111111-1111-4111-8111-111111111111','ad-mia@example.test','{"full_name":"Mia Muster"}'),
 ('d2222222-2222-4222-8222-222222222222','ad-ben@example.test','{"full_name":"Ben Beispiel"}'),
 ('d3333333-3333-4333-8333-333333333333','ad-olga@example.test','{"full_name":"Olga Owner"}');
update public.profiles set role='gym_owner' where id='d3333333-3333-4333-8333-333333333333';
insert into public.gyms(id,name,slug,status,city) values ('d4111111-1111-4111-8111-111111111111','AD Studio','ad-studio','approved','Bern');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('d4211111-1111-4111-8111-111111111111','d4111111-1111-4111-8111-111111111111','AD Standort','Marktgasse 1','Bern');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward) values
 ('d4311111-1111-4111-8111-111111111111','AD Plan',79,'CHF',5,60);
insert into public.memberships(user_id,plan_id,status,stripe_subscription_id,current_period_end) values
 ('d1111111-1111-4111-8111-111111111111','d4311111-1111-4111-8111-111111111111','active','sub_ad_mia','2027-01-10 00:00+00'),
 ('d2222222-2222-4222-8222-222222222222','d4311111-1111-4111-8111-111111111111','active','sub_ad_ben','2027-01-12 00:00+00');
insert into public.checkins(id,idempotency_key,user_id,gym_id,location_id,checked_in_at,checked_out_at,status,device_latitude,device_longitude) values
 ('d5000001-0000-4000-8000-000000000001',gen_random_uuid(),'d1111111-1111-4111-8111-111111111111','d4111111-1111-4111-8111-111111111111','d4211111-1111-4111-8111-111111111111','2026-12-01 17:00+00','2026-12-01 18:00+00','checked_out',46.948,7.447),
 ('d5000002-0000-4000-8000-000000000002',gen_random_uuid(),'d1111111-1111-4111-8111-111111111111','d4111111-1111-4111-8111-111111111111','d4211111-1111-4111-8111-111111111111','2026-12-02 17:00+00','2026-12-02 18:00+00','checked_out',null,null),
 ('d5000003-0000-4000-8000-000000000003',gen_random_uuid(),'d1111111-1111-4111-8111-111111111111','d4111111-1111-4111-8111-111111111111','d4211111-1111-4111-8111-111111111111',now() - interval '20 minutes',null,'checked_in',46.948,7.447),
 ('d5000004-0000-4000-8000-000000000004',gen_random_uuid(),'d2222222-2222-4222-8222-222222222222','d4111111-1111-4111-8111-111111111111','d4211111-1111-4111-8111-111111111111','2026-12-01 17:00+00','2026-12-01 18:00+00','checked_out',46.948,7.447);
insert into public.rewards(id,user_id,checkin_id,reward_date,amount,status) values
 ('d6000001-0000-4000-8000-000000000001','d1111111-1111-4111-8111-111111111111','d5000001-0000-4000-8000-000000000001','2026-12-01',5,'available'),
 ('d6000002-0000-4000-8000-000000000002','d1111111-1111-4111-8111-111111111111','d5000002-0000-4000-8000-000000000002','2026-12-02',5,'pending'),
 ('d6000003-0000-4000-8000-000000000003','d2222222-2222-4222-8222-222222222222','d5000004-0000-4000-8000-000000000004','2026-12-01',5,'available');
insert into public.wallet_accounts(id,user_id,currency) values
 ('d7000001-0000-4000-8000-000000000001','d1111111-1111-4111-8111-111111111111','CHF'),
 ('d7000002-0000-4000-8000-000000000002','d2222222-2222-4222-8222-222222222222','CHF');
insert into public.wallet_transactions(wallet_id,type,amount,currency,status,reference_type,reference_id,description) values
 ('d7000001-0000-4000-8000-000000000001','reward',5,'CHF','available','reward','d6000001-0000-4000-8000-000000000001','Validated gym visit reward'),
 ('d7000002-0000-4000-8000-000000000002','reward',5,'CHF','available','reward','d6000003-0000-4000-8000-000000000003','Validated gym visit reward');
insert into public.notifications(user_id,type,title,message) values
 ('d1111111-1111-4111-8111-111111111111','info','Hallo','Willkommen'),
 ('d2222222-2222-4222-8222-222222222222','info','Hallo','Willkommen');
insert into public.gamification_stats(user_id,total_workouts) values ('d1111111-1111-4111-8111-111111111111',2);
insert into public.fraud_events(user_id,checkin_id,type,severity) values ('d1111111-1111-4111-8111-111111111111','d5000001-0000-4000-8000-000000000001','fast_repeat','low');
insert into public.gym_staff(gym_id,user_id,role) values ('d4111111-1111-4111-8111-111111111111','d1111111-1111-4111-8111-111111111111','gym_manager');
insert into public.pose_consents(user_id,version) values ('d1111111-1111-4111-8111-111111111111','2026-12-01');
insert into public.pose_sessions(user_id,gym_id,device_name,exercise,status,reps,started_at,last_update_at,ended_at) values
 ('d1111111-1111-4111-8111-111111111111','d4111111-1111-4111-8111-111111111111','Rack 1','squat','ended',10,'2026-12-01 17:05+00','2026-12-01 17:09+00','2026-12-01 17:10+00');
insert into public.health_export_consents(user_id,version) values ('d1111111-1111-4111-8111-111111111111','2026-12-18');
insert into public.strava_connections(user_id,athlete_id,scope,token_ciphertext,expires_at,consent_version,connected_at) values
 ('d1111111-1111-4111-8111-111111111111',5151,'activity:write','v1.secret','2026-12-20 00:00+00','2026-12-18','2026-12-05 00:00+00');

-- Neither anonymous callers nor members reach the functions, not even for their own account.
set local role anon;
do $$ begin
  begin perform public.account_deletion_status('d1111111-1111-4111-8111-111111111111'); raise exception 'anon status'; exception when insufficient_privilege then null; end;
  begin perform public.account_delete_member('d1111111-1111-4111-8111-111111111111', true); raise exception 'anon delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='d1111111-1111-4111-8111-111111111111';
do $$ begin
  begin perform public.account_delete_member('d1111111-1111-4111-8111-111111111111', true); raise exception 'member called delete directly'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- The server calls with the service key: no member session.
set local request.jwt.claim.sub='';
set local role service_role;
do $$
declare v jsonb; n int;
begin
  -- Before: what the member is shown.
  v := public.account_deletion_status('d1111111-1111-4111-8111-111111111111');
  if v->>'role' <> 'member' or (v->>'deleted')::boolean or not (v->>'open_training')::boolean then raise exception 'status flags %', v; end if;
  if v->'balances' <> '[{"currency":"CHF","amount":5.00}]'::jsonb then raise exception 'status balance %', v->'balances'; end if;
  if v#>>'{membership,stripe_subscription_id}' <> 'sub_ad_mia' then raise exception 'status membership %', v->'membership'; end if;

  -- An open balance is not deleted without confirmation, and nothing changes.
  begin
    perform public.account_delete_member('d1111111-1111-4111-8111-111111111111', false);
    raise exception 'deleted without forfeit confirmation';
  exception when others then
    if sqlerrm <> 'forfeit_not_confirmed' then raise; end if;
  end;
  if (select deleted_at from public.profiles where id='d1111111-1111-4111-8111-111111111111') is not null then raise exception 'changed without confirmation'; end if;

  -- Studio owners are removed by an administrator.
  begin
    perform public.account_delete_member('d3333333-3333-4333-8333-333333333333', true);
    raise exception 'owner deleted';
  exception when others then
    if sqlerrm <> 'role_not_supported' then raise; end if;
  end;

  v := public.account_delete_member('d1111111-1111-4111-8111-111111111111', true);
  if not (v->>'deleted')::boolean or (v->>'already')::boolean or v->'forfeited' <> '[{"currency":"CHF","amount":5.00}]'::jsonb then raise exception 'result %', v; end if;

  -- Personal data is gone.
  if exists (select 1 from public.profiles where id='d1111111-1111-4111-8111-111111111111'
             and (email <> 'deleted-d1111111-1111-4111-8111-111111111111@deleted.invalid' or full_name is not null or deleted_at is null)) then
    raise exception 'profile not scrubbed';
  end if;
  if exists (select 1 from public.checkins where user_id='d1111111-1111-4111-8111-111111111111' and (device_latitude is not null or device_longitude is not null)) then raise exception 'location kept'; end if;
  select (select count(*) from public.notifications where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.gamification_stats where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.fraud_events where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.gym_staff where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.pose_consents where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.pose_sessions where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.health_export_consents where user_id='d1111111-1111-4111-8111-111111111111')
       + (select count(*) from public.strava_connections where user_id='d1111111-1111-4111-8111-111111111111')
    into n;
  if n <> 0 then raise exception 'personal rows left: %', n; end if;

  -- Bookkeeping stays: membership, check-ins, rewards, ledger with the counter-entry.
  if (select count(*) from public.memberships where user_id='d1111111-1111-4111-8111-111111111111' and stripe_subscription_id='sub_ad_mia') <> 1 then raise exception 'membership gone'; end if;
  if (select count(*) from public.checkins where user_id='d1111111-1111-4111-8111-111111111111') <> 3 then raise exception 'checkins gone'; end if;
  if (select status from public.checkins where id='d5000003-0000-4000-8000-000000000003') <> 'cancelled' then raise exception 'open training not ended'; end if;
  if (select status from public.rewards where id='d6000001-0000-4000-8000-000000000001') <> 'available' then raise exception 'credited reward changed'; end if;
  if (select status from public.rewards where id='d6000002-0000-4000-8000-000000000002') <> 'cancelled' then raise exception 'pending reward not cancelled'; end if;
  if (select sum(amount) from public.wallet_transactions where wallet_id='d7000001-0000-4000-8000-000000000001' and status='available') <> 0 then raise exception 'balance not zero'; end if;
  if not exists (select 1 from public.wallet_transactions where wallet_id='d7000001-0000-4000-8000-000000000001' and type='adjustment' and amount=-5 and reference_type='account_deletion') then raise exception 'no counter-entry'; end if;
  if not exists (select 1 from public.audit_logs where action='account.deleted' and entity_id='d1111111-1111-4111-8111-111111111111'
                 and metadata->>'had_membership' = 'true' and metadata->'forfeited' = '[{"currency":"CHF","amount":5.00}]'::jsonb) then raise exception 'no audit entry'; end if;

  -- After: shown as deleted with nothing left; a second call changes nothing.
  v := public.account_deletion_status('d1111111-1111-4111-8111-111111111111');
  if not (v->>'deleted')::boolean or v->'balances' <> '[]'::jsonb or (v->>'open_training')::boolean then raise exception 'status after %', v; end if;
  v := public.account_delete_member('d1111111-1111-4111-8111-111111111111', true);
  if not (v->>'already')::boolean then raise exception 'second call %', v; end if;
  if (select count(*) from public.wallet_transactions where wallet_id='d7000001-0000-4000-8000-000000000001' and type='adjustment') <> 1 then raise exception 'second counter-entry'; end if;

  -- Ben is untouched.
  if (select email from public.profiles where id='d2222222-2222-4222-8222-222222222222') <> 'ad-ben@example.test' then raise exception 'ben profile changed'; end if;
  if (select device_latitude from public.checkins where id='d5000004-0000-4000-8000-000000000004') is null then raise exception 'ben location changed'; end if;
  if (select count(*) from public.notifications where user_id='d2222222-2222-4222-8222-222222222222') <> 1 then raise exception 'ben notification gone'; end if;
  if (select sum(amount) from public.wallet_transactions where wallet_id='d7000002-0000-4000-8000-000000000002') <> 5 then raise exception 'ben balance changed'; end if;
  if (select count(*) from public.memberships where user_id='d2222222-2222-4222-8222-222222222222') <> 1 then raise exception 'ben membership changed'; end if;
end $$;
reset role;

select 'account_deletion_rollback: ok' as result;
rollback;
