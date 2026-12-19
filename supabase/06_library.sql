begin;

create table if not exists public.library_publications (
  material_id uuid primary key references public.materials(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  published_at timestamptz not null default now(),
  author text not null,
  title text not null,
  subject text not null,
  format text not null,
  content jsonb not null
);
alter table public.library_publications enable row level security;
revoke all on public.library_publications from public, anon, authenticated;
grant select on public.library_publications to authenticated;
drop policy if exists library_read on public.library_publications;
create policy library_read on public.library_publications for select to authenticated
using ((select auth.uid()) is not null and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));

-- Existing favorites refer to owned documents. Only bookmarks of other
-- authors depend on a publication and disappear when it is withdrawn.
alter table public.favorites add column if not exists publication_id uuid
  references public.library_publications(material_id) on delete cascade
  check (publication_id = material_id);
create index if not exists favorites_publication on public.favorites(publication_id);
drop policy if exists own_favorites on public.favorites;
create policy own_favorites on public.favorites for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and (
  (publication_id is null and exists (
    select 1 from public.materials m where m.id = favorites.material_id
  )) or (
    publication_id = material_id and exists (
      select 1 from public.library_publications p where p.material_id = favorites.material_id
    ) and not exists (
      select 1 from public.materials m where m.id = favorites.material_id
    )
  )
));

-- Lock the saved draft and reject stale publication actions from other tabs.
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
    insert into public.library_publications(material_id, author, title, subject, format, content)
    values (doc_id, display_label, doc.title, doc.subject, doc.format, doc.content);
  elsif operation = 'update' then
    update public.library_publications set author = display_label, title = doc.title,
      subject = doc.subject, format = doc.format, content = doc.content,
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

-- Only the requested revision can be copied. RLS applies to both tables.
create or replace function public.copy_publication(doc_id uuid, expected uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb;
  new_id uuid := gen_random_uuid();
  stamp text := to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  insert into public.materials(id, owner_id, title, subject, format, content)
  select new_id, auth.uid(), p.title || ' (копия)', p.subject, p.format,
    p.content || jsonb_build_object('id',new_id,'title',p.title || ' (копия)','createdAt',stamp,'updatedAt',stamp)
  from public.library_publications p where p.material_id = doc_id and p.revision = expected
  returning content into result;
  if not found then raise exception 'publication unavailable'; end if;
  return result;
end;
$$;
revoke all on function public.copy_publication(uuid,uuid) from public, anon, authenticated;
grant execute on function public.copy_publication(uuid,uuid) to authenticated;
commit;
