-- Two gaps in the subscription sync (0016, 0027).
-- 1) invoice.payment_failed that Stripe delivers late (e.g. again after an outage) no longer locks out a member whose
--    payment has worked in the meantime: like other events, it never overrides a newer state.
-- 2) open_billing_problems(): subscriptions that are charged at Stripe but belong to no membership here (a second
--    subscription of the same member, or an unknown account or plan). The admin overview shows them until they are
--    cancelled at Stripe or matched.
-- Safe to run more than once.

drop function if exists public.mark_failed_invoice(text, jsonb);
create or replace function public.mark_failed_invoice(p_event_id text, p_invoice jsonb, p_event_created timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v_subscription_id text := coalesce(
  nullif(p_invoice ->> 'subscription', ''),
  nullif(p_invoice #>> '{parent,subscription_details,subscription}', ''));
begin
  if v_subscription_id is null then return; end if;
  -- Only current memberships fall back to past_due; ended ones stay ended.
  update public.memberships set status = 'past_due'
  where stripe_subscription_id = v_subscription_id and status in ('active', 'trialing')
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
    perform public.mark_failed_invoice(p_event_id, p_object, to_timestamp(p_created));
  end if;
  update public.stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;

create or replace function public.open_billing_problems()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('subscription_id', x.subscription_id, 'kind', x.kind, 'since', x.since, 'name', p.full_name, 'email', p.email) order by x.since)
    from (
      select a.metadata ->> 'subscription_id' as subscription_id, min(a.created_at) as since,
        (array_agg(case a.action when 'stripe.duplicate_subscription' then 'duplicate' else 'unmatched' end order by a.created_at desc, a.id desc))[1] as kind,
        (array_agg(a.metadata ->> 'stripe_status' order by a.created_at desc, a.id desc))[1] as stripe_status,
        (array_agg(a.metadata ->> 'user_id' order by a.created_at desc, a.id desc))[1] as user_id
      from public.audit_logs a
      where a.action in ('stripe.duplicate_subscription', 'stripe.subscription_unmatched') and a.metadata ->> 'subscription_id' is not null
      group by 1
    ) x left join public.profiles p on p.id::text = x.user_id
    -- The end of a second subscription, or a match later on, is stored as a membership; an unknown one reports its end.
    where x.stripe_status in ('active', 'trialing', 'past_due', 'paused', 'unpaid')
      and not exists (select 1 from public.memberships m where m.stripe_subscription_id = x.subscription_id)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.mark_failed_invoice(text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.apply_stripe_event(text, text, text, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.open_billing_problems() from public, anon;
grant execute on function public.mark_failed_invoice(text, jsonb, timestamptz) to service_role;
grant execute on function public.apply_stripe_event(text, text, text, jsonb, bigint) to service_role;
grant execute on function public.open_billing_problems() to authenticated;
