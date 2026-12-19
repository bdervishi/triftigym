-- Member billing portal: members cancel, change the payment method and see invoices in the Stripe customer portal.
-- The app shows a cancellation that takes effect later ("Gekündigt, endet am …"), so the webhook now also stores
-- the subscription's planned end (cancel_at). Everything else of the subscription sync (0016) stays as it is.
-- Safe to run more than once.

alter table public.memberships add column if not exists cancel_at timestamptz;

-- Planned end of a subscription that is still running: cancel_at, or the period end when the member cancelled
-- "at period end" (older Stripe API versions set only that flag). Null when the subscription renews.
create or replace function public.sync_subscription_cancel_at(p_subscription jsonb, p_event_created timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_subscription_id text := nullif(p_subscription ->> 'id', '');
  v_cancel_at bigint;
begin
  if v_subscription_id is null then return; end if;
  v_cancel_at := case
    when nullif(p_subscription ->> 'cancel_at', '') is not null then (p_subscription ->> 'cancel_at')::bigint
    when coalesce((p_subscription ->> 'cancel_at_period_end')::boolean, false)
      then coalesce(p_subscription ->> 'current_period_end', p_subscription #>> '{items,data,0,current_period_end}')::bigint
  end;
  -- sync_stripe_subscription has already run in the same transaction: it moved stripe_event_created_at forward
  -- for this event, or left a newer value when the event arrived late. A late event never changes cancel_at.
  update public.memberships set cancel_at = case when status in ('cancelled', 'expired') then null else to_timestamp(v_cancel_at) end
  where stripe_subscription_id = v_subscription_id
    and (stripe_event_created_at is null or p_event_created is null or stripe_event_created_at <= p_event_created);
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
    perform public.sync_subscription_cancel_at(p_object, to_timestamp(p_created));
  elsif p_type = 'invoice.payment_failed' then
    perform public.mark_failed_invoice(p_event_id, p_object);
  end if;
  update public.stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;

revoke all on function public.sync_subscription_cancel_at(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.apply_stripe_event(text, text, text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.sync_subscription_cancel_at(jsonb, timestamptz) to service_role;
grant execute on function public.apply_stripe_event(text, text, text, jsonb, bigint) to service_role;
