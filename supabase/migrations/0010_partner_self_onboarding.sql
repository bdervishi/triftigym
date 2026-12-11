alter table public.partner_applications
  add column applicant_id uuid references public.profiles(id),
  add column company_name text,
  add column address text,
  add column postal_code text,
  add column gym_id uuid references public.gyms(id);
create unique index partner_applicant_unique on public.partner_applications(applicant_id);
create policy partner_applicant_read on public.partner_applications for select to authenticated using(applicant_id = auth.uid());

create function public.submit_partner_application(p_data jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mail text; existing uuid; result uuid;
begin
  if uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select email into mail from auth.users where id = uid and email_confirmed_at is not null;
  if mail is null then raise exception 'Confirm email first' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  select id into existing from public.partner_applications where applicant_id = uid;
  if existing is not null then return existing; end if;
  if p_data is null or
    coalesce(char_length(trim(p_data->>'gymName')),0) not between 2 and 120 or
    coalesce(char_length(trim(p_data->>'contactName')),0) not between 2 and 120 or
    coalesce(char_length(trim(p_data->>'companyName')),0) not between 2 and 160 or
    coalesce(char_length(trim(p_data->>'address')),0) not between 3 and 200 or
    coalesce(char_length(trim(p_data->>'city')),0) not between 2 and 120 or
    coalesce(char_length(trim(p_data->>'postalCode')),0) not between 2 and 12 or
    coalesce(char_length(trim(p_data->>'phone')),0) not between 6 and 40 or
    coalesce(p_data->>'gymType','') not in ('gym','studio','functional','other') or
    coalesce(p_data->>'consent','') <> 'true' then
    raise exception 'Invalid details' using errcode = '22023';
  end if;
  insert into public.partner_applications(applicant_id,email,gym_name,contact_name,company_name,address,postal_code,phone,city,gym_type,consent_version,status)
    values(uid,mail,trim(p_data->>'gymName'),trim(p_data->>'contactName'),trim(p_data->>'companyName'),
      trim(p_data->>'address'),trim(p_data->>'postalCode'),trim(p_data->>'phone'),trim(p_data->>'city'),p_data->>'gymType','partner-onboarding-2026-09','new') returning id into result;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id) values(uid,'partner.submitted','partner_application',result);
  return result;
end $$;

create function public.approve_partner_application(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.partner_applications; gid uuid;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  select * into a from public.partner_applications where id=p_id for update;
  if not found or a.applicant_id is null or a.address is null then raise exception 'Incomplete application'; end if;
  if a.status='accepted' and a.gym_id is not null then return a.gym_id; end if;
  if a.status not in ('new','reviewing') then raise exception 'Application not reviewable'; end if;
  insert into public.gyms(owner_id,name,slug,address,city,postal_code,status)
    values(a.applicant_id,a.gym_name,'gym-'||a.id::text,a.address,a.city,a.postal_code,'approved') returning id into gid;
  insert into public.gym_locations(gym_id,name,address,city) values(gid,'Hauptstandort',a.address,a.city);
  insert into public.gym_staff(gym_id,user_id,role) values(gid,a.applicant_id,'gym_owner');
  update public.profiles set role='gym_owner' where id=a.applicant_id and role in ('member','gym_manager');
  update public.partner_applications set status='accepted',gym_id=gid where id=a.id;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'partner.approved','partner_application',a.id,jsonb_build_object('gym_id',gid));
  return gid;
end $$;
revoke all on function public.submit_partner_application(jsonb) from public,anon;
revoke all on function public.approve_partner_application(uuid) from public,anon;
grant execute on function public.submit_partner_application(jsonb) to authenticated;
grant execute on function public.approve_partner_application(uuid) to authenticated;
