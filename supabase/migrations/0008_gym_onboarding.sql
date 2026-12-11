-- One transaction: no gym without its first location, retry-safe by request id.
create or replace function public.admin_onboard_gym(
  p_request_id uuid, p_name text, p_address text, p_city text,
  p_postal_code text, p_description text default ''
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  if char_length(trim(p_name)) not between 2 and 120
     or char_length(trim(p_address)) not between 3 and 200
     or char_length(trim(p_city)) not between 2 and 100
     or char_length(trim(p_postal_code)) not between 2 and 12
     or char_length(p_description) > 2000
     or p_request_id is null or p_name is null or p_address is null
     or p_city is null or p_postal_code is null then
    raise exception 'Invalid gym details' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_request_id::text));
  select entity_id into v_id from public.audit_logs
    where actor_id = auth.uid() and action = 'gym.onboarded'
    and metadata->>'request_id' = p_request_id::text limit 1;
  if v_id is not null then return v_id; end if;
  insert into public.gyms(name, slug, address, city, postal_code, description, status)
    values(trim(p_name), 'gym-' || p_request_id::text, trim(p_address),
      trim(p_city), trim(p_postal_code), p_description, 'under_review') returning id into v_id;
  insert into public.gym_locations(gym_id, name, address, city)
    values(v_id, 'Hauptstandort', trim(p_address), trim(p_city));
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values(auth.uid(), 'gym.onboarded', 'gym', v_id, jsonb_build_object('request_id', p_request_id));
  return v_id;
end;
$$;
revoke all on function public.admin_onboard_gym(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.admin_onboard_gym(uuid,text,text,text,text,text) to authenticated;
