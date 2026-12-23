-- Switching a plan off only stops new bookings. Members who already have it keep paying, so they keep checking in,
-- keep their reward rules and still see the name and price of their own plan.
-- 1) process_checkin: as in 0026, without the condition that the plan is active.
-- 2) admin_setup_review_access: as in 0026; a running membership counts even when its plan is switched off.
-- 3) Members may read the plan of their own memberships.
-- Re-runnable.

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
  where m.user_id = v_user_id and m.status in ('active', 'trialing') and (m.current_period_end is null or m.current_period_end > now())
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
    where m.user_id = v_user.id and m.status in ('active', 'trialing') and (m.current_period_end is null or m.current_period_end > now())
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

drop policy if exists plans_read_own on public.membership_plans;
create policy plans_read_own on public.membership_plans for select to authenticated
  using (exists (select 1 from public.memberships m where m.plan_id = membership_plans.id and m.user_id = auth.uid()));
