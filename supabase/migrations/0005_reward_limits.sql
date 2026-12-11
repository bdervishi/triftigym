-- Snapshot session rules at check-in and serialize per-member reward decisions.
-- Pending/held rewards reserve monthly budget; all business dates use Zurich time.
alter table public.checkins add column minimum_session_minutes integer not null default 45 check (minimum_session_minutes between 0 and 1440);

create or replace function public.process_checkin(
  p_qr_token text,
  p_idempotency_key uuid,
  p_device_latitude numeric default null,
  p_device_longitude numeric default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_qr record;
  v_membership record;
  v_reward public.rewards;
  v_existing_reward boolean;
  v_day date := (now() at time zone 'Europe/Zurich')::date;
  v_month_total numeric;
  v_amount numeric;
  v_fraud public.fraud_status := 'clear';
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

create or replace function public.complete_checkin(p_checkin_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_reward public.rewards;
  v_minimum_minutes integer;
  v_wallet_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select * into v_checkin from public.checkins where id = p_checkin_id and user_id = v_user_id for update;
  if not found then raise exception 'checkin_not_found'; end if;
  if v_checkin.checked_out_at is not null then return jsonb_build_object('checkin_id', v_checkin.id, 'status', v_checkin.status, 'idempotent', true); end if;

  update public.checkins set checked_out_at = now(), status = 'checked_out' where id = v_checkin.id returning * into v_checkin;
  select r.* into v_reward from public.rewards r where r.checkin_id = v_checkin.id for update;
  if not found then return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'not_eligible'); end if;
  v_minimum_minutes := v_checkin.minimum_session_minutes;

  if v_checkin.fraud_status in ('flagged', 'blocked', 'review') or coalesce(v_checkin.duration_minutes, 0) < coalesce(v_minimum_minutes, 45) then
    update public.rewards set status = 'held' where id = v_reward.id;
    insert into public.fraud_events (user_id, checkin_id, type, severity, metadata) values (v_user_id, v_checkin.id, case when v_checkin.fraud_status <> 'clear' then 'reward_review' else 'session_too_short' end, 'medium', jsonb_build_object('duration_minutes', v_checkin.duration_minutes));
    return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'held');
  end if;

  insert into public.wallet_accounts (user_id, currency) values (v_user_id, v_reward.currency) on conflict (user_id, currency) do nothing;
  select id into v_wallet_id from public.wallet_accounts where user_id = v_user_id and currency = v_reward.currency;
  update public.rewards set status = 'available' where id = v_reward.id returning * into v_reward;
  insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
  values (v_wallet_id, 'reward', v_reward.amount, v_reward.currency, 'available', 'reward', v_reward.id, 'Validated gym visit reward');
  -- Streak calculation is intentionally deferred until date-aware aggregation exists.
  insert into public.gamification_stats (user_id, current_streak, longest_streak, total_workouts) values (v_user_id, 1, 1, 1)
  on conflict (user_id) do update set total_workouts = public.gamification_stats.total_workouts + 1, updated_at = now();
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata) values (v_user_id, 'reward.issued', 'reward', v_reward.id, jsonb_build_object('checkin_id', v_checkin.id, 'amount', v_reward.amount));
  return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'available', 'amount', v_reward.amount, 'currency', v_reward.currency);
end;
$$;
