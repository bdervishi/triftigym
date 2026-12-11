-- RLS is the primary tenant boundary. Server endpoints authenticate before invoking these functions.
create function public.is_platform_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'platform_admin');
$$;

create function public.can_manage_gym(p_gym_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.gym_staff where gym_id = p_gym_id and user_id = auth.uid()
  ) or exists (
    select 1 from public.gyms where id = p_gym_id and owner_id = auth.uid()
  );
$$;

create function public.prevent_sensitive_profile_changes() returns trigger language plpgsql as $$
begin
  if auth.uid() = old.id and (new.role is distinct from old.role or new.email is distinct from old.email) then
    raise exception 'Role and email changes must be performed through the secure account flow';
  end if;
  return new;
end;
$$;
create trigger profiles_protect_sensitive_fields before update on public.profiles for each row execute function public.prevent_sensitive_profile_changes();

alter table public.profiles enable row level security;
alter table public.gyms enable row level security;
alter table public.gym_locations enable row level security;
alter table public.gym_staff enable row level security;
alter table public.membership_plans enable row level security;
alter table public.memberships enable row level security;
alter table public.gym_qr_tokens enable row level security;
alter table public.checkins enable row level security;
alter table public.rewards enable row level security;
alter table public.wallet_accounts enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.stripe_events enable row level security;
alter table public.gym_payouts enable row level security;
alter table public.fraud_events enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.gamification_stats enable row level security;

create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_platform_admin());
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_platform_admin()) with check (id = auth.uid() or public.is_platform_admin());

create policy gyms_public_select on public.gyms for select using (status = 'approved' or public.can_manage_gym(id));
create policy gyms_admin_insert on public.gyms for insert with check (public.is_platform_admin());
create policy gyms_manage on public.gyms for update using (public.can_manage_gym(id)) with check (public.can_manage_gym(id));

create policy locations_public_select on public.gym_locations for select using (active and exists (select 1 from public.gyms where id = gym_id and status = 'approved') or public.can_manage_gym(gym_id));
create policy locations_manage on public.gym_locations for all using (public.can_manage_gym(gym_id)) with check (public.can_manage_gym(gym_id));

create policy gym_staff_select on public.gym_staff for select using (user_id = auth.uid() or public.can_manage_gym(gym_id));
create policy gym_staff_manage on public.gym_staff for all using (public.can_manage_gym(gym_id)) with check (public.can_manage_gym(gym_id));

create policy plans_read_active on public.membership_plans for select using (active or public.is_platform_admin());
create policy plans_admin_manage on public.membership_plans for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy memberships_select on public.memberships for select using (user_id = auth.uid() or public.is_platform_admin());
create policy memberships_admin_manage on public.memberships for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy qr_tokens_manage on public.gym_qr_tokens for all using (public.can_manage_gym(gym_id)) with check (public.can_manage_gym(gym_id));

create policy checkins_select on public.checkins for select using (user_id = auth.uid() or public.can_manage_gym(gym_id) or public.is_platform_admin());
create policy rewards_select on public.rewards for select using (user_id = auth.uid() or public.is_platform_admin());
create policy wallets_select on public.wallet_accounts for select using (user_id = auth.uid() or public.is_platform_admin());
create policy wallet_transactions_select on public.wallet_transactions for select using (exists (select 1 from public.wallet_accounts a where a.id = wallet_id and (a.user_id = auth.uid() or public.is_platform_admin())));
create policy stripe_events_admin_select on public.stripe_events for select using (public.is_platform_admin());
create policy payouts_select on public.gym_payouts for select using (public.can_manage_gym(gym_id));
create policy fraud_events_admin_select on public.fraud_events for select using (public.is_platform_admin());
create policy notifications_select on public.notifications for select using (user_id = auth.uid() or public.is_platform_admin());
create policy notifications_update on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy audit_logs_admin_select on public.audit_logs for select using (public.is_platform_admin());
create policy gamification_select on public.gamification_stats for select using (user_id = auth.uid() or public.is_platform_admin());

-- No client INSERT policy exists for money, rewards, check-ins, audit logs, payouts, or Stripe events.

create function public.process_checkin(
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
  v_fraud public.fraud_status := 'clear';
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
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

  select m.id as membership_id, p.id as plan_id, p.reward_per_visit, p.currency
  into v_membership from public.memberships m join public.membership_plans p on p.id = m.plan_id
  where m.user_id = v_user_id and m.status in ('active', 'trialing') and p.active
  order by m.started_at desc limit 1;
  if not found then raise exception 'membership_not_active'; end if;

  select exists(select 1 from public.rewards where user_id = v_user_id and reward_date = current_date and status in ('pending', 'available', 'held')) into v_existing_reward;
  if v_existing_reward then v_fraud := 'flagged'; end if;

  insert into public.checkins (idempotency_key, user_id, gym_id, location_id, device_latitude, device_longitude, fraud_status)
  values (p_idempotency_key, v_user_id, v_qr.gym_id, v_qr.location_id, p_device_latitude, p_device_longitude, v_fraud)
  returning * into v_checkin;

  if v_existing_reward then
    insert into public.fraud_events (user_id, checkin_id, type, severity, metadata)
    values (v_user_id, v_checkin.id, 'duplicate_daily_reward', 'medium', jsonb_build_object('rule', 'max_daily_reward'));
  else
    insert into public.rewards (user_id, checkin_id, reward_date, amount, currency, status)
    values (v_user_id, v_checkin.id, current_date, v_membership.reward_per_visit, v_membership.currency, 'pending') returning * into v_reward;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_user_id, 'checkin.created', 'checkin', v_checkin.id, jsonb_build_object('gym_id', v_qr.gym_id, 'idempotency_key', p_idempotency_key));
  return jsonb_build_object('checkin', jsonb_build_object('id', v_checkin.id, 'checkedInAt', v_checkin.checked_in_at, 'status', v_checkin.status), 'gym', jsonb_build_object('id', v_qr.gym_id, 'name', v_qr.gym_name), 'reward', jsonb_build_object('amount', coalesce(v_reward.amount, 0), 'currency', coalesce(v_reward.currency, v_membership.currency), 'status', coalesce(v_reward.status::text, 'not_eligible')));
