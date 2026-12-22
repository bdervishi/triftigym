-- Reward balance after a subscription has ended: it stays usable for 12 months with a new subscription, then lapses
-- (terms, section 8). While any subscription is current, nothing lapses. The lapse is a counter-entry in the ledger,
-- like the one on account deletion. Called by /api/cron/member-mails.
-- Safe to run more than once.

-- When the open balance of a member without a current subscription lapses; null while a subscription is current or
-- when there never was one. Subscriptions that ended without a cancellation date count from their last paid period.
create or replace function public.reward_balance_expires_at(p_user uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case when bool_or(m.status in ('active', 'trialing', 'past_due', 'paused')) then null
    else max(coalesce(m.cancelled_at, m.current_period_end, m.updated_at)) + interval '12 months' end
  from public.memberships m where m.user_id = p_user;
$$;

-- Lets due balances lapse and returns how many. Each member is locked and checked again before booking.
create or replace function public.expire_reward_balances(p_limit integer default 100)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_due record;
  v_balance numeric(12,2);
  v_expired integer := 0;
begin
  for v_due in
    select w.id, w.user_id, w.currency from public.wallet_accounts w
    where public.reward_balance_expires_at(w.user_id) <= now()
      and (select sum(t.amount) from public.wallet_transactions t where t.wallet_id = w.id and t.status = 'available') > 0
    order by w.user_id, w.id limit greatest(1, least(coalesce(p_limit, 100), 500))
  loop
    -- Same lock as check-in, checkout and the invoice deduction, then the one of the subscription sync.
    perform pg_advisory_xact_lock(hashtextextended(v_due.user_id::text, 0));
    perform pg_advisory_xact_lock(hashtextextended('membership_user:' || v_due.user_id::text, 0));
    perform 1 from public.profiles where id = v_due.user_id for update;
    continue when public.reward_balance_expires_at(v_due.user_id) is null or public.reward_balance_expires_at(v_due.user_id) > now();
    select coalesce(sum(amount), 0) into v_balance from public.wallet_transactions where wallet_id = v_due.id and status = 'available';
    continue when v_balance <= 0;
    insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
    values (v_due.id, 'adjustment', -v_balance, v_due.currency, 'available', 'balance_expiry', gen_random_uuid(), 'Guthaben 12 Monate nach Abo-Ende verfallen');
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (null, 'reward.expired', 'wallet_account', v_due.id, jsonb_build_object('user_id', v_due.user_id, 'amount', v_balance, 'currency', v_due.currency));
    v_expired := v_expired + 1;
  end loop;
  return v_expired;
end;
$$;

-- As in 0029, plus the day an open balance lapses (null while a subscription is current).
create or replace function public.my_reward_wallet()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'balances', coalesce((
      select jsonb_agg(jsonb_build_object('currency', b.currency, 'amount', b.amount) order by b.currency)
      from (select w.currency, sum(t.amount) as amount from public.wallet_accounts w
            join public.wallet_transactions t on t.wallet_id = w.id and t.status = 'available'
            where w.user_id = auth.uid() group by w.currency) b), '[]'::jsonb),
    'deductions', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'amount', c.amount, 'currency', c.currency, 'status', c.status, 'created_at', c.created_at) order by c.created_at desc)
      from (select * from public.invoice_credits where user_id = auth.uid() order by created_at desc limit 24) c), '[]'::jsonb),
    'membership', (
      select jsonb_build_object('renews_at', case when m.cancel_at is null then m.current_period_end end, 'ends_at', m.cancel_at,
        'price', p.price, 'currency', p.currency)
      from public.memberships m join public.membership_plans p on p.id = m.plan_id
      where m.user_id = auth.uid() and m.stripe_subscription_id is not null and m.status in ('active', 'trialing', 'past_due', 'paused')
      limit 1),
    'expires_at', public.reward_balance_expires_at(auth.uid()));
$$;

revoke all on function public.reward_balance_expires_at(uuid) from public, anon, authenticated;
revoke all on function public.expire_reward_balances(integer) from public, anon, authenticated;
revoke all on function public.my_reward_wallet() from public, anon;
grant execute on function public.reward_balance_expires_at(uuid) to service_role;
grant execute on function public.expire_reward_balances(integer) to service_role;
grant execute on function public.my_reward_wallet() to authenticated;
