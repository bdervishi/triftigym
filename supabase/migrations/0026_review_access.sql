-- Short check-in codes and review access for Google Play and the App Store.
-- 1) Next to the rotating QR code every location shows an 8-character code (e.g. K7P4-QX9M) that rotates with it.
--    Members type it in the app; the long QR token keeps working. Wrong short codes count per member: after
--    10 wrong codes in 15 minutes the member waits, so codes cannot be guessed.
-- 2) Test gyms (gyms.is_test) are visible only to review accounts and platform admins, and only they can check in there.
-- 3) admin_setup_review_access / admin_remove_review_access (SQL editor, service role) set up a review account:
--    test gym with one location, a membership without Stripe, and the current test-gym code in the member's app.
-- Re-runnable.

alter table public.gym_qr_tokens add column if not exists short_code_hash bytea;
create index if not exists gym_qr_tokens_short_code on public.gym_qr_tokens(short_code_hash) where short_code_hash is not null;
alter table public.gyms add column if not exists is_test boolean not null default false;

create table if not exists public.review_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  -- The membership created for the review (null when the account already had one); cancelled on removal.
  membership_id uuid references public.memberships(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.review_accounts enable row level security;
revoke all on public.review_accounts from public, anon, authenticated;

create table if not exists public.checkin_code_failures (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists checkin_code_failures_user on public.checkin_code_failures(user_id, created_at);
alter table public.checkin_code_failures enable row level security;
revoke all on public.checkin_code_failures from public, anon, authenticated;

-- Alphabet without 0, 1, I and O: 32 characters, 8 places.
create or replace function public.normalise_gym_code(p_code text)
returns text language sql immutable set search_path = public as $$
  select case when v ~ '^[2-9A-HJ-NP-Z]{8}$' then v end
  from (select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g')) as v) s;
$$;

create or replace function public.can_see_test_gyms()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (select 1 from public.review_accounts where user_id = auth.uid());
$$;
revoke all on function public.can_see_test_gyms() from public;
grant execute on function public.can_see_test_gyms() to anon, authenticated, service_role;

drop policy if exists gyms_public_select on public.gyms;
create policy gyms_public_select on public.gyms for select
  using ((status = 'approved' and (not is_test or public.can_see_test_gyms())) or public.can_manage_gym(id));
drop policy if exists locations_public_select on public.gym_locations;
create policy locations_public_select on public.gym_locations for select
  using ((active and exists (select 1 from public.gyms g where g.id = gym_id and g.status = 'approved' and (not g.is_test or public.can_see_test_gyms())))
         or public.can_manage_gym(gym_id));

-- Same rotation as before (0014), now with an optional short code.
drop function if exists public.issue_gym_qr_token(uuid, text, timestamptz);
create or replace function public.issue_gym_qr_token(p_location_id uuid, p_plain_token text, p_valid_until timestamptz, p_short_code text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_gym_id uuid; v_token_id uuid; v_short text := public.normalise_gym_code(p_short_code);
begin
  select gym_id into v_gym_id from public.gym_locations where id = p_location_id;
  if v_gym_id is null or not public.can_manage_gym(v_gym_id) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_plain_token is null or char_length(p_plain_token) < 32 or p_valid_until is null
     or p_valid_until <= now() or p_valid_until > now() + interval '5 minutes'
     or (p_short_code is not null and v_short is null) then
    raise exception 'invalid_dynamic_qr' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('gym_qr:' || p_location_id::text));
  update public.gym_qr_tokens set valid_until = least(valid_until, now() + interval '60 seconds')
    where location_id = p_location_id and revoked_at is null and valid_until > now();
  insert into public.gym_qr_tokens (gym_id, location_id, token_hash, short_code_hash, valid_until)
    values (v_gym_id, p_location_id, digest(p_plain_token, 'sha256'), case when v_short is not null then digest(v_short, 'sha256') end, p_valid_until)
    returning id into v_token_id;
  return v_token_id;
end;
$$;
revoke all on function public.issue_gym_qr_token(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.issue_gym_qr_token(uuid, text, timestamptz, text) to authenticated;

-- Code for the review account: the server (service role) issues it for the first active test-gym location.
create or replace function public.issue_review_checkin_code(p_user uuid, p_plain_token text, p_short_code text, p_valid_until timestamptz)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_loc record; v_short text := public.normalise_gym_code(p_short_code);
begin
  if not exists (select 1 from public.review_accounts where user_id = p_user) then raise exception 'not_reviewer' using errcode = '42501'; end if;
  select l.id, l.gym_id, l.name as location_name, g.name as gym_name into v_loc
    from public.gym_locations l join public.gyms g on g.id = l.gym_id
    where g.is_test and g.status = 'approved' and l.active order by l.created_at limit 1;
  if not found then raise exception 'test_gym_missing' using errcode = 'P0002'; end if;
  if v_short is null or p_plain_token is null or char_length(p_plain_token) < 32 or p_valid_until is null
     or p_valid_until <= now() or p_valid_until > now() + interval '5 minutes' then
    raise exception 'invalid_dynamic_qr' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('gym_qr:' || v_loc.id::text));
  update public.gym_qr_tokens set valid_until = least(valid_until, now() + interval '60 seconds')
    where location_id = v_loc.id and revoked_at is null and valid_until > now();
  insert into public.gym_qr_tokens (gym_id, location_id, token_hash, short_code_hash, valid_until)
    values (v_loc.gym_id, v_loc.id, digest(p_plain_token, 'sha256'), digest(v_short, 'sha256'), p_valid_until);
  return jsonb_build_object('gym_name', v_loc.gym_name, 'location_name', v_loc.location_name);
end;
$$;
revoke all on function public.issue_review_checkin_code(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.issue_review_checkin_code(uuid, text, text, timestamptz) to service_role;

create or replace function public.process_checkin(
  p_qr_token text,
  p_idempotency_key uuid,
  p_device_latitude numeric default null,
  p_device_longitude numeric default null
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_open public.checkins;
  v_qr record;
  v_membership record;
  v_reward public.rewards;
  v_existing_reward boolean;
  v_day date := (now() at time zone 'Europe/Zurich')::date;
  v_month_total numeric;
  v_amount numeric;
  v_fraud public.fraud_status := 'clear'::public.fraud_status;
  v_short text := public.normalise_gym_code(p_qr_token);
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  if v_short is null and char_length(coalesce(p_qr_token, '')) < 16 then raise exception 'invalid_qr_token'; end if;

  select * into v_checkin from public.checkins where idempotency_key = p_idempotency_key and user_id = v_user_id;
  if found then
    select r.* into v_reward from public.rewards r where r.checkin_id = v_checkin.id;
    return jsonb_build_object('checkin', jsonb_build_object('id', v_checkin.id, 'checkedInAt', v_checkin.checked_in_at, 'status', v_checkin.status), 'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = v_checkin.gym_id), 'reward', jsonb_build_object('amount', coalesce(v_reward.amount, 0), 'currency', coalesce(v_reward.currency, 'CHF'), 'status', coalesce(v_reward.status::text, 'not_eligible')), 'idempotent', true);
  end if;

  if v_short is not null then
    if (select count(*) from public.checkin_code_failures where user_id = v_user_id and created_at > now() - interval '15 minutes') >= 10 then
      raise exception 'too_many_attempts';
    end if;
    select q.gym_id, q.location_id, g.name as gym_name into v_qr
    from public.gym_qr_tokens q
    join public.gyms g on g.id = q.gym_id
    join public.gym_locations l on l.id = q.location_id and l.active
    where q.short_code_hash = digest(v_short, 'sha256')
      and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now()
      and g.status = 'approved' and (not g.is_test or public.can_see_test_gyms())
    order by q.valid_until desc limit 1;
    if not found then
      -- Returned, not raised, so the failed attempt is kept for the limit.
      delete from public.checkin_code_failures where user_id = v_user_id and created_at < now() - interval '1 day';
      insert into public.checkin_code_failures (user_id) values (v_user_id);
      return jsonb_build_object('error', 'qr_not_valid');
    end if;
  else
    select q.gym_id, q.location_id, g.name as gym_name into v_qr
    from public.gym_qr_tokens q
    join public.gyms g on g.id = q.gym_id
    join public.gym_locations l on l.id = q.location_id and l.active
    where q.token_hash = digest(p_qr_token, 'sha256')
      and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now()
      and g.status = 'approved' and (not g.is_test or public.can_see_test_gyms());
    if not found then raise exception 'qr_not_valid'; end if;
  end if;

  select m.id as membership_id, p.id as plan_id, p.reward_per_visit, p.currency, p.max_reward, p.price, p.minimum_session_minutes
  into v_membership from public.memberships m join public.membership_plans p on p.id = m.plan_id
  where m.user_id = v_user_id and m.status in ('active', 'trialing') and p.active and (m.current_period_end is null or m.current_period_end > now())
  order by m.started_at desc limit 1;
  if not found then raise exception 'membership_not_active'; end if;

  -- Forgotten check-ins expire first and release their day; a running one blocks a second check-in.
  perform public.expire_stale_checkins(v_user_id);
  select * into v_open from public.checkins where user_id = v_user_id and status = 'checked_in' order by checked_in_at desc limit 1;
  if found then raise exception 'checkin_already_open'; end if;

  select exists(select 1 from public.rewards where user_id = v_user_id and reward_date = v_day and status in ('pending', 'available', 'held')) into v_existing_reward;
  if v_existing_reward then v_fraud := 'flagged'; end if;
  select coalesce(sum(amount), 0) into v_month_total from public.rewards
  where user_id = v_user_id and currency = v_membership.currency
    and reward_date >= date_trunc('month', v_day)::date
    and reward_date < (date_trunc('month', v_day) + interval '1 month')::date
    and status in ('pending', 'available', 'held');
  v_amount := greatest(0, least(v_membership.reward_per_visit, least(v_membership.max_reward, v_membership.price) - v_month_total));

  insert into public.checkins (idempotency_key, user_id, gym_id, location_id, device_latitude, device_longitude, fraud_status, minimum_session_minutes)
  values (p_idempotency_key, v_user_id, v_qr.gym_id, v_qr.location_id, p_device_latitude, p_device_longitude, v_fraud, v_membership.minimum_session_minutes)
  returning * into v_checkin;

  if v_existing_reward then
    insert into public.fraud_events (user_id, checkin_id, type, severity, metadata)
    values (v_user_id, v_checkin.id, 'duplicate_daily_reward', 'medium', jsonb_build_object('rule', 'max_daily_reward'));
  elsif v_amount > 0 then
    insert into public.rewards (user_id, checkin_id, reward_date, amount, currency, status)
    values (v_user_id, v_checkin.id, v_day, v_amount, v_membership.currency, 'pending') returning * into v_reward;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_user_id, 'checkin.created', 'checkin', v_checkin.id, jsonb_build_object('gym_id', v_qr.gym_id, 'idempotency_key', p_idempotency_key, 'short_code', v_short is not null));
  return jsonb_build_object('checkin', jsonb_build_object('id', v_checkin.id, 'checkedInAt', v_checkin.checked_in_at, 'status', v_checkin.status), 'gym', jsonb_build_object('id', v_qr.gym_id, 'name', v_qr.gym_name), 'reward', jsonb_build_object('amount', coalesce(v_reward.amount, 0), 'currency', coalesce(v_reward.currency, v_membership.currency), 'status', coalesce(v_reward.status::text, 'not_eligible')));
end;
$$;
revoke all on function public.process_checkin(text, uuid, numeric, numeric) from public, anon;
grant execute on function public.process_checkin(text, uuid, numeric, numeric) to authenticated;

create or replace function public.complete_checkin(p_checkin_id uuid, p_qr_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_reward public.rewards;
  v_wallet_id uuid;
  v_qr_location uuid;
  v_short text := public.normalise_gym_code(p_qr_token);
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select * into v_checkin from public.checkins where id = p_checkin_id and user_id = v_user_id for update;
  if not found then raise exception 'checkin_not_found'; end if;
  if v_checkin.checked_out_at is not null then
    return jsonb_build_object('checkin_id', v_checkin.id, 'status', v_checkin.status, 'reward_status', coalesce((select status::text from public.rewards where checkin_id = v_checkin.id), 'not_eligible'), 'idempotent', true);
  end if;
  if v_checkin.status <> 'checked_in' then raise exception 'checkin_not_open'; end if;

  -- Too old to prove anything: expire it (no QR needed, nothing is paid out).
  if v_checkin.checked_in_at < now() - interval '5 hours' then
    perform public.expire_stale_checkins(v_user_id);
    return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'cancelled', 'reason', 'session_expired');
  end if;

  if v_short is not null then
    if (select count(*) from public.checkin_code_failures where user_id = v_user_id and created_at > now() - interval '15 minutes') >= 10 then
      raise exception 'too_many_attempts';
    end if;
    select q.location_id into v_qr_location
    from public.gym_qr_tokens q join public.gyms g on g.id = q.gym_id
    where q.short_code_hash = digest(v_short, 'sha256')
      and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now() and g.status = 'approved'
    order by (q.location_id = v_checkin.location_id) desc, q.valid_until desc limit 1;
    if not found then
      delete from public.checkin_code_failures where user_id = v_user_id and created_at < now() - interval '1 day';
      insert into public.checkin_code_failures (user_id) values (v_user_id);
      return jsonb_build_object('error', 'qr_not_valid');
    end if;
  else
    if p_qr_token is null or char_length(p_qr_token) < 16 then raise exception 'invalid_qr_token'; end if;
    select q.location_id into v_qr_location
    from public.gym_qr_tokens q join public.gyms g on g.id = q.gym_id
    where q.token_hash = digest(p_qr_token, 'sha256')
      and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now() and g.status = 'approved';
    if not found then raise exception 'qr_not_valid'; end if;
  end if;
  if v_qr_location <> v_checkin.location_id then raise exception 'qr_wrong_location'; end if;

  update public.checkins set checked_out_at = now(), status = 'checked_out' where id = v_checkin.id returning * into v_checkin;
  select r.* into v_reward from public.rewards r where r.checkin_id = v_checkin.id for update;
  if not found then return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'not_eligible', 'duration_minutes', v_checkin.duration_minutes); end if;

  if v_checkin.fraud_status in ('flagged', 'blocked', 'review') then
    update public.rewards set status = 'held' where id = v_reward.id;
    insert into public.fraud_events (user_id, checkin_id, type, severity, metadata) values (v_user_id, v_checkin.id, 'reward_review', 'medium', jsonb_build_object('duration_minutes', v_checkin.duration_minutes));
    return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'held', 'duration_minutes', v_checkin.duration_minutes);
  end if;
  if coalesce(v_checkin.duration_minutes, 0) < coalesce(v_checkin.minimum_session_minutes, 45) then
    update public.rewards set status = 'cancelled' where id = v_reward.id;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata) values (v_user_id, 'reward.cancelled', 'reward', v_reward.id, jsonb_build_object('checkin_id', v_checkin.id, 'reason', 'session_too_short', 'duration_minutes', v_checkin.duration_minutes, 'minimum_minutes', v_checkin.minimum_session_minutes));
    return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'cancelled', 'reason', 'session_too_short', 'duration_minutes', v_checkin.duration_minutes, 'minimum_minutes', v_checkin.minimum_session_minutes);
  end if;

  insert into public.wallet_accounts (user_id, currency) values (v_user_id, v_reward.currency) on conflict (user_id, currency) do nothing;
  select id into v_wallet_id from public.wallet_accounts where user_id = v_user_id and currency = v_reward.currency;
  update public.rewards set status = 'available' where id = v_reward.id returning * into v_reward;
  insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
  values (v_wallet_id, 'reward', v_reward.amount, v_reward.currency, 'available', 'reward', v_reward.id, 'Validated gym visit reward');
  insert into public.gamification_stats (user_id, current_streak, longest_streak, total_workouts) values (v_user_id, 1, 1, 1)
  on conflict (user_id) do update set total_workouts = public.gamification_stats.total_workouts + 1, updated_at = now();
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata) values (v_user_id, 'reward.issued', 'reward', v_reward.id, jsonb_build_object('checkin_id', v_checkin.id, 'amount', v_reward.amount));
  return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'available', 'amount', v_reward.amount, 'currency', v_reward.currency, 'duration_minutes', v_checkin.duration_minutes);
