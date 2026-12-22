-- The one administrator that some older tests expect to exist (they look it up by this address).
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'email@trifti.ch');
update public.profiles set role = 'platform_admin' where id = '00000000-0000-4000-8000-000000000001';
