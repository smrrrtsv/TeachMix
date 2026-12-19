begin;

create or replace function public.manage_activity(doc_id uuid, operation text, expected jsonb default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  doc jsonb;
  link uuid;
  q jsonb;
  item jsonb;
  opts jsonb;
  keys_list jsonb := '[]';
  items jsonb := '[]';
  c jsonb;
  n integer;
begin
  select content into doc from public.materials
    where id=doc_id and owner_id=auth.uid() and format <> 'worksheet' for update;
  if not found then raise exception 'Unavailable'; end if;
  if operation='status' then
    select token into link from public.activity_links where material_id=doc_id;
    return link;
  elsif operation='revoke' then
    delete from public.activity_links where material_id=doc_id;
    return null;
  end if;
  if operation is distinct from 'publish' or expected is distinct from doc
     or public.activity_normalize(doc->>'title')='' or jsonb_array_length(doc->'items')=0 then
    raise exception 'Invalid or outdated document';
  end if;
  for q in select value from jsonb_array_elements(doc->'items') loop
    item := jsonb_build_object('id',jsonb_array_length(items)::text,'front',public.activity_text(q->'front'));
    if doc->>'type'='cards' then
      item := item || jsonb_build_object('back',public.activity_text(q->'back'));
    else
      if jsonb_typeof(q->'points') is distinct from 'number' or (q->>'points') !~ '^[1-9][0-9]{0,3}$'
        or (q->>'points')::int > 1000 or jsonb_typeof(q->'explanation') is distinct from 'string' then
        raise exception 'Invalid question';
      end if;
      c := q->'correct';
      opts := '[]';
      if q->>'kind'='short' then
        if jsonb_typeof(c) is distinct from 'string' or public.activity_normalize(q->>'correct')='' then
          raise exception 'Missing answer';
        end if;
      elsif q->>'kind' in ('single','multiple') then
        select jsonb_agg(public.activity_text(value) order by ord) into opts
          from jsonb_array_elements(q->'options') with ordinality as o(value,ord);
        n := jsonb_array_length(opts);
        if n is null or n<2 or n<>(select count(distinct value) from jsonb_array_elements(opts))
          or jsonb_typeof(c) is distinct from 'array' or jsonb_array_length(c)=0
          or (q->>'kind'='single' and jsonb_array_length(c)<>1)
          or jsonb_array_length(c)<>(select count(distinct value) from jsonb_array_elements(c))
          or exists(select from jsonb_array_elements(c) where value::text !~ '^[0-9]+$' or value::int>=n)
          then raise exception 'Invalid choices'; end if;
      else raise exception 'Invalid kind';
      end if;
      item := item || jsonb_build_object('kind',q->>'kind','options',opts,'points',q->'points');
      keys_list := keys_list || jsonb_build_array(jsonb_build_object('correct',c,'explanation',q->>'explanation'));
    end if;
    items := items || jsonb_build_array(item);
  end loop;
  insert into public.activity_links(material_id,view_data,answer_keys)
    values(doc_id,jsonb_build_object('title',doc->>'title','type',doc->>'type','items',items)
      || case when doc->>'type'='quiz'
         then jsonb_build_object('allowSkip',coalesce(doc->'allowSkip'='true'::jsonb,false))
         else '{}'::jsonb end,keys_list)
    on conflict(material_id) do update set view_data=excluded.view_data,answer_keys=excluded.answer_keys,
      revision=gen_random_uuid()
    returning token into link;
  return link;
end $$;
revoke all on function public.manage_activity(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.manage_activity(uuid,text,jsonb) to authenticated;

create or replace function public.submit_activity(link uuid, version_id uuid, answers jsonb, step_index int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  snapshot public.activity_links%rowtype;
  results jsonb := '[]';
  i int := coalesce(step_index,0);
  q jsonb;
  k jsonb;
  a jsonb;
  ok boolean;
begin
  select * into snapshot from public.activity_links where token=link and revision=version_id;
  if not found or jsonb_typeof(answers) is distinct from 'array' then raise exception 'Unavailable'; end if;
  if snapshot.view_data->>'type'='quiz' then
    if step_index is not null or jsonb_array_length(answers)<>jsonb_array_length(snapshot.answer_keys)
      then raise exception 'Incomplete quiz'; end if;
  elsif snapshot.view_data->>'type'='interactive' then
    if step_index is null or i<0 or i>=jsonb_array_length(snapshot.answer_keys) or jsonb_array_length(answers)<>1
      then raise exception 'Invalid step'; end if;
  else raise exception 'Invalid format';
  end if;
  for a in select value from jsonb_array_elements(answers) loop
    q := snapshot.view_data->'items'->i;
    k := snapshot.answer_keys->i;
    if a='null'::jsonb then
      if snapshot.view_data->>'type'<>'quiz'
        or snapshot.view_data->'allowSkip' is distinct from 'true'::jsonb
        then raise exception 'Missing answer'; end if;
      ok := false;
    elsif q->>'kind'='short' then
      if jsonb_typeof(a)<>'string' or public.activity_normalize(a #>> '{}')='' then raise exception 'Missing text'; end if;
      ok := public.activity_normalize(a #>> '{}')=public.activity_normalize(k->>'correct');
    else
      if jsonb_typeof(a)<>'array' or jsonb_array_length(a)=0
        or (q->>'kind'='single' and jsonb_array_length(a)<>1)
        or jsonb_array_length(a)<>(select count(distinct value) from jsonb_array_elements(a))
        or exists(select from jsonb_array_elements(a) where value::text !~ '^[0-9]+$' or value::int>=jsonb_array_length(q->'options'))
        then raise exception 'Invalid selection'; end if;
      ok := a @> (k->'correct') and a <@ (k->'correct');
    end if;
    results := results || jsonb_build_array(k || jsonb_build_object('ok',ok,'skipped',a='null'::jsonb));
    i := i+1;
  end loop;
  return results;
end $$;
revoke all on function public.submit_activity(uuid,uuid,jsonb,int) from public, anon, authenticated;
grant execute on function public.submit_activity(uuid,uuid,jsonb,int) to anon, authenticated;
commit;
