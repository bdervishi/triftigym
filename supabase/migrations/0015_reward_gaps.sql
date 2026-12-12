-- Closes three reward gaps:
-- 1) A check-in that is never ended used to keep its reward "pending" forever, blocking the
--    member's day and monthly budget. Open check-ins now expire after 5 hours without reward.
-- 2) Checkout needed no proof of presence. It now requires the current QR code of the same
--    location; the old complete_checkin(uuid) without a code is removed.
-- 3) A too-short session put its reward on "held", which blocked the day and created a review
--    case. Such rewards are now cancelled, so a later valid session that day still counts.
-- A member can also no longer open a second check-in while one is running.

create or replace function public.expire_stale_checkins(p_user_id uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  with expired as (
    update public.checkins set status = 'cancelled'::public.checkin_status
    where status = 'checked_in' and checked_out_at is null
      and checked_in_at < now() - interval '5 hours'
      and (p_user_id is null or user_id = p_user_id)
    returning id, user_id
  ), cancelled as (
    update public.rewards r set status = 'cancelled'::public.reward_status
    from expired e where r.checkin_id = e.id and r.status = 'pending'
    returning r.id
  ), logged as (
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    select e.user_id, 'checkin.expired', 'checkin', e.id, jsonb_build_object('max_hours', 5) from expired e
    returning 1
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;
-- Internal and for scheduled cleanup (service role / pg_cron); members trigger it through their own check-ins.
revoke all on function public.expire_stale_checkins(uuid) from public, anon, authenticated;
grant execute on function public.expire_stale_checkins(uuid) to service_role;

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
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  if char_length(p_qr_token) < 16 then raise exception 'invalid_qr_token'; end if;

  select * into v_checkin from public.checkins where idempotency_key = p_idempotency_key and user_id = v_user_id;
  if found then
    select r.* into v_reward from public.rewards r where r.checkin_id = v_checkin.id;
    return jsonb_build_object('checkin', jsonb_build_object('id', v_checkin.id, 'checkedInAt', v_checkin.checked_in_at, 'status', v_checkin.status), 'gym', (select jsonb_build_object('id', g.id, 'name', g.name) from public.gyms g where g.id = v_checkin.gym_id), 'reward', jsonb_build_object('amount', coalesce(v_reward.amount, 0), 'currency', coalesce(v_reward.currency, 'CHF'), 'status', coalesce(v_reward.status::text, 'not_eligible')), 'idempotent', true);
  end if;

  select q.gym_id, q.location_id, g.name as gym_name into v_qr
  from public.gym_qr_tokens q
  join public.gyms g on g.id = q.gym_id
  join public.gym_locations l on l.id = q.location_id and l.active
  where q.token_hash = digest(p_qr_token, 'sha256')
    and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now()
    and g.status = 'approved';
  if not found then raise exception 'qr_not_valid'; end if;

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
  values (v_user_id, 'checkin.created', 'checkin', v_checkin.id, jsonb_build_object('gym_id', v_qr.gym_id, 'idempotency_key', p_idempotency_key));
  return jsonb_build_object('checkin', jsonb_build_object('id', v_checkin.id, 'checkedInAt', v_checkin.checked_in_at, 'status', v_checkin.status), 'gym', jsonb_build_object('id', v_qr.gym_id, 'name', v_qr.gym_name), 'reward', jsonb_build_object('amount', coalesce(v_reward.amount, 0), 'currency', coalesce(v_reward.currency, v_membership.currency), 'status', coalesce(v_reward.status::text, 'not_eligible')));
end;
$$;

-- Checkout now needs the current QR code of the check-in's location.
drop function if exists public.complete_checkin(uuid);
create or replace function public.complete_checkin(p_checkin_id uuid, p_qr_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_reward public.rewards;
  v_wallet_id uuid;
  v_qr_location uuid;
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

  if p_qr_token is null or char_length(p_qr_token) < 16 then raise exception 'invalid_qr_token'; end if;
  select q.location_id into v_qr_location
  from public.gym_qr_tokens q join public.gyms g on g.id = q.gym_id
  where q.token_hash = digest(p_qr_token, 'sha256')
    and q.revoked_at is null and q.valid_from <= now() and q.valid_until > now() and g.status = 'approved';
  if not found then raise exception 'qr_not_valid'; end if;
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
