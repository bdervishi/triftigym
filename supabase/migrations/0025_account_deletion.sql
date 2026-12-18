-- Account deletion for members (required by Google Play and the App Store).
-- A deleted member's personal data is removed; the bookkeeping records that the law requires Trifti to keep
-- (memberships with their Stripe references, check-ins behind rewards, rewards, wallet ledger) stay, without
-- name, e-mail or location, linked only to the pseudonymous account id. The login itself is soft-deleted in
-- Supabase Auth by the server (auth.admin.deleteUser(id, true)), which keeps the auth.users row these records
-- hang on but removes e-mail, identities and sessions.
-- Decisions (Trifti, 2026-12-18): a running subscription ends at the end of the paid period and is not renewed;
-- an open reward balance lapses once the member has confirmed it.
-- Re-runnable.

alter table public.profiles add column if not exists deleted_at timestamptz;

-- What deleting would mean for this member: shown before they confirm. Server role only.
create or replace function public.account_deletion_status(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'role', p.role,
    'deleted', p.deleted_at is not null,
    'open_training', exists (select 1 from public.checkins c where c.user_id = p.id and c.status = 'checked_in'),
    'balances', coalesce((
      select jsonb_agg(jsonb_build_object('currency', b.currency, 'amount', b.amount) order by b.currency)
      from (
        select w.currency, sum(t.amount) as amount
        from public.wallet_accounts w join public.wallet_transactions t on t.wallet_id = w.id
        where w.user_id = p.id and t.status = 'available'
        group by w.currency
        having sum(t.amount) > 0
      ) b), '[]'::jsonb),
    'membership', (
      select jsonb_build_object('stripe_subscription_id', m.stripe_subscription_id, 'status', m.status,
        'current_period_end', m.current_period_end)
      from public.memberships m
      where m.user_id = p.id and m.status in ('active', 'trialing', 'past_due', 'paused')
      order by m.created_at desc limit 1))
  from public.profiles p where p.id = p_user;
$$;

-- Removes the member's personal data in one transaction. The caller has already set the Stripe subscription to
-- end at period end and revoked Strava; afterwards it soft-deletes the login. Returns what lapsed.
create or replace function public.account_delete_member(p_user uuid, p_confirm_forfeit boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_forfeited jsonb := '[]'::jsonb;
  v_wallet record;
  v_had_membership boolean;
begin
  select * into v_profile from public.profiles where id = p_user for update;
  if v_profile.id is null then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  if v_profile.deleted_at is not null then
    return jsonb_build_object('deleted', true, 'already', true, 'forfeited', '[]'::jsonb);
  end if;
  if v_profile.role <> 'member' then
    -- Studio owners, managers and administrators hold responsibilities for others; they are removed by an admin.
    raise exception 'role_not_supported' using errcode = 'P0001';
  end if;

  -- Open balance: lapses only with the member's explicit confirmation, booked as a counter-entry.
  for v_wallet in
    select w.id, w.currency, sum(t.amount) as amount
    from public.wallet_accounts w join public.wallet_transactions t on t.wallet_id = w.id
    where w.user_id = p_user and t.status = 'available'
    group by w.id, w.currency
    having sum(t.amount) > 0
  loop
    if not p_confirm_forfeit then
      raise exception 'forfeit_not_confirmed' using errcode = 'P0001';
    end if;
    insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
    values (v_wallet.id, 'adjustment', -v_wallet.amount, v_wallet.currency, 'available', 'account_deletion', v_wallet.id,
      'Guthaben bei Kontolöschung verfallen');
    v_forfeited := v_forfeited || jsonb_build_object('currency', v_wallet.currency, 'amount', v_wallet.amount);
  end loop;

  -- Rewards not yet credited never will be; a running training ends without reward.
  update public.rewards set status = 'cancelled' where user_id = p_user and status in ('pending', 'held');
  update public.checkins set status = 'cancelled', checked_out_at = greatest(now(), checked_in_at)
  where user_id = p_user and status = 'checked_in';
  -- Check-ins stay for the bookkeeping of rewards and studio payouts, without the device location.
  update public.checkins set device_latitude = null, device_longitude = null
  where user_id = p_user and (device_latitude is not null or device_longitude is not null);

  delete from public.notifications where user_id = p_user;
  delete from public.gamification_stats where user_id = p_user;
  delete from public.fraud_events where user_id = p_user;
  delete from public.pose_sessions where user_id = p_user;
  delete from public.pose_consents where user_id = p_user;
  delete from public.health_export_consents where user_id = p_user;
  delete from public.gym_staff where user_id = p_user;
  delete from public.installer_members where user_id = p_user;
  perform public.strava_forget(p_user);

  select exists (select 1 from public.memberships where user_id = p_user and status in ('active', 'trialing', 'past_due', 'paused'))
    into v_had_membership;

  update public.profiles set
    email = 'deleted-' || id::text || '@deleted.invalid',
    full_name = null,
    avatar_url = null,
    deleted_at = now()
  where id = p_user;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (null, 'account.deleted', 'profile', p_user,
    jsonb_build_object('forfeited', v_forfeited, 'had_membership', v_had_membership));

  return jsonb_build_object('deleted', true, 'already', false, 'forfeited', v_forfeited);
end;
$$;

revoke all on function public.account_deletion_status(uuid) from public, anon, authenticated;
revoke all on function public.account_delete_member(uuid, boolean) from public, anon, authenticated;
grant execute on function public.account_deletion_status(uuid) to service_role;
grant execute on function public.account_delete_member(uuid, boolean) to service_role;
