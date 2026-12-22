-- Studio pages for members: photos and amenities, next to address, contact and opening hours from 0028.
-- Owners and admins edit them (same rule as the profile). Whoever may see a studio may see its photos, so photos of
-- studios in review or suspended stay hidden. Files live in the private bucket 'gym-photos' under '<gym_id>/<file>'.
-- Safe to run more than once.

alter table public.gyms add column if not exists amenities text[] not null default '{}';

create table if not exists public.gym_photos (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  is_cover boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists gym_photos_gym_idx on public.gym_photos(gym_id);
create unique index if not exists gym_photos_cover_idx on public.gym_photos(gym_id) where is_cover;
alter table public.gym_photos enable row level security;
revoke all on public.gym_photos from anon, authenticated;
grant select on public.gym_photos to authenticated;
-- The subquery runs under the caller's own rights: visible studio, visible photos.
drop policy if exists gym_photos_read on public.gym_photos;
create policy gym_photos_read on public.gym_photos for select to authenticated using (exists (select 1 from public.gyms g where g.id = gym_id));

create or replace function public.set_gym_amenities(p_gym_id uuid, p_amenities text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_amenities is null or cardinality(p_amenities) > 40 or exists (select 1 from unnest(p_amenities) a where a is null or a !~ '^[a-z][a-z_]{1,39}$') then
    raise exception 'invalid_amenities' using errcode = '22023';
  end if;
  update public.gyms set amenities = coalesce((select array_agg(distinct a order by a) from unnest(p_amenities) a), '{}') where id = p_gym_id;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.profile_updated', 'gym', p_gym_id, jsonb_build_object('field', 'amenities'));
end;
$$;

-- Registers an uploaded file; the first photo becomes the cover.
create or replace function public.add_gym_photo(p_gym_id uuid, p_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_count integer;
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$' or split_part(p_path, '/', 1) <> p_gym_id::text then
    raise exception 'invalid_path' using errcode = '22023';
  end if;
  perform 1 from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  select id into v_id from public.gym_photos where path = p_path;
  if v_id is not null then return v_id; end if;
  select count(*) into v_count from public.gym_photos where gym_id = p_gym_id;
  if v_count >= 8 then raise exception 'photo_limit' using errcode = 'P0001'; end if;
  insert into public.gym_photos (gym_id, path, is_cover, created_by) values (p_gym_id, p_path, v_count = 0, auth.uid()) returning id into v_id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.photo_added', 'gym', p_gym_id, jsonb_build_object('photo_id', v_id));
  return v_id;
end;
$$;

create or replace function public.set_gym_cover_photo(p_photo_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_gym uuid;
begin
  select gym_id into v_gym from public.gym_photos where id = p_photo_id;
  if auth.uid() is null or v_gym is null or not public.can_edit_gym_profile(v_gym) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from public.gyms where id = v_gym for update;
  update public.gym_photos set is_cover = false where gym_id = v_gym and is_cover and id <> p_photo_id;
  update public.gym_photos set is_cover = true where id = p_photo_id;
end;
$$;

-- Returns the path so the server can delete the file; the oldest remaining photo becomes the cover if needed.
create or replace function public.remove_gym_photo(p_photo_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_photo public.gym_photos;
begin
  select * into v_photo from public.gym_photos where id = p_photo_id;
  if auth.uid() is null or v_photo.id is null or not public.can_edit_gym_profile(v_photo.gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from public.gyms where id = v_photo.gym_id for update;
  delete from public.gym_photos where id = p_photo_id;
  if not exists (select 1 from public.gym_photos where gym_id = v_photo.gym_id and is_cover) then
    update public.gym_photos set is_cover = true where id = (select id from public.gym_photos where gym_id = v_photo.gym_id order by created_at, id limit 1);
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.photo_removed', 'gym', v_photo.gym_id, jsonb_build_object('photo_id', p_photo_id));
  return v_photo.path;
end;
$$;

-- Machines per category. Members cannot read devices while their camera is off, but the number is no secret.
create or replace function public.gym_device_counts(p_gym_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('category', category, 'count', n) order by n desc, category), '[]'::jsonb)
  from (select category, count(*) as n from public.gym_devices d
        where d.gym_id = p_gym_id and exists (select 1 from public.gyms g where g.id = p_gym_id
          and ((g.status = 'approved' and (not g.is_test or public.can_see_test_gyms())) or public.can_manage_gym(g.id)))
        group by category) c;
$$;

-- Storage: file names start with the studio's id.
create or replace function public.gym_photo_gym_id(p_name text)
returns uuid language sql immutable set search_path = public as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(jpg|png|webp)$' then split_part(p_name, '/', 1)::uuid end;
$$;
create or replace function public.can_write_gym_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.uid() is not null and public.can_edit_gym_profile(public.gym_photo_gym_id(p_name)), false);
$$;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public) values ('gym-photos', 'gym-photos', false) on conflict (id) do update set public = false;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
      execute $q$update storage.buckets set file_size_limit = 5242880 where id = 'gym-photos'$q$;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
      execute $q$update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'gym-photos'$q$;
    end if;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists gym_photos_object_select on storage.objects';
    -- Registered photos of a visible studio (gym_photos has its own read rule), and files of the own studio.
    execute $q$create policy gym_photos_object_select on storage.objects for select to authenticated
      using (bucket_id = 'gym-photos' and (public.can_write_gym_photo(name) or exists (select 1 from public.gym_photos p where p.path = name)))$q$;
    execute 'drop policy if exists gym_photos_object_insert on storage.objects';
    execute $q$create policy gym_photos_object_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'gym-photos' and public.can_write_gym_photo(name))$q$;
  end if;
end;
$$;

revoke all on function public.set_gym_amenities(uuid, text[]) from public, anon;
revoke all on function public.add_gym_photo(uuid, text) from public, anon;
revoke all on function public.set_gym_cover_photo(uuid) from public, anon;
revoke all on function public.remove_gym_photo(uuid) from public, anon;
revoke all on function public.gym_device_counts(uuid) from public, anon;
revoke all on function public.can_write_gym_photo(text) from public, anon;
grant execute on function public.set_gym_amenities(uuid, text[]) to authenticated;
grant execute on function public.add_gym_photo(uuid, text) to authenticated;
grant execute on function public.set_gym_cover_photo(uuid) to authenticated;
grant execute on function public.remove_gym_photo(uuid) to authenticated;
grant execute on function public.gym_device_counts(uuid) to authenticated;
grant execute on function public.can_write_gym_photo(text) to authenticated;
