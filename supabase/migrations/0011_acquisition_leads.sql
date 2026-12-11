-- Private prospect pipeline; no access for members, gym staff or anonymous users.
create table public.acquisition_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  city text not null check (char_length(trim(city)) between 2 and 120),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 50),
  website text not null default '' check (website = '' or website ~ '^https?://'),
  source text not null check (source in ('google_maps','instagram','facebook','linkedin','website','referral','other')),
  source_url text not null default '' check (source_url = '' or source_url ~ '^https?://'),
  status text not null default 'new' check (status in ('new','researched','contacted','replied','meeting','won','lost','do_not_contact')),
  next_follow_up date,
  notes text not null default '' check (char_length(notes) <= 5000),
  last_contacted_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index acquisition_leads_name_city on public.acquisition_leads(lower(trim(name)), lower(trim(city)));
create index acquisition_leads_follow_up on public.acquisition_leads(next_follow_up) where status not in ('won','lost','do_not_contact');
alter table public.acquisition_leads enable row level security;
revoke all on public.acquisition_leads from anon, authenticated;
grant select, insert, update on public.acquisition_leads to authenticated;
create policy acquisition_leads_admin_read on public.acquisition_leads for select to authenticated using (public.is_platform_admin());
create policy acquisition_leads_admin_insert on public.acquisition_leads for insert to authenticated with check (public.is_platform_admin() and created_by = auth.uid());
create policy acquisition_leads_admin_update on public.acquisition_leads for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create trigger acquisition_leads_updated before update on public.acquisition_leads for each row execute function public.set_updated_at();

create function public.audit_acquisition_lead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'UPDATE' then
    if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'Lead attribution cannot change' using errcode = '42501';
    end if;
    if old.status = 'do_not_contact' and new.last_contacted_at is distinct from old.last_contacted_at then
      raise exception 'Contact blocked; review contact preference first' using errcode = '42501';
    end if;
  end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),case when TG_OP='INSERT' then 'lead.created' else 'lead.updated' end,'acquisition_lead',new.id,
      jsonb_build_object('status',new.status,'previous_status',case when TG_OP='UPDATE' then old.status else null end));
  return new;
end;
$$;
revoke all on function public.audit_acquisition_lead() from public, anon, authenticated;
create trigger acquisition_leads_audit before insert or update on public.acquisition_leads for each row execute function public.audit_acquisition_lead();
