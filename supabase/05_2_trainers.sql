begin;

-- Keep draft-only fields out of both columns of the public exercise.
create or replace function public.trainer_entries(entries jsonb, minimum int, gaps boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  result jsonb := '[]';
  r jsonb;
  label jsonb;
  labels text[] := '{}';
  rendered text;
  formula record;
begin
  if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries)<minimum
    or jsonb_array_length(entries)<>(select count(distinct value->>'id') from jsonb_array_elements(entries))
    then raise exception 'Invalid entries'; end if;
  for r in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(r->'id') is distinct from 'string' or public.activity_normalize(r->>'id')=''
      then raise exception 'Invalid entry ID'; end if;
    label := '{}'::jsonb;
    if not gaps then
      label := public.activity_text(r);
      rendered := label->>'content';
      for formula in select * from jsonb_each_text(label->'formulas') loop
        rendered := replace(rendered,formula.key,formula.value);
      end loop;
      rendered := regexp_replace(rendered,'^[[:space:] ]+|[[:space:] ]+$','','g');
      if rendered=any(labels) then raise exception 'Duplicate entry'; end if;
      labels := array_append(labels,rendered);
    end if;
    result := result || jsonb_build_array(label || jsonb_build_object('id',r->>'id'));
  end loop;
  return result;
end $$;
revoke all on function public.trainer_entries(jsonb,int,boolean) from public, anon, authenticated;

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
  settings jsonb := '{}';
  mode_name text;
  minutes jsonb;
  entries jsonb;
  targets jsonb;
  hint jsonb;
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
  if doc->>'type'='interactive' then
    mode_name := coalesce(doc->>'mode','learning');
    minutes := coalesce(doc->'minutes','5'::jsonb);
    if mode_name not in ('learning','challenge') or jsonb_typeof(minutes)<>'number'
      or minutes::text !~ '^[1-9][0-9]{0,2}$' or minutes::int>120
      then raise exception 'Invalid trainer settings'; end if;
    settings := jsonb_build_object('mode',mode_name,'minutes',minutes);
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
      hint := null;
      if mode_name is not null and public.activity_normalize(q->'hint'->>'content')<>'' then
        hint := public.activity_text(q->'hint');
        if mode_name='learning' then item := item || jsonb_build_object('hint',hint); end if;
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
      elsif mode_name is not null and q->>'kind' in ('matching','sequence','classification','gaps') then
        entries := public.trainer_entries(q->'rows',
          case when q->>'kind' in ('classification','gaps') then 1 else 2 end, q->>'kind'='gaps');
        n := jsonb_array_length(entries);
        if q->>'kind' in ('matching','classification') then
          targets := public.trainer_entries(q->'targets',2);
          if exists(select from jsonb_array_elements(entries) e, jsonb_array_elements(targets) t
            where e->>'id'=t->>'id') then raise exception 'Duplicate ID'; end if;
          if q->>'kind'='matching' then
            if jsonb_array_length(targets)<>n then raise exception 'Unpaired entries'; end if;
            select jsonb_agg(value->'id' order by ord), jsonb_agg(value order by random())
              into c, targets from jsonb_array_elements(targets) with ordinality as t(value,ord);
          end if;
          item := item || jsonb_build_object('targets',targets);
        end if;
        if q->>'kind'='sequence' then
          -- Randomize before publishing so the stored view does not encode the key.
          select jsonb_agg(value->'id' order by ord), jsonb_agg(value order by random())
            into c, entries from jsonb_array_elements(entries) with ordinality as e(value,ord);
        elsif q->>'kind' in ('classification','gaps') then
          if q->>'kind'='gaps' and (select count(*) from regexp_matches(q->'front'->>'content','\[\]','g'))<>n then raise exception 'Invalid gaps'; end if;
          if q->>'kind'='classification' then
            select jsonb_agg(value order by random()) into entries from jsonb_array_elements(entries);
          end if;
          select jsonb_agg(q->'solutions'->(value->>'id') order by ord)
            into c from jsonb_array_elements(entries) with ordinality as e(value,ord);
          if exists(select from jsonb_array_elements(c) s where jsonb_typeof(s)<>'string'
            or public.activity_normalize(s #>> '{}')=''
            or (q->>'kind'='classification' and not exists(
              select from jsonb_array_elements(targets) t where t->'id'=s)))
            then raise exception 'Invalid solution'; end if;
        end if;
        item := item || jsonb_build_object('rows',entries);
      else raise exception 'Invalid kind';
      end if;
      item := item || jsonb_build_object('kind',q->>'kind','options',opts,'points',q->'points');
      keys_list := keys_list || jsonb_build_array(jsonb_build_object('correct',c,'explanation',q->>'explanation')
        || case when mode_name='challenge' then jsonb_build_object('hint',hint) else '{}'::jsonb end);
    end if;
    items := items || jsonb_build_array(item);
  end loop;
  insert into public.activity_links(material_id,view_data,answer_keys)
    values(doc_id,jsonb_build_object('title',doc->>'title','type',doc->>'type','items',items)
      || case when doc->>'type'='quiz'
         then jsonb_build_object('allowSkip',coalesce(doc->'allowSkip'='true'::jsonb,false))
         else settings end,keys_list)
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
    elsif q->>'kind' in ('matching','sequence','classification','gaps') then
      if jsonb_typeof(a)<>'array' or jsonb_array_length(a)<>jsonb_array_length(q->'rows')
        or exists(select from jsonb_array_elements(a) v
          where jsonb_typeof(v)<>'string' or public.activity_normalize(v #>> '{}')='')
        then raise exception 'Incomplete exercise'; end if;
      if q->>'kind'='gaps' then
        select bool_and(exists(
          select from regexp_split_to_table(k->'correct'->>(ord::int-1), E'\n') variant
          where public.activity_normalize(variant)=public.activity_normalize(value)
        )) into ok from jsonb_array_elements_text(a) with ordinality as submitted(value,ord);
      else
        if (q->>'kind'<>'classification' and jsonb_array_length(a)<>(
            select count(distinct value) from jsonb_array_elements(a)))
          or exists(select from jsonb_array_elements(a) v where not exists(
            select from jsonb_array_elements(case when q->>'kind'='sequence' then q->'rows' else q->'targets' end) t
            where t->'id'=v))
          then raise exception 'Invalid assignment'; end if;
        ok := a=k->'correct';
      end if;
    else
      if jsonb_typeof(a)<>'array' or jsonb_array_length(a)=0
        or (q->>'kind'='single' and jsonb_array_length(a)<>1)
        or jsonb_array_length(a)<>(select count(distinct value) from jsonb_array_elements(a))
        or exists(select from jsonb_array_elements(a) where value::text !~ '^[0-9]+$' or value::int>=jsonb_array_length(q->'options'))
        then raise exception 'Invalid selection'; end if;
      ok := a @> (k->'correct') and a <@ (k->'correct');
    end if;
    if snapshot.view_data->>'type'='interactive' then
      results := results || jsonb_build_array(jsonb_build_object('ok',ok)
        || case when ok then jsonb_build_object('explanation',k->>'explanation') else '{}'::jsonb end);
    else
      results := results || jsonb_build_array(k || jsonb_build_object('ok',ok,'skipped',a='null'::jsonb));
    end if;
    i := i+1;
  end loop;
  return results;
end $$;
revoke all on function public.submit_activity(uuid,uuid,jsonb,int) from public, anon, authenticated;
grant execute on function public.submit_activity(uuid,uuid,jsonb,int) to anon, authenticated;
commit;
