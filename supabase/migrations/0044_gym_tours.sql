-- 360° tours of a studio: one full panorama per area, with ways from one area to the next.
-- Owners and admins edit them (same rule as the profile). A published tour of an approved studio has a public page;
-- until then only the studio's own editors see it. Files live in the private bucket 'gym-tours' under
-- '<gym_id>/<scene_id>.jpg' (full size) and '<gym_id>/<scene_id>-s.jpg' (preview); the server hands out short-lived links.
-- Safe to run more than once.

create table if not exists public.gym_tours (
  gym_id uuid primary key references public.gyms(id) on delete cascade,
  published boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.gym_tour_scenes (
  id uuid primary key,
  gym_id uuid not null references public.gym_tours(gym_id) on delete cascade,
  position integer not null,
  title text not null check (char_length(title) between 2 and 40),
  description text not null default '' check (char_length(description) <= 240),
  start_yaw numeric(5,1) not null default 0 check (start_yaw between -180 and 180),
  links jsonb not null default '[]'
);
create index if not exists gym_tour_scenes_gym_idx on public.gym_tour_scenes(gym_id, position);
alter table public.gym_tours enable row level security;
alter table public.gym_tour_scenes enable row level security;
revoke all on public.gym_tours, public.gym_tour_scenes from public, anon, authenticated;
-- Members only need to know that a tour exists. The subquery runs under their own rights: visible studio, visible tour.
grant select on public.gym_tours to authenticated;
drop policy if exists gym_tours_read on public.gym_tours;
create policy gym_tours_read on public.gym_tours for select to authenticated using (published and exists (select 1 from public.gyms g where g.id = gym_id));

-- Replaces the whole tour at once, so visitors never see half of a change.
create or replace function public.save_gym_tour(p_gym_id uuid, p_published boolean, p_scenes jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids text[]; v_scene jsonb; v_link jsonb; v_links jsonb; v_position integer := 0; v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_published is null or p_scenes is null or jsonb_typeof(p_scenes) <> 'array' or jsonb_array_length(p_scenes) > 15 then raise exception 'invalid_tour' using errcode = '22023'; end if;
  if p_published and jsonb_array_length(p_scenes) = 0 then raise exception 'tour_empty' using errcode = 'P0001'; end if;
  perform 1 from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(s ->> 'id'), '{}') into v_ids from jsonb_array_elements(p_scenes) s;
  if exists (select 1 from unnest(v_ids) i where i is null or i !~ v_uuid) or (select count(distinct i) from unnest(v_ids) i) <> cardinality(v_ids) then raise exception 'invalid_tour' using errcode = '22023'; end if;
  if exists (select 1 from public.gym_tour_scenes where id = any (v_ids::uuid[]) and gym_id <> p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;

  insert into public.gym_tours (gym_id, published, updated_by) values (p_gym_id, p_published, auth.uid())
  on conflict (gym_id) do update set published = excluded.published, updated_by = excluded.updated_by, updated_at = now();
  delete from public.gym_tour_scenes where gym_id = p_gym_id;
  for v_scene in select * from jsonb_array_elements(p_scenes) loop
    v_links := '[]';
    if jsonb_typeof(coalesce(v_scene -> 'links', '[]')) <> 'array' or jsonb_array_length(coalesce(v_scene -> 'links', '[]')) > 14 then raise exception 'invalid_tour' using errcode = '22023'; end if;
    for v_link in select * from jsonb_array_elements(coalesce(v_scene -> 'links', '[]')) loop
      if v_link ->> 'to' is null or not (v_link ->> 'to' = any (v_ids)) or v_link ->> 'to' = v_scene ->> 'id'
        or jsonb_typeof(v_link -> 'yaw') is distinct from 'number' or jsonb_typeof(v_link -> 'pitch') is distinct from 'number'
        or abs((v_link ->> 'yaw')::numeric) > 180 or abs((v_link ->> 'pitch')::numeric) > 90 then raise exception 'invalid_tour' using errcode = '22023'; end if;
      v_links := v_links || jsonb_build_object('to', v_link ->> 'to', 'yaw', round((v_link ->> 'yaw')::numeric, 1), 'pitch', round((v_link ->> 'pitch')::numeric, 1));
    end loop;
    begin
      insert into public.gym_tour_scenes (id, gym_id, position, title, description, start_yaw, links)
      values ((v_scene ->> 'id')::uuid, p_gym_id, v_position, btrim(v_scene ->> 'title'), btrim(coalesce(v_scene ->> 'description', '')), coalesce((v_scene ->> 'startYaw')::numeric, 0), v_links);
    exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'invalid_tour' using errcode = '22023';
    end;
    v_position := v_position + 1;
  end loop;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'gym.tour_saved', 'gym', p_gym_id, jsonb_build_object('published', p_published, 'scenes', v_position));
end;
$$;

create or replace function public.gym_tour_json(p_gym_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('gymId', g.id, 'slug', g.slug, 'name', g.name, 'city', coalesce(g.city, ''), 'published', coalesce(t.published, false),
    'public', coalesce(t.published, false) and g.status = 'approved' and not g.is_test,
    'scenes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'description', s.description, 'startYaw', s.start_yaw, 'links', s.links) order by s.position), '[]'::jsonb) from public.gym_tour_scenes s where s.gym_id = g.id))
  from public.gyms g left join public.gym_tours t on t.gym_id = g.id where g.id = p_gym_id;
$$;

-- For the editor and for the preview of an unpublished tour.
create or replace function public.gym_tour_for_editor(p_gym_id uuid default null, p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := coalesce(p_gym_id, (select id from public.gyms where slug = p_slug));
begin
  if auth.uid() is null or v_gym is null or not public.can_edit_gym_profile(v_gym) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return public.gym_tour_json(v_gym);
end;
$$;

-- For the public page, read by the server only. Null unless the tour is published and the studio approved.
create or replace function public.public_gym_tour(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select t from (select public.gym_tour_json(g.id) as t from public.gyms g where g.slug = p_slug) x where (t ->> 'public')::boolean;
$$;

create or replace function public.can_write_gym_tour_file(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-s)?\.jpg$'
    then auth.uid() is not null and public.can_edit_gym_profile(split_part(p_name, '/', 1)::uuid) end, false);
$$;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public) values ('gym-tours', 'gym-tours', false) on conflict (id) do update set public = false;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
      execute $q$update storage.buckets set file_size_limit = 8388608 where id = 'gym-tours'$q$;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
      execute $q$update storage.buckets set allowed_mime_types = array['image/jpeg'] where id = 'gym-tours'$q$;
    end if;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists gym_tours_object_select on storage.objects';
    execute $q$create policy gym_tours_object_select on storage.objects for select to authenticated using (bucket_id = 'gym-tours' and public.can_write_gym_tour_file(name))$q$;
    execute 'drop policy if exists gym_tours_object_insert on storage.objects';
    execute $q$create policy gym_tours_object_insert on storage.objects for insert to authenticated with check (bucket_id = 'gym-tours' and public.can_write_gym_tour_file(name))$q$;
  end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['save_gym_tour(uuid,boolean,jsonb)', 'gym_tour_json(uuid)', 'gym_tour_for_editor(uuid,text)', 'public_gym_tour(text)', 'can_write_gym_tour_file(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to %s', f, case when f like 'public_gym_tour%' or f like 'gym_tour_json%' then 'service_role' else 'authenticated' end);
  end loop;
end $$;
