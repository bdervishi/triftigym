-- Reward redemption: the member's released balance is deducted from the next renewal invoice.
-- When Stripe announces the draft of a renewal (invoice.created), the server reserves the smaller of balance and
-- invoice amount here, adds it to the draft as a negative line, and confirms it. The rest stays in the wallet for the
-- following month. If the invoice is voided or its draft deleted, the credit returns to the wallet.
-- No money is paid out, so there are no payout or refund fees; Stripe charges its fee on the reduced amount only.
-- The ledger (wallet_transactions) is the balance; rewards.status only says whether a reward was released.
-- Safe to run more than once.

alter type public.wallet_transaction_type add value if not exists 'redemption';

create table if not exists public.invoice_credits (
  id uuid primary key default gen_random_uuid(),
  stripe_invoice_id text not null unique,
  stripe_invoice_item_id text,
  user_id uuid not null references public.profiles(id) on delete restrict,
  wallet_id uuid not null references public.wallet_accounts(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency char(3) not null,
  status text not null default 'reserved' check (status in ('reserved', 'applied', 'returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoice_credits_user_idx on public.invoice_credits(user_id, created_at desc);
alter table public.invoice_credits enable row level security;
drop policy if exists invoice_credits_select on public.invoice_credits;
create policy invoice_credits_select on public.invoice_credits for select using (user_id = auth.uid() or public.is_platform_admin());
revoke insert, update, delete, truncate on public.invoice_credits from anon, authenticated;
grant select on public.invoice_credits to authenticated;

-- Books the deduction for one invoice, once. Returns null when there is nothing to deduct; otherwise the credit,
-- with "existing" = true when an earlier delivery of the event already reserved it.
create or replace function public.reserve_invoice_credit(p_invoice_id text, p_subscription_id text, p_amount_cents bigint, p_currency text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_credit public.invoice_credits;
  v_user uuid;
  v_wallet uuid;
  v_balance numeric(12,2);
  v_amount numeric(12,2);
  v_currency text := upper(trim(coalesce(p_currency, '')));
begin
  if coalesce(p_invoice_id, '') = '' or coalesce(p_subscription_id, '') = '' then return null; end if;
  select user_id into v_user from public.memberships where stripe_subscription_id = p_subscription_id;
  if v_user is null then return null; end if;
  -- Same lock as check-in and checkout: rewards and deductions of one member never overlap.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select * into v_credit from public.invoice_credits where stripe_invoice_id = p_invoice_id for update;
  if found then
    return jsonb_build_object('id', v_credit.id, 'status', v_credit.status, 'amount_cents', (v_credit.amount * 100)::bigint, 'currency', v_credit.currency, 'existing', true);
  end if;

  -- The row lock also serialises with account deletion, which lets the balance lapse.
  perform 1 from public.profiles where id = v_user and deleted_at is null for update;
  if not found then return null; end if;
  select id into v_wallet from public.wallet_accounts where user_id = v_user and currency = v_currency;
  if v_wallet is null then return null; end if;
  select coalesce(sum(amount), 0) into v_balance from public.wallet_transactions where wallet_id = v_wallet and status = 'available';
  v_amount := least(v_balance, coalesce(p_amount_cents, 0) / 100.0);
  if v_amount <= 0 then return null; end if;

  insert into public.invoice_credits (stripe_invoice_id, user_id, wallet_id, amount, currency)
  values (p_invoice_id, v_user, v_wallet, v_amount, v_currency) returning * into v_credit;
  insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
  values (v_wallet, 'redemption', -v_amount, v_currency, 'available', 'invoice_credit', v_credit.id, 'Von der Abo-Rechnung abgezogen');
  return jsonb_build_object('id', v_credit.id, 'status', v_credit.status, 'amount_cents', (v_credit.amount * 100)::bigint, 'currency', v_credit.currency, 'existing', false);
end;
$$;

-- The negative line is on the Stripe invoice.
create or replace function public.confirm_invoice_credit(p_invoice_id text, p_item_id text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_credit public.invoice_credits;
begin
  update public.invoice_credits set status = 'applied', stripe_invoice_item_id = p_item_id, updated_at = now()
  where stripe_invoice_id = p_invoice_id and status = 'reserved' returning * into v_credit;
  if not found then return false; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (null, 'reward.redeemed', 'invoice_credit', v_credit.id,
    jsonb_build_object('user_id', v_credit.user_id, 'amount', v_credit.amount, 'currency', v_credit.currency, 'invoice_id', p_invoice_id));
  return true;
end;
$$;

-- The invoice will not be charged with the deduction (voided, draft deleted, or already finalised without it).
create or replace function public.return_invoice_credit(p_invoice_id text, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_credit public.invoice_credits;
  v_user uuid;
  v_deleted boolean;
begin
  select user_id into v_user from public.invoice_credits where stripe_invoice_id = p_invoice_id;
  if v_user is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  update public.invoice_credits set status = 'returned', updated_at = now()
  where stripe_invoice_id = p_invoice_id and status <> 'returned' returning * into v_credit;
  if not found then return false; end if;
  -- A deleted account agreed that its balance lapses: nothing goes back into its wallet.
  select deleted_at is not null into v_deleted from public.profiles where id = v_user for update;
  if not v_deleted then
    insert into public.wallet_transactions (wallet_id, type, amount, currency, status, reference_type, reference_id, description)
    values (v_credit.wallet_id, 'refund', v_credit.amount, v_credit.currency, 'available', 'invoice_credit', v_credit.id, 'Rechnung storniert, Guthaben zurückgebucht');
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (null, 'reward.redemption_returned', 'invoice_credit', v_credit.id,
    jsonb_build_object('user_id', v_user, 'amount', v_credit.amount, 'currency', v_credit.currency, 'invoice_id', p_invoice_id, 'reason', left(p_reason, 100), 'lapsed', v_deleted));
  return true;
end;
$$;

-- The signed-in member's wallet: open balance, past deductions and the invoice the balance will be deducted from.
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
      limit 1));
$$;

revoke all on function public.reserve_invoice_credit(text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.confirm_invoice_credit(text, text) from public, anon, authenticated;
revoke all on function public.return_invoice_credit(text, text) from public, anon, authenticated;
revoke all on function public.my_reward_wallet() from public, anon;
grant execute on function public.reserve_invoice_credit(text, text, bigint, text) to service_role;
grant execute on function public.confirm_invoice_credit(text, text) to service_role;
grant execute on function public.return_invoice_credit(text, text) to service_role;
grant execute on function public.my_reward_wallet() to authenticated;
