-- Waiting list: how often the page is opened per link (anonymous, like the calculator), and deleting an entry in the
-- portal, for example when somebody asks for it by e-mail. Safe to run more than once.

create table if not exists public.waitlist_visits (
  day date not null,
  source text not null check (source ~ '^[a-z0-9-]{1,40}$'),
  visits integer not null default 0,
  primary key (day, source)
);
alter table public.waitlist_visits enable row level security;
revoke all on public.waitlist_visits from public, anon, authenticated;
grant select on public.waitlist_visits to authenticated;
drop policy if exists waitlist_visits_admin_read on public.waitlist_visits;
create policy waitlist_visits_admin_read on public.waitlist_visits for select to authenticated using (public.is_platform_admin());

create or replace function public.count_waitlist_visit(p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Europe/Zurich')::date; v_source text := public.waitlist_source(p_source);
begin
  -- Made-up origins cannot fill the table.
  if (select count(*) from public.waitlist_visits where day = v_day) >= 50 and not exists (select 1 from public.waitlist_visits where day = v_day and source = v_source) then v_source := 'andere'; end if;
  insert into public.waitlist_visits (day, source, visits) values (v_day, v_source, 1)
  on conflict (day, source) do update set visits = waitlist_visits.visits + 1;
end;
$$;

-- Takes the open mails along. The log says that an entry was deleted, not whose.
create or replace function public.admin_delete_waitlist_entry(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  delete from public.waitlist_entries where id = p_id;
  if not found then return false; end if;
  insert into public.audit_logs (actor_id, action, entity_type, metadata)
  values (auth.uid(), 'waitlist.entry_deleted', 'waitlist_entries', '{}'::jsonb);
  return true;
end;
$$;

revoke all on function public.count_waitlist_visit(text) from public, anon, authenticated;
grant execute on function public.count_waitlist_visit(text) to service_role;
revoke all on function public.admin_delete_waitlist_entry(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_waitlist_entry(uuid) to authenticated;