end;
$$;
revoke all on function public.complete_checkin(uuid, text) from public, anon;
grant execute on function public.complete_checkin(uuid, text) to authenticated;

-- Set up a review account. Run in the Supabase SQL editor after the account has registered and confirmed its e-mail:
--   select public.admin_setup_review_access('pruefer@example.ch');
create or replace function public.admin_setup_review_access(p_email text, p_plan_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user public.profiles;
  v_gym_id uuid;
  v_location_id uuid;
  v_plan_id uuid;
  v_membership_id uuid;
  v_created uuid;
begin
  select * into v_user from public.profiles where lower(email) = lower(trim(p_email)) for update;
  if not found or v_user.deleted_at is not null then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  if v_user.role <> 'member' then raise exception 'role_not_supported' using errcode = 'P0001'; end if;

  select id into v_gym_id from public.gyms where is_test order by created_at limit 1;
  if v_gym_id is null then
    insert into public.gyms (name, slug, description, city, country_code, status, is_test)
    values ('Gymora Testgym', 'gymora-testgym-pruefung', 'Nur für die App-Prüfung. Für Mitglieder nicht sichtbar.', 'Zürich', 'CH', 'approved', true)
    returning id into v_gym_id;
  end if;
  update public.gyms set status = 'approved' where id = v_gym_id and status <> 'approved';
  select id into v_location_id from public.gym_locations where gym_id = v_gym_id and active order by created_at limit 1;
  if v_location_id is null then
    insert into public.gym_locations (gym_id, name, address, city, country_code)
    values (v_gym_id, 'Testgym', 'Keine Adresse (Test-Gym)', 'Zürich', 'CH') returning id into v_location_id;
  end if;

  select m.id into v_membership_id from public.memberships m join public.membership_plans p on p.id = m.plan_id
    where m.user_id = v_user.id and m.status in ('active', 'trialing') and p.active and (m.current_period_end is null or m.current_period_end > now())
    order by m.started_at desc limit 1;
  if v_membership_id is null then
    select id into v_plan_id from public.membership_plans
      where active and (p_plan_id is null or id = p_plan_id) order by price, created_at limit 1;
    if v_plan_id is null then raise exception 'no_active_plan' using errcode = 'P0002'; end if;
    insert into public.memberships (user_id, plan_id, status, current_period_start, current_period_end)
    values (v_user.id, v_plan_id, 'active', now(), now() + interval '1 year') returning id into v_created;
    v_membership_id := v_created;
  end if;

  insert into public.review_accounts (user_id, membership_id) values (v_user.id, v_created)
    on conflict (user_id) do update set membership_id = coalesce(public.review_accounts.membership_id, excluded.membership_id);
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (null, 'review_access.granted', 'profile', v_user.id, jsonb_build_object('gym_id', v_gym_id, 'membership_id', v_membership_id, 'membership_created', v_created is not null));
  return jsonb_build_object('user_id', v_user.id, 'gym_id', v_gym_id, 'location_id', v_location_id, 'membership_id', v_membership_id, 'membership_created', v_created is not null);
end;
$$;
revoke all on function public.admin_setup_review_access(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_setup_review_access(text, uuid) to service_role;

create or replace function public.admin_remove_review_access(p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user_id uuid; v_review public.review_accounts;
begin
  select id into v_user_id from public.profiles where lower(email) = lower(trim(p_email));
  if v_user_id is null then raise exception 'member_not_found' using errcode = 'P0002'; end if;
  delete from public.review_accounts where user_id = v_user_id returning * into v_review;
  if not found then return jsonb_build_object('removed', false); end if;
  update public.memberships set status = 'cancelled', cancelled_at = now(), current_period_end = least(coalesce(current_period_end, now()), now())
    where id = v_review.membership_id and stripe_subscription_id is null and status in ('active', 'trialing');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (null, 'review_access.removed', 'profile', v_user_id, jsonb_build_object('membership_id', v_review.membership_id));
  return jsonb_build_object('removed', true, 'membership_cancelled', v_review.membership_id is not null);
end;
$$;
revoke all on function public.admin_remove_review_access(text) from public, anon, authenticated;
grant execute on function public.admin_remove_review_access(text) to service_role;

-- A deleted account loses review access and its failed-code counter (account_delete_member sets deleted_at).
create or replace function public.forget_review_data_on_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.review_accounts where user_id = new.id;
  delete from public.checkin_code_failures where user_id = new.id;
  return new;
end;
$$;
revoke all on function public.forget_review_data_on_delete() from public, anon, authenticated;
drop trigger if exists profiles_forget_review_data on public.profiles;
create trigger profiles_forget_review_data after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null) execute function public.forget_review_data_on_delete();
