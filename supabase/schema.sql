begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 120),
  subject text not null default '' check (length(subject) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  format text not null check (format = 'worksheet'),
  subject text not null default '',
  content jsonb not null,
  visibility text not null default 'private' check (visibility in ('private','unlisted','public')),
  local_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, local_id),
  check (jsonb_typeof(content) = 'object' and content @> jsonb_build_object(
    'id', id::text, 'title', title, 'type', format, 'subject', subject
  ) and jsonb_typeof(content->'pages') is not distinct from 'array')
);
create index if not exists materials_owner_updated on public.materials(owner_id, updated_at desc);

create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, material_id)
);
create index if not exists favorites_material on public.favorites(material_id);

create or replace function public.worksheet_new_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public.worksheet_new_profile() from public, anon, authenticated;
drop trigger if exists worksheet_new_profile on auth.users;
create trigger worksheet_new_profile after insert on auth.users
for each row execute function public.worksheet_new_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create or replace function public.worksheet_profile_timestamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.worksheet_profile_timestamp() from public, anon, authenticated;
drop trigger if exists worksheet_profile_timestamp on public.profiles;
create trigger worksheet_profile_timestamp before update on public.profiles
for each row execute function public.worksheet_profile_timestamp();

alter table public.profiles enable row level security;
alter table public.materials enable row level security;
alter table public.favorites enable row level security;

revoke all on public.profiles, public.materials, public.favorites from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select, update(display_name, subject) on public.profiles to authenticated;
grant select, insert, delete, update(title, format, subject, content, updated_at) on public.materials to authenticated;
grant select, insert, delete on public.favorites to authenticated;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for all to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists own_materials on public.materials;
create policy own_materials on public.materials for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists own_favorites on public.favorites;
create policy own_favorites on public.favorites for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.materials m where m.id = material_id and m.owner_id = (select auth.uid())
));
commit;
