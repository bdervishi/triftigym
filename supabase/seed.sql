-- Development-only demo data. Never run against a production project.
-- Password for the named demo accounts: DemoPass123!
create temporary table demo_users (id uuid primary key, email text not null, full_name text not null, app_role public.app_role not null) on commit drop;
insert into demo_users values
  ('00000000-0000-0000-0000-000000000001', 'admin@demo.trifti.local', 'Taylor Admin', 'platform_admin'),
  ('00000000-0000-0000-0000-000000000010', 'owner@demo.trifti.local', 'Jamie Owner', 'gym_owner'),
  ('00000000-0000-0000-0000-000000000011', 'manager@demo.trifti.local', 'Robin Manager', 'gym_manager');
insert into demo_users
select ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, format('member-%s@demo.trifti.local', lpad(i::text, 2, '0')), format('Demo Member %s', i), 'member'::public.app_role
from generate_series(1, 50) as i;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, crypt('DemoPass123!', gen_salt('bf')), now(), jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')), jsonb_build_object('full_name', full_name), now(), now()
from demo_users on conflict (id) do nothing;
insert into auth.identities (id, user_id, identity_data, provider, provider_id, created_at, updated_at)
select gen_random_uuid(), id, jsonb_build_object('sub', id::text, 'email', email), 'email', id::text, now(), now()
from demo_users on conflict (provider_id, provider) do nothing;
update public.profiles p set role = d.app_role from demo_users d where p.id = d.id;

insert into public.membership_plans (id, name, description, price, currency, reward_per_visit, max_reward, max_daily_reward, minimum_session_minutes, reward_rules, active)
values
  ('a0bce1a3-8080-4d6a-a6d0-f45ff642a780', 'Trifti Monthly', 'The flexible membership that pays you back.', 150, 'CHF', 5, 150, 1, 45, '{"off_peak_enabled":false}'::jsonb, true),
  ('a0bce1a3-8080-4d6a-a6d0-f45ff642a781', 'Trifti Flex', 'A lower-entry membership for occasional training.', 99, 'CHF', 3, 99, 1, 45, '{}'::jsonb, true),
  ('a0bce1a3-8080-4d6a-a6d0-f45ff642a782', 'Trifti Plus', 'Premium access for high-frequency training.', 189, 'CHF', 6, 189, 1, 45, '{}'::jsonb, true)
on conflict (id) do update set name = excluded.name, price = excluded.price, reward_per_visit = excluded.reward_per_visit, max_reward = excluded.max_reward;

insert into public.gyms (id, owner_id, name, slug, description, address, city, postal_code, latitude, longitude, status)
values
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a701', '00000000-0000-0000-0000-000000000010', 'Urban Athletics', 'urban-athletics', 'Thoughtful strength and recovery under one roof.', 'Badenerstrasse 50', 'Zürich', '8004', 47.376500, 8.527100, 'approved'),
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a702', '00000000-0000-0000-0000-000000000010', 'FORM Studio', 'form-studio', 'A studio for focused movement and classes.', 'Kanzleistrasse 32', 'Zürich', '8004', 47.379200, 8.528900, 'approved'),
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a703', '00000000-0000-0000-0000-000000000010', 'Atlas Club', 'atlas-club', 'All-day access to strength and cardio.', 'Hohlstrasse 12', 'Zürich', '8004', 47.381900, 8.519800, 'approved'),
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a704', '00000000-0000-0000-0000-000000000010', 'Meadow Movement', 'meadow-movement', 'Movement, yoga and recovery.', 'Bäckerstrasse 8', 'Zürich', '8004', 47.374400, 8.530400, 'approved'),
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a705', '00000000-0000-0000-0000-000000000010', 'Pulse Works', 'pulse-works', 'Functional training close to the lake.', 'Seefeldstrasse 75', 'Zürich', '8008', 47.360800, 8.554000, 'under_review')
on conflict (id) do update set status = excluded.status, description = excluded.description;
insert into public.gym_locations (id, gym_id, name, address, city, latitude, longitude, opening_hours)
select ('c0bce1a3-8080-4d6a-a6d0-' || lpad((700 + row_number() over ())::text, 12, '0'))::uuid, id, name || ' · Main location', address, city, latitude, longitude, '{"mon-fri":"06:00-22:00","sat-sun":"08:00-20:00"}'::jsonb from public.gyms
on conflict (id) do nothing;
insert into public.gym_staff (gym_id, user_id, role) values
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a701', '00000000-0000-0000-0000-000000000010', 'gym_owner'),
  ('b0bce1a3-8080-4d6a-a6d0-f45ff642a701', '00000000-0000-0000-0000-000000000011', 'gym_manager')
