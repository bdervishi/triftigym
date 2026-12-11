create or replace function public.admin_save_plan(
  p_id uuid, p_name text, p_price numeric, p_reward numeric, p_max_reward numeric,
  p_minutes integer, p_currency text, p_active boolean, p_expected_updated_at timestamptz
) returns uuid language plpgsql security definer set search_path = public as $$
declare old_plan public.membership_plans;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  if p_id is null or p_name is null or char_length(trim(p_name)) not between 2 and 120
    or p_price is null or p_price not between 0 and 100000 or round(p_price,2) <> p_price
    or p_reward is null or p_reward < 0 or p_reward > p_max_reward or round(p_reward,2) <> p_reward
    or p_max_reward is null or p_max_reward < 0 or p_max_reward > p_price or round(p_max_reward,2) <> p_max_reward
    or p_minutes is null or p_minutes not between 1 and 1440
    or p_currency is null or p_currency not in ('CHF','EUR','USD') or p_active is null then
    raise exception 'Invalid plan' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_id::text));
  select * into old_plan from public.membership_plans where id = p_id for update;
  if found then
    if p_expected_updated_at is null or old_plan.updated_at <> p_expected_updated_at then
      raise exception 'Plan changed; reload' using errcode = '40001';
    end if;
    if old_plan.stripe_price_id is not null and (old_plan.price <> p_price or old_plan.currency <> p_currency) then
      raise exception 'Stripe price requires separate migration' using errcode = '22023';
    end if;
    if old_plan.currency <> p_currency and exists(select 1 from public.memberships where plan_id = p_id) then
      raise exception 'Currency of existing memberships cannot change' using errcode = '22023';
    end if;
    update public.membership_plans set name = trim(p_name), price = p_price,
      reward_per_visit = p_reward, max_reward = p_max_reward, minimum_session_minutes = p_minutes,
      currency = p_currency, active = p_active, max_daily_reward = 1 where id = p_id;
  else
    if p_expected_updated_at is not null then raise exception 'Plan no longer exists' using errcode = '40001'; end if;
    insert into public.membership_plans(id,name,price,reward_per_visit,max_reward,minimum_session_minutes,currency,active,max_daily_reward)
      values(p_id,trim(p_name),p_price,p_reward,p_max_reward,p_minutes,p_currency,p_active,1);
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'plan.saved','membership_plan',p_id,jsonb_build_object('previous',to_jsonb(old_plan),'price',p_price,'reward',p_reward,'max_reward',p_max_reward,'minimum_session_minutes',p_minutes,'currency',p_currency,'active',p_active));
  return p_id;
end;
$$;
revoke all on function public.admin_save_plan(uuid,text,numeric,numeric,numeric,integer,text,boolean,timestamptz) from public, anon;
grant execute on function public.admin_save_plan(uuid,text,numeric,numeric,numeric,integer,text,boolean,timestamptz) to authenticated;
