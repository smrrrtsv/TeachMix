begin;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('material-covers', 'material-covers', false, 524288, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 524288,
  allowed_mime_types = excluded.allowed_mime_types;

create table public.cover_assets (
  path text primary key,
  owner_id uuid not null,
  created_at timestamptz not null default now(),
  attached boolean not null default false,
  retired boolean not null default false
);
alter table public.cover_assets enable row level security;
revoke all on public.cover_assets from public, anon, authenticated;
create index cover_assets_owner on public.cover_assets(owner_id, created_at);

alter table public.materials add column cover_path text references public.cover_assets(path);
alter table public.library_publications add column cover_path text references public.cover_assets(path);
create index materials_cover_path on public.materials(cover_path) where cover_path is not null;
create index publications_cover_path on public.library_publications(cover_path) where cover_path is not null;

-- Cloud CRUD continues to write the same columns. Only the RPCs may attach a cover.
-- Table grants take precedence over column grants, so revoke them first.
revoke insert, update on public.materials from public, anon, authenticated;
revoke insert (cover_path), update (cover_path) on public.materials from public, anon, authenticated;
grant insert (id, owner_id, title, format, subject, content, visibility, local_id, created_at, updated_at)
  on public.materials to authenticated;
grant update (title, format, subject, content, updated_at) on public.materials to authenticated;

create function public.cover_actor() returns uuid
language sql stable set search_path = '' as $$
  select case when not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    then auth.uid() end
$$;

create function public.reserve_cover() returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.cover_actor();
  object_path text := actor::text || '/' || gen_random_uuid()::text || '.webp';
begin
  if actor is null then raise exception 'authentication required'; end if;
  insert into public.cover_assets(path, owner_id) values (object_path, actor);
  return object_path;
end;
$$;

-- Write a new row version when adding a reference. A retirement transaction
-- with an older PostgreSQL snapshot must conflict with this write.
create function public.guard_cover_reference() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cover_path is not null then
    update public.cover_assets a set attached = true
      where a.path = new.cover_path and a.attached and not a.retired;
    if not found then raise exception 'cover unavailable'; end if;
  end if;
  return new;
end;
$$;
create trigger material_cover_reference before insert or update of cover_path on public.materials
for each row execute function public.guard_cover_reference();
create trigger publication_cover_reference before insert or update of cover_path on public.library_publications
for each row execute function public.guard_cover_reference();

create function public.set_material_cover(doc_id uuid, expected_path text, new_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.cover_actor();
  old_path text;
begin
  if actor is null then raise exception 'authentication required'; end if;
  select cover_path into old_path from public.materials
    where id = doc_id and owner_id = actor for update;
  if not found then raise exception 'material unavailable'; end if;
  if old_path is not distinct from new_path then return; end if;
  if old_path is distinct from expected_path then raise exception 'cover changed'; end if;
  if new_path is not null then
    update public.cover_assets a set attached = true where a.path = new_path
      and a.owner_id = actor and not a.attached and not a.retired
      and exists (select 1 from storage.objects o where o.bucket_id = 'material-covers'
        and o.name = a.path and o.owner_id = actor::text);
    if not found then raise exception 'upload unavailable'; end if;
  end if;
  update public.materials set cover_path = new_path where id = doc_id;
end;
$$;

create function public.cover_storage_access(object_path text, operation text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select case operation
    when 'insert' then a.owner_id = actor and not a.attached and not a.retired
    when 'delete' then a.owner_id = actor and a.retired
      and not exists (select 1 from public.materials m where m.cover_path = a.path)
      and not exists (select 1 from public.library_publications p where p.cover_path = a.path)
    when 'select' then a.attached and not a.retired and (
      exists (select 1 from public.materials m where m.cover_path = a.path and m.owner_id = actor)
      or exists (select 1 from public.library_publications p where p.cover_path = a.path)
    )
    else false end
    from public.cover_assets a cross join (select public.cover_actor() as actor) u
    where a.path = object_path and actor is not null), false)
$$;

create policy material_covers_insert on storage.objects for insert to authenticated
with check (bucket_id = 'material-covers' and storage.allow_only_operation('storage.object.upload')
  and public.cover_storage_access(name, 'insert'));
create policy material_covers_read on storage.objects for select to authenticated
using (bucket_id = 'material-covers' and (
  (storage.allow_any_operation(array['storage.object.sign','storage.object.get_authenticated'])
    and public.cover_storage_access(name, 'select'))
  or (storage.allow_only_operation('storage.object.delete_many') and public.cover_storage_access(name, 'delete'))
));
create policy material_covers_delete on storage.objects for delete to authenticated
using (bucket_id = 'material-covers' and storage.allow_only_operation('storage.object.delete_many')
  and public.cover_storage_access(name, 'delete'));

-- Permanent retirement precedes physical deletion. Failed removals can be retried.
-- Give unattached reservations time to finish uploading and attaching.
create function public.retire_unused_covers() returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.cover_actor();
  candidate record;
begin
  if actor is null then raise exception 'authentication required'; end if;
  for candidate in
    select a.path, a.retired from public.cover_assets a
    where a.owner_id = actor
      and (a.attached or a.created_at < now() - interval '1 hour')
      and not exists (select 1 from public.materials m where m.cover_path = a.path)
      and not exists (select 1 from public.library_publications p where p.cover_path = a.path)
      and (not a.retired or exists (select 1 from storage.objects o
        where o.bucket_id = 'material-covers' and o.name = a.path))
    order by a.created_at limit 50 for update of a skip locked
  loop
    -- Recheck after locking in a fresh statement, in case another transaction added a reference.
    if not candidate.retired then
      if exists (select 1 from public.materials where cover_path = candidate.path)
        or exists (select 1 from public.library_publications where cover_path = candidate.path)
      then continue; end if;
      update public.cover_assets set retired = true where path = candidate.path;
    end if;
    if exists (select 1 from storage.objects where bucket_id = 'material-covers' and name = candidate.path) then
      return next candidate.path;
    end if;
  end loop;
end;
$$;

create function public.copy_material(doc_id uuid, publication_revision uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.cover_actor();
  source record;
  result jsonb;
  new_id uuid := gen_random_uuid();
  stamp text := to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if actor is null then raise exception 'authentication required'; end if;
  if publication_revision is null then
    select title, subject, format, content, cover_path into source
      from public.materials where id = doc_id and owner_id = actor for share;
  else
    select title, subject, format, content, cover_path into source
      from public.library_publications where material_id = doc_id and revision = publication_revision for share;
  end if;
  if not found then raise exception 'material unavailable'; end if;
  insert into public.materials(id, owner_id, title, subject, format, content, cover_path)
  values (new_id, actor, source.title || ' (копия)', source.subject, source.format,
    source.content || jsonb_build_object('id',new_id,'title',source.title || ' (копия)','createdAt',stamp,'updatedAt',stamp),
    source.cover_path)
  returning jsonb_build_object('content', content, 'cover_path', cover_path) into result;
  return result;
end;
$$;

-- Keep the existing RPC usable by earlier clients.
create or replace function public.copy_publication(doc_id uuid, expected uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if expected is null then raise exception 'publication unavailable'; end if;
  return public.copy_material(doc_id, expected)->'content';
end;
$$;

revoke all on function public.cover_actor(), public.guard_cover_reference(), public.reserve_cover(),
  public.set_material_cover(uuid,text,text), public.cover_storage_access(text,text),
  public.retire_unused_covers(), public.copy_material(uuid,uuid) from public, anon, authenticated;
grant execute on function public.reserve_cover(), public.set_material_cover(uuid,text,text),
  public.cover_storage_access(text,text), public.retire_unused_covers(), public.copy_material(uuid,uuid) to authenticated;

create or replace function public.manage_library(doc_id uuid, operation text, expected uuid, draft_time text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  doc public.materials%rowtype;
  display_label text;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'authentication required'; end if;
  select * into doc from public.materials where id = doc_id and owner_id = actor for update;
  if not found then raise exception 'material unavailable'; end if;

  if operation = 'withdraw' then
    delete from public.library_publications where material_id = doc_id and revision = expected;
    if not found then raise exception 'publication changed'; end if;
    return;
  end if;
  if doc.content->>'updatedAt' is distinct from draft_time then raise exception 'draft changed'; end if;
  if btrim(doc.title) = '' then raise exception 'title required'; end if;
  select nullif(btrim(display_name),'') into display_label from public.profiles where id = actor;
  if display_label is null or display_label like '%@%' then display_label := 'Преподаватель'; end if;
  if operation = 'publish' then
    insert into public.library_publications(material_id, author, title, subject, format, content, cover_path)
    values (doc_id, display_label, doc.title, doc.subject, doc.format, doc.content, doc.cover_path);
  elsif operation = 'update' then
    update public.library_publications set author = display_label, title = doc.title,
      subject = doc.subject, format = doc.format, content = doc.content, cover_path = doc.cover_path,
      published_at = now(), revision = gen_random_uuid()
    where material_id = doc_id and revision = expected;
    if not found then raise exception 'publication changed'; end if;
  else
    raise exception 'invalid operation';
  end if;
end;
$$;
revoke all on function public.manage_library(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.manage_library(uuid,text,uuid,text) to authenticated;
commit;