end;
$$;

create function public.complete_checkin(p_checkin_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_checkin public.checkins;
  v_reward public.rewards;
  v_minimum_minutes integer;
  v_wallet_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  select * into v_checkin from public.checkins where id = p_checkin_id and user_id = v_user_id for update;
  if not found then raise exception 'checkin_not_found'; end if;
  if v_checkin.checked_out_at is not null then return jsonb_build_object('checkin_id', v_checkin.id, 'status', v_checkin.status, 'idempotent', true); end if;

  update public.checkins set checked_out_at = now(), status = 'checked_out' where id = v_checkin.id returning * into v_checkin;
  select r.* into v_reward from public.rewards r where r.checkin_id = v_checkin.id for update;
  if not found then return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'not_eligible'); end if;
  select p.minimum_session_minutes into v_minimum_minutes from public.memberships m join public.membership_plans p on p.id = m.plan_id where m.user_id = v_user_id and m.status in ('active', 'trialing') order by m.started_at desc limit 1;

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
  insert into public.gamification_stats (user_id, current_streak, longest_streak, total_workouts) values (v_user_id, 1, 1, 1)
  on conflict (user_id) do update set current_streak = public.gamification_stats.current_streak + 1, longest_streak = greatest(public.gamification_stats.longest_streak, public.gamification_stats.current_streak + 1), total_workouts = public.gamification_stats.total_workouts + 1, updated_at = now();
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata) values (v_user_id, 'reward.issued', 'reward', v_reward.id, jsonb_build_object('checkin_id', v_checkin.id, 'amount', v_reward.amount));
  return jsonb_build_object('checkin_id', v_checkin.id, 'reward_status', 'available', 'amount', v_reward.amount, 'currency', v_reward.currency);
end;
$$;

create function public.issue_gym_qr_token(p_location_id uuid, p_plain_token text, p_valid_until timestamptz) returns uuid language plpgsql security definer set search_path = public as $$
declare v_gym_id uuid; v_token_id uuid;
begin
  select gym_id into v_gym_id from public.gym_locations where id = p_location_id;
  if v_gym_id is null or not public.can_manage_gym(v_gym_id) then raise exception 'not_authorized'; end if;
  if char_length(p_plain_token) < 32 or p_valid_until > now() + interval '5 minutes' then raise exception 'invalid_dynamic_qr'; end if;
  update public.gym_qr_tokens set revoked_at = now() where location_id = p_location_id and revoked_at is null;
  insert into public.gym_qr_tokens (gym_id, location_id, token_hash, valid_until) values (v_gym_id, p_location_id, digest(p_plain_token, 'sha256'), p_valid_until) returning id into v_token_id;
  return v_token_id;
end;
$$;

create function public.sync_stripe_subscription(p_event_id text, p_subscription jsonb) returns void language plpgsql security definer set search_path = public as $$
declare v_user_id uuid := nullif(p_subscription -> 'metadata' ->> 'user_id', '')::uuid; v_plan_id uuid := nullif(p_subscription -> 'metadata' ->> 'plan_id', '')::uuid; v_status public.membership_status;
begin
  if v_user_id is null or v_plan_id is null then return; end if;
  v_status := case p_subscription ->> 'status' when 'active' then 'active' when 'trialing' then 'trialing' when 'past_due' then 'past_due' when 'paused' then 'paused' when 'canceled' then 'cancelled' else 'expired' end;
  insert into public.memberships (user_id, plan_id, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end, cancelled_at)
  values (v_user_id, v_plan_id, p_subscription ->> 'customer', p_subscription ->> 'id', v_status, to_timestamp((p_subscription ->> 'current_period_start')::bigint), to_timestamp((p_subscription ->> 'current_period_end')::bigint), case when v_status = 'cancelled' then now() else null end)
  on conflict (stripe_subscription_id) do update set status = excluded.status, current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end, cancelled_at = excluded.cancelled_at;
end;
$$;

create function public.mark_failed_invoice(p_event_id text, p_invoice jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.memberships set status = 'past_due' where stripe_subscription_id = p_invoice ->> 'subscription';
end;
$$;

grant execute on function public.process_checkin(text, uuid, numeric, numeric) to authenticated;
grant execute on function public.complete_checkin(uuid) to authenticated;
grant execute on function public.issue_gym_qr_token(uuid, text, timestamptz) to authenticated;
