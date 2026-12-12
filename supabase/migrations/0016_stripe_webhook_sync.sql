-- Robust Stripe subscription sync.
-- * Out-of-order events: each membership remembers the creation time of the last applied Stripe event;
--   an older event never overwrites newer state. Ended subscriptions (canceled, incomplete_expired) stay ended.
-- * Plan changes: the plan follows the subscription's price (membership_plans.stripe_price_id),
--   with the checkout metadata only as fallback.
-- * Newer Stripe API versions (2025-03-31.basil and later) carry the billing period on the subscription
--   items and the invoice's subscription under parent.subscription_details. Both shapes are read.
-- * A second current subscription of the same member, an unknown user or an unknown plan no longer makes
--   the webhook fail forever (Stripe would retry for days); the event is recorded for manual review instead.
-- Safe to run more than once.

alter table public.memberships add column if not exists stripe_status text;
alter table public.memberships add column if not exists stripe_event_created_at timestamptz;

drop function if exists public.sync_stripe_subscription(text, jsonb);

create or replace function public.sync_stripe_subscription(p_event_id text, p_subscription jsonb, p_event_created timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_subscription_id text := nullif(p_subscription ->> 'id', '');
  v_stripe_status text := coalesce(p_subscription ->> 'status', '');
  v_price_id text := nullif(p_subscription #>> '{items,data,0,price,id}', '');
  v_meta_user uuid;
  v_meta_plan uuid;
  v_user_id uuid;
  v_plan_id uuid;
  v_status public.membership_status;
  v_period_start bigint := coalesce(p_subscription ->> 'current_period_start', p_subscription #>> '{items,data,0,current_period_start}')::bigint;
  v_period_end bigint := coalesce(p_subscription ->> 'current_period_end', p_subscription #>> '{items,data,0,current_period_end}')::bigint;
  v_ended_at bigint := coalesce(p_subscription ->> 'ended_at', p_subscription ->> 'canceled_at')::bigint;
  v_existing public.memberships;
  v_conflict uuid;
begin
  if v_subscription_id is null then return; end if;
  begin
    v_meta_user := nullif(p_subscription #>> '{metadata,user_id}', '')::uuid;
    v_meta_plan := nullif(p_subscription #>> '{metadata,plan_id}', '')::uuid;
  exception when invalid_text_representation then
    v_meta_user := null; v_meta_plan := null;
  end;

  -- Serialise all events of one subscription.
  perform pg_advisory_xact_lock(hashtextextended('stripe_subscription:' || v_subscription_id, 0));
  select * into v_existing from public.memberships where stripe_subscription_id = v_subscription_id for update;

  if v_existing.id is not null then
    if v_existing.stripe_event_created_at is not null and p_event_created is not null and p_event_created < v_existing.stripe_event_created_at then
      return; -- older event arrived late; newer state is already stored
    end if;
    if coalesce(v_existing.stripe_status, case when v_existing.status = 'cancelled' then 'canceled' end) in ('canceled', 'incomplete_expired') and v_stripe_status not in ('canceled', 'incomplete_expired') then
      return; -- an ended Stripe subscription never becomes current again
    end if;
  end if;

  v_user_id := coalesce(v_existing.user_id, v_meta_user);
  select id into v_plan_id from public.membership_plans where v_price_id is not null and stripe_price_id = v_price_id;
  v_plan_id := coalesce(v_plan_id, v_existing.plan_id, v_meta_plan);

  if v_user_id is null or not exists (select 1 from public.profiles where id = v_user_id)
     or v_plan_id is null or not exists (select 1 from public.membership_plans where id = v_plan_id) then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (null, 'stripe.subscription_unmatched', 'stripe_subscription', null,
      jsonb_build_object('event_id', p_event_id, 'subscription_id', v_subscription_id, 'customer_id', p_subscription ->> 'customer', 'price_id', v_price_id, 'stripe_status', v_stripe_status));
    return;
  end if;

  v_status := (case v_stripe_status
    when 'active' then 'active' when 'trialing' then 'trialing' when 'past_due' then 'past_due' when 'paused' then 'paused'
    when 'canceled' then 'cancelled' else 'expired' end)::public.membership_status;

  -- Serialise per member so two subscriptions cannot both become current at the same time.
  perform pg_advisory_xact_lock(hashtextextended('membership_user:' || v_user_id::text, 0));
  if v_status in ('active', 'trialing', 'past_due', 'paused') then
    select id into v_conflict from public.memberships
    where user_id = v_user_id and status in ('active', 'trialing', 'past_due', 'paused')
      and stripe_subscription_id is distinct from v_subscription_id
    limit 1;
    if v_conflict is not null then
      insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
      values (null, 'stripe.duplicate_subscription', 'membership', v_conflict,
        jsonb_build_object('event_id', p_event_id, 'subscription_id', v_subscription_id, 'customer_id', p_subscription ->> 'customer', 'user_id', v_user_id, 'stripe_status', v_stripe_status));
      return; -- keep the existing membership; an admin refunds or cancels the second subscription
    end if;
  end if;

  if v_existing.id is not null then
    update public.memberships set
      plan_id = v_plan_id,
      stripe_customer_id = coalesce(p_subscription ->> 'customer', stripe_customer_id),
      status = v_status,
      stripe_status = v_stripe_status,
      current_period_start = coalesce(to_timestamp(v_period_start), current_period_start),
      current_period_end = coalesce(to_timestamp(v_period_end), current_period_end),
      cancelled_at = case when v_status = 'cancelled' then coalesce(cancelled_at, to_timestamp(v_ended_at), now()) else null end,
      stripe_event_created_at = greatest(stripe_event_created_at, p_event_created)
    where id = v_existing.id;
  else
    insert into public.memberships (user_id, plan_id, stripe_customer_id, stripe_subscription_id, status, stripe_status,
      current_period_start, current_period_end, cancelled_at, stripe_event_created_at)
    values (v_user_id, v_plan_id, p_subscription ->> 'customer', v_subscription_id, v_status, v_stripe_status,
      to_timestamp(v_period_start), to_timestamp(v_period_end),
      case when v_status = 'cancelled' then coalesce(to_timestamp(v_ended_at), now()) end, p_event_created);
  end if;
end;
$$;

create or replace function public.mark_failed_invoice(p_event_id text, p_invoice jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_subscription_id text := coalesce(
  nullif(p_invoice ->> 'subscription', ''),
  nullif(p_invoice #>> '{parent,subscription_details,subscription}', ''));
begin
  if v_subscription_id is null then return; end if;
  -- Only current memberships fall back to past_due; ended ones stay ended.
  update public.memberships set status = 'past_due'
  where stripe_subscription_id = v_subscription_id and status in ('active', 'trialing');
end;
$$;

create or replace function public.apply_stripe_event(p_event_id text, p_type text, p_hash text, p_object jsonb, p_created bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_event public.stripe_events;
begin
  insert into public.stripe_events(event_id, type, payload_hash, status)
  values (p_event_id, p_type, p_hash, 'received') on conflict (event_id) do nothing;
  select * into v_event from public.stripe_events where event_id = p_event_id for update;
  if v_event.status = 'processed' then return false; end if;
  if v_event.payload_hash <> p_hash then raise exception 'event_payload_mismatch'; end if;
  if p_type in ('customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
                'customer.subscription.paused', 'customer.subscription.resumed') then
    perform public.sync_stripe_subscription(p_event_id, p_object, to_timestamp(p_created));
  elsif p_type = 'invoice.payment_failed' then
    perform public.mark_failed_invoice(p_event_id, p_object);
  end if;
  update public.stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;

-- Previous signature, kept so an app version deployed before this migration keeps working (no ordering guard).
create or replace function public.apply_stripe_event(p_event_id text, p_type text, p_hash text, p_object jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  return public.apply_stripe_event(p_event_id, p_type, p_hash, p_object, null::bigint);
end;
$$;

revoke all on function public.sync_stripe_subscription(text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.mark_failed_invoice(text, jsonb) from public, anon, authenticated;
revoke all on function public.apply_stripe_event(text, text, text, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.apply_stripe_event(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.sync_stripe_subscription(text, jsonb, timestamptz) to service_role;
grant execute on function public.mark_failed_invoice(text, jsonb) to service_role;
grant execute on function public.apply_stripe_event(text, text, text, jsonb, bigint) to service_role;
grant execute on function public.apply_stripe_event(text, text, text, jsonb) to service_role;
