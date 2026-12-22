-- Charge the one-time setup fee of a camera package (quote_setup) with the first monthly payment.
-- The order remembers that it is paid, so a later new subscription does not charge it again.
-- Orders whose setup fee was already paid another way: mark them in the admin portal BEFORE the studio subscribes.
-- Safe to run more than once.

alter table public.camera_orders add column if not exists setup_paid_at timestamptz;
alter table public.camera_orders add column if not exists setup_paid_via text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'camera_orders_setup_paid_check') then
    alter table public.camera_orders add constraint camera_orders_setup_paid_check
      check ((setup_paid_at is null and setup_paid_via is null) or (setup_paid_at is not null and setup_paid_via in ('stripe', 'separate')));
  end if;
end $$;

create or replace function public.camera_billing_checkout(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
  v_package text;
  v_gym text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found or not public.can_manage_camera_order(p_order_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_camera_order_owner(p_order_id) then raise exception 'owner_required' using errcode = '42501'; end if;
  if v_order.status not in ('accepted', 'site_visit', 'installation', 'installed', 'live') then raise exception 'not_accepted' using errcode = '55000'; end if;
  if v_order.billing_status in ('active', 'past_due') then raise exception 'billing_active' using errcode = '55000'; end if;
  if v_order.quote_monthly is null or v_order.quote_monthly <= 0 then raise exception 'no_monthly_price' using errcode = '55000'; end if;
  select name into v_package from camera_packages where id = v_order.package_id;
  select name into v_gym from gyms where id = v_order.gym_id;
  -- billing_updated_at stays: it orders Stripe events by their own creation time only.
  update camera_orders set billing_status = 'pending' where id = p_order_id;
  return jsonb_build_object('order_id', v_order.id, 'gym_id', v_order.gym_id, 'gym_name', v_gym, 'package_name', coalesce(v_package, v_order.package_id),
    'quote_monthly', v_order.quote_monthly, 'quote_currency', v_order.quote_currency, 'stripe_customer_id', v_order.stripe_customer_id,
    -- One-time setup fee, only while it is unpaid.
    'quote_setup', case when v_order.setup_paid_at is null and v_order.quote_setup > 0 then v_order.quote_setup end);
end;
$$;

create or replace function public.apply_camera_billing_event(p_event_id text, p_type text, p_hash text, p_object jsonb, p_created bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event stripe_events;
  v_meta jsonb;
  v_order_id uuid;
  v_status text;
  v_sub text;
  v_at timestamptz := coalesce(to_timestamp(p_created), now());
begin
  insert into stripe_events(event_id, type, payload_hash, status) values (p_event_id, p_type, p_hash, 'received') on conflict (event_id) do nothing;
  select * into v_event from stripe_events where event_id = p_event_id for update;
  if v_event.status = 'processed' then return false; end if;
  if v_event.payload_hash <> p_hash then raise exception 'event_payload_mismatch'; end if;

  -- Sessions and subscriptions carry the metadata themselves; invoices under (parent.)subscription_details.
  v_meta := case
    when p_object->'metadata'->>'kind' = 'camera_package' then p_object->'metadata'
    when p_object->'parent'->'subscription_details'->'metadata'->>'kind' = 'camera_package' then p_object->'parent'->'subscription_details'->'metadata'
    when p_object->'subscription_details'->'metadata'->>'kind' = 'camera_package' then p_object->'subscription_details'->'metadata'
    else '{}'::jsonb end;
  begin
    v_order_id := nullif(v_meta->>'order_id', '')::uuid;
  exception when invalid_text_representation then
    v_order_id := null;
  end;
  v_sub := case
    when p_type like 'customer.subscription.%' then p_object->>'id'
    when p_type like 'checkout.session.%' then p_object->>'subscription'
    else coalesce(p_object->>'subscription', p_object->'parent'->'subscription_details'->>'subscription') end;
  if v_order_id is null and v_sub is not null then
    select id into v_order_id from camera_orders where stripe_subscription_id = v_sub;
  end if;

  if v_order_id is not null and exists (select 1 from camera_orders where id = v_order_id) then
    if p_type = 'checkout.session.completed' then
      update camera_orders set
        stripe_customer_id = coalesce(p_object->>'customer', stripe_customer_id),
        stripe_subscription_id = coalesce(v_sub, stripe_subscription_id),
        billing_status = case when p_object->>'payment_status' in ('paid', 'no_payment_required') then 'active' else 'pending' end,
        billing_updated_at = v_at
      where id = v_order_id and (billing_updated_at is null or billing_updated_at <= v_at);
    elsif p_type = 'checkout.session.expired' then
      update camera_orders set billing_status = 'none', billing_updated_at = v_at
      where id = v_order_id and billing_status = 'pending' and stripe_subscription_id is null;
    elsif p_type like 'customer.subscription.%' then
      v_status := case
        when p_type = 'customer.subscription.deleted' then 'cancelled'
        when p_object->>'status' in ('active', 'trialing') then 'active'
        when p_object->>'status' in ('past_due', 'unpaid', 'paused') then 'past_due'
        when p_object->>'status' in ('canceled', 'incomplete_expired') then 'cancelled'
        else 'pending' end;
      update camera_orders set
        stripe_customer_id = coalesce(p_object->>'customer', stripe_customer_id),
        stripe_subscription_id = coalesce(v_sub, stripe_subscription_id),
        billing_status = v_status,
        billing_updated_at = v_at
      where id = v_order_id and (billing_updated_at is null or billing_updated_at <= v_at);
    elsif p_type = 'invoice.payment_failed' then
      update camera_orders set billing_status = 'past_due', billing_updated_at = v_at
      where id = v_order_id and billing_status <> 'cancelled' and (billing_updated_at is null or billing_updated_at <= v_at);
    end if;
    -- Setup fee: part of the first invoice. Delayed payment methods report it with the paid invoice, not the session.
    if v_meta->>'setup_amount' is not null and (
         (p_type = 'checkout.session.completed' and p_object->>'payment_status' = 'paid')
         or (p_type in ('invoice.paid', 'invoice.payment_succeeded') and p_object->>'billing_reason' = 'subscription_create')) then
      update camera_orders set setup_paid_at = v_at, setup_paid_via = 'stripe' where id = v_order_id and setup_paid_at is null;
      if found then
        insert into camera_order_events(order_id, kind, message) values (v_order_id, 'note', 'Einrichtungsgebühr bezahlt');
      end if;
    end if;
    if p_type in ('checkout.session.completed', 'customer.subscription.deleted', 'invoice.payment_failed') then
      insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
        values (null, 'camera_billing.' || p_type, 'camera_order', v_order_id, jsonb_build_object('event_id', p_event_id));
    end if;
  end if;

  update stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;

-- Admins note a setup fee that was paid outside Stripe Checkout, or take that note back.
create or replace function public.set_camera_setup_paid(p_order_id uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order camera_orders%rowtype;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from camera_orders where id = p_order_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_order.setup_paid_via = 'stripe' then raise exception 'setup_paid_by_stripe' using errcode = '55000'; end if;
  if (v_order.setup_paid_at is not null) = p_paid then return; end if;
  update camera_orders set setup_paid_at = case when p_paid then now() end, setup_paid_via = case when p_paid then 'separate' end where id = p_order_id;
  insert into audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), case when p_paid then 'camera_order.setup_paid' else 'camera_order.setup_reopened' end, 'camera_order', p_order_id, jsonb_build_object('gym_id', v_order.gym_id));
end;
$$;

revoke all on function public.camera_billing_checkout(uuid) from public, anon;
revoke all on function public.apply_camera_billing_event(text, text, text, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.set_camera_setup_paid(uuid, boolean) from public, anon;
grant execute on function public.camera_billing_checkout(uuid) to authenticated;
grant execute on function public.apply_camera_billing_event(text, text, text, jsonb, bigint) to service_role;
grant execute on function public.set_camera_setup_paid(uuid, boolean) to authenticated;
