-- 1) Plans become bookable only once linked to a Stripe price. The API verifies the
--    price against Stripe (active, monthly, same amount and currency) before calling this.
--    A link is set once; switching a linked price needs a separate billing migration.
create or replace function public.admin_link_stripe_price(p_plan_id uuid, p_price_id text)
returns void language plpgsql security definer set search_path = public as $$
declare v_plan public.membership_plans;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  if p_plan_id is null or p_price_id is null or p_price_id !~ '^price_[A-Za-z0-9]{8,100}$' then
    raise exception 'Invalid Stripe price id' using errcode = '22023';
  end if;
  select * into v_plan from public.membership_plans where id = p_plan_id for update;
  if not found then raise exception 'Plan not found' using errcode = 'P0002'; end if;
  if v_plan.stripe_price_id = p_price_id then return; end if;
  if v_plan.stripe_price_id is not null then
    raise exception 'Plan already linked to another Stripe price' using errcode = '22023';
  end if;
  update public.membership_plans set stripe_price_id = p_price_id where id = p_plan_id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'plan.stripe_linked', 'membership_plan', p_plan_id, jsonb_build_object('stripe_price_id', p_price_id));
end;
$$;
revoke all on function public.admin_link_stripe_price(uuid, text) from public, anon;
grant execute on function public.admin_link_stripe_price(uuid, text) to authenticated;

-- 2) Rotating gym QR codes: a new code no longer revokes the previous one instantly.
--    The previous code stays valid for at most 60 more seconds, so a member who scanned
--    it just before the rotation can still check in. Revoked codes stay revoked.
create or replace function public.issue_gym_qr_token(p_location_id uuid, p_plain_token text, p_valid_until timestamptz)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_gym_id uuid; v_token_id uuid;
begin
  select gym_id into v_gym_id from public.gym_locations where id = p_location_id;
  if v_gym_id is null or not public.can_manage_gym(v_gym_id) then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_plain_token is null or char_length(p_plain_token) < 32 or p_valid_until is null
     or p_valid_until <= now() or p_valid_until > now() + interval '5 minutes' then
    raise exception 'invalid_dynamic_qr' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('gym_qr:' || p_location_id::text));
  update public.gym_qr_tokens set valid_until = least(valid_until, now() + interval '60 seconds')
    where location_id = p_location_id and revoked_at is null and valid_until > now();
  insert into public.gym_qr_tokens (gym_id, location_id, token_hash, valid_until)
    values (v_gym_id, p_location_id, digest(p_plain_token, 'sha256'), p_valid_until) returning id into v_token_id;
  return v_token_id;
end;
$$;
