-- The event record and membership mutation commit or roll back together.
-- A retry can never see a permanently recorded but unprocessed event.
create function public.apply_stripe_event(p_event_id text, p_type text, p_hash text, p_object jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_event public.stripe_events;
begin
  insert into public.stripe_events(event_id, type, payload_hash, status)
  values(p_event_id, p_type, p_hash, 'received') on conflict(event_id) do nothing;
  select * into v_event from public.stripe_events where event_id = p_event_id for update;
  if v_event.status = 'processed' then return false; end if;
  if v_event.payload_hash <> p_hash then raise exception 'event_payload_mismatch'; end if;
  if p_type in ('customer.subscription.created','customer.subscription.updated','customer.subscription.deleted') then
    perform public.sync_stripe_subscription(p_event_id,p_object);
  elsif p_type = 'invoice.payment_failed' then
    perform public.mark_failed_invoice(p_event_id,p_object);
  end if;
  update public.stripe_events set status = 'processed', processed_at = now() where id = v_event.id;
  return true;
end;
$$;
revoke all on function public.apply_stripe_event(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.apply_stripe_event(text,text,text,jsonb) to service_role;
