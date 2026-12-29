-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0014: admin-only Stripe price linking and QR rotation with a grace period.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('e1111111-1111-4111-8111-111111111111','sq-admin@example.test','{}'),
 ('e2222222-2222-4222-8222-222222222222','sq-owner@example.test','{}'),
 ('e3333333-3333-4333-8333-333333333333','sq-member@example.test','{}'),
 ('e4444444-4444-4444-8444-444444444444','sq-other-owner@example.test','{}');
update public.profiles set role='platform_admin' where id='e1111111-1111-4111-8111-111111111111';
update public.profiles set role='gym_owner' where id in ('e2222222-2222-4222-8222-222222222222','e4444444-4444-4444-8444-444444444444');
insert into public.membership_plans(id,name,price,currency,reward_per_visit,max_reward) values
 ('f1111111-1111-4111-8111-111111111111','SQ Monthly',150,'CHF',5,150);
insert into public.gyms(id,name,slug,status) values('f2222222-2222-4222-8222-222222222222','SQ Gym','sq-gym','approved');
insert into public.gym_locations(id,gym_id,name,address,city) values('f3333333-3333-4333-8333-333333333333','f2222222-2222-4222-8222-222222222222','Hauptstandort','Teststrasse 1','Zürich');
insert into public.gym_staff(gym_id,user_id,role) values('f2222222-2222-4222-8222-222222222222','e2222222-2222-4222-8222-222222222222','gym_owner');
insert into public.memberships(user_id,plan_id,status) values('e3333333-3333-4333-8333-333333333333','f1111111-1111-4111-8111-111111111111','active');
set local role authenticated;

-- Stripe price linking
set local request.jwt.claim.sub='e3333333-3333-4333-8333-333333333333';
do $$ begin
  begin perform public.admin_link_stripe_price('f1111111-1111-4111-8111-111111111111','price_member123456'); raise exception 'Member linked a price';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='e1111111-1111-4111-8111-111111111111';
do $$ begin
  begin perform public.admin_link_stripe_price('f1111111-1111-4111-8111-111111111111','prod_123456789'); raise exception 'Malformed id accepted';
  exception when sqlstate '22023' then null; end;
  perform public.admin_link_stripe_price('f1111111-1111-4111-8111-111111111111','price_123456789');
  perform public.admin_link_stripe_price('f1111111-1111-4111-8111-111111111111','price_123456789'); -- idempotent
  if (select stripe_price_id from public.membership_plans where id='f1111111-1111-4111-8111-111111111111') <> 'price_123456789' then raise exception 'Price not linked'; end if;
  if (select count(*) from public.audit_logs where action='plan.stripe_linked' and entity_id='f1111111-1111-4111-8111-111111111111') <> 1 then raise exception 'Expected exactly one audit entry'; end if;
  begin perform public.admin_link_stripe_price('f1111111-1111-4111-8111-111111111111','price_987654321'); raise exception 'Linked price was replaced';
  exception when sqlstate '22023' then null; end;
end $$;

-- QR rotation
set local request.jwt.claim.sub='e4444444-4444-4444-8444-444444444444';
do $$ begin
  begin perform public.issue_gym_qr_token('f3333333-3333-4333-8333-333333333333', repeat('o',43), now() + interval '3 minutes'); raise exception 'Foreign owner issued a code';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='e2222222-2222-4222-8222-222222222222';
do $$ begin
  begin perform public.issue_gym_qr_token('f3333333-3333-4333-8333-333333333333', repeat('a',43), now() + interval '10 minutes'); raise exception 'Overlong validity accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.issue_gym_qr_token('f3333333-3333-4333-8333-333333333333', 'short', now() + interval '3 minutes'); raise exception 'Short token accepted';
  exception when sqlstate '22023' then null; end;
  perform public.issue_gym_qr_token('f3333333-3333-4333-8333-333333333333', repeat('a',43), now() + interval '3 minutes');
  perform public.issue_gym_qr_token('f3333333-3333-4333-8333-333333333333', repeat('b',43), now() + interval '3 minutes');
  if (select count(*) from public.gym_qr_tokens where location_id='f3333333-3333-4333-8333-333333333333' and revoked_at is null and valid_until > now()) <> 2 then
    raise exception 'Previous code must stay valid during the grace period';
  end if;
  if (select valid_until from public.gym_qr_tokens where token_hash = extensions.digest(repeat('a',43),'sha256')) > now() + interval '60 seconds' then
    raise exception 'Previous code must expire within 60 seconds';
  end if;
end $$;

-- The member can still check in with the code scanned just before the rotation.
set local request.jwt.claim.sub='e3333333-3333-4333-8333-333333333333';
do $$ declare r jsonb; begin
  r := public.process_checkin(repeat('a',43), gen_random_uuid());
  if r->'gym'->>'name' <> 'SQ Gym' then raise exception 'Check-in with rotated code failed: %', r; end if;
end $$;
rollback;