on conflict (gym_id, user_id) do nothing;

insert into public.memberships (id, user_id, plan_id, status, started_at, current_period_start, current_period_end)
select gen_random_uuid(), id, 'a0bce1a3-8080-4d6a-a6d0-f45ff642a780', 'active', now() - interval '4 months', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month'
from demo_users where app_role = 'member'
on conflict do nothing;

-- 50 members with a little more than two weeks of validated visits.
insert into public.checkins (idempotency_key, user_id, gym_id, location_id, checked_in_at, checked_out_at, status, fraud_status)
select gen_random_uuid(), u.id, g.id, l.id, date_trunc('day', now()) - (d.day_offset || ' days')::interval + interval '18 hours', date_trunc('day', now()) - (d.day_offset || ' days')::interval + interval '19 hours 12 minutes', 'checked_out', 'clear'
from demo_users u
cross join generate_series(1, 14) as d(day_offset)
cross join lateral (select id from public.gyms where status = 'approved' order by id offset ((d.day_offset + substr(u.id::text, 1, 1)::int) % 4) limit 1) g
cross join lateral (select id from public.gym_locations where gym_id = g.id limit 1) l
where u.app_role = 'member';
insert into public.rewards (user_id, checkin_id, reward_date, amount, currency, status)
select c.user_id, c.id, c.checked_in_at::date, 5, 'CHF', 'available' from public.checkins c where c.user_id in (select id from demo_users where app_role = 'member')
on conflict (checkin_id) do nothing;
insert into public.wallet_accounts (user_id, currency) select id, 'CHF' from demo_users where app_role = 'member' on conflict do nothing;
insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
select a.id, 'reward', r.amount, r.currency, 'available', 'reward', r.id, 'Seeded validated gym visit reward'
from public.rewards r join public.wallet_accounts a on a.user_id = r.user_id and a.currency = r.currency
on conflict (reference_type, reference_id, type) do nothing;
insert into public.notifications (user_id, type, title, message)
select id, 'reward_earned', 'Your reward is available', 'You earned CHF 5 for showing up.' from demo_users where app_role = 'member';
insert into public.fraud_events (user_id, type, severity, status, metadata)
select id, 'unusual_checkin_pattern', 'medium', 'open', '{"source":"seed"}'::jsonb from demo_users where email in ('member-03@demo.trifti.local', 'member-17@demo.trifti.local', 'member-42@demo.trifti.local');
insert into public.gym_payouts (gym_id, period_start, period_end, gross_member_revenue, rewards_amount, platform_fee, amount, currency, status)
select id, date_trunc('month', now())::date, (date_trunc('month', now()) + interval '1 month - 1 day')::date, 42500, 6250, 5100, 31150, 'CHF', 'available' from public.gyms where slug = 'urban-athletics'
on conflict do nothing;

-- The token below is intentionally short-lived and only useful in local development.
insert into public.gym_qr_tokens (gym_id, location_id, token_hash, valid_until)
select g.id, l.id, digest('demo-urban-athletics-rotating-token', 'sha256'), now() + interval '10 minutes'
from public.gyms g join public.gym_locations l on l.gym_id = g.id where g.slug = 'urban-athletics'
on conflict (token_hash) do update set valid_until = excluded.valid_until, revoked_at = null;
