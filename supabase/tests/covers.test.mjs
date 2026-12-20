import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'

// Run with node --test supabase/tests/covers.test.mjs and an available PGlite
// installation, or point PGLITE_MODULE at its ESM entry file (dist/index.js).
const { PGlite } = await import(process.env.PGLITE_MODULE
  ? pathToFileURL(resolve(process.env.PGLITE_MODULE)).href
  : '@electric-sql/pglite')
const bucket = 'material-covers'

test('cover migration preserves cloud writes and protects private and referenced objects', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows
  const scalar = async (sql, params) => Object.values((await rows(sql, params))[0])[0]
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  const signIn = async id => {
    await db.exec('reset role; set role authenticated')
    await rows("select set_config('request.jwt.claim.sub', $1, false)", [id])
  }
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create table storage.buckets(
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects(
      bucket_id text references storage.buckets, name text, owner_id text, primary key(bucket_id, name)
    );
    create function storage.allow_only_operation(expected text) returns boolean language sql stable as $$
      select regexp_replace(expected, '^storage\\.', '') =
        regexp_replace(current_setting('storage.operation', true), '^storage\\.', '')
    $$;
    create function storage.allow_any_operation(expected text[]) returns boolean language sql stable as $$
      select exists (select 1 from unnest(expected) as op where storage.allow_only_operation(op))
    $$;
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
  `)
  await rows('insert into auth.users values ($1), ($2)', [a, b])
  const migrate = async name => db.exec(new TextDecoder('utf-8', { fatal: true }).decode(
    await readFile(new URL(`../${name}.sql`, import.meta.url)),
  ))
  for (const name of ['schema', '05_activities', '05_1_refinements', '05_2_trainers', '06_library']) {
    await migrate(name)
  }
  assert.equal(await scalar("select has_table_privilege('authenticated', 'materials', 'UPDATE')"), false)
  assert.equal(await scalar("select has_column_privilege('authenticated', 'materials', 'content', 'UPDATE')"), true)
  // Simulate broader grants from a deployment before applying the migration.
  await db.exec('grant insert, update on public.materials to public, anon, authenticated')
  await migrate('06_1_covers')
  for (const role of ['anon', 'authenticated']) {
    for (const action of ['INSERT', 'UPDATE']) {
      assert.equal(await scalar("select has_table_privilege($1, 'materials', $2)", [role, action]), false)
      assert.equal(await scalar("select has_column_privilege($1, 'materials', 'cover_path', $2)", [role, action]), false)
    }
  }

  // The actual SDK builds the upload/sign/remove requests. The in-memory HTTP
  // substitute executes the corresponding PostgreSQL RLS operations.
  function storageAs(actor) {
    return createClient('https://covers.test', 'local-test-key', {
      accessToken: async () => actor,
      global: { fetch: async (input, init) => {
        assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${actor}`)
        const url = new URL(input)
        const segments = url.pathname.split('/').slice(4)
        await signIn(actor)
        try {
          if (segments[0] === 'sign' && segments[1] === bucket && init.method === 'POST') {
            const path = segments.slice(2).join('/')
            await rows("select set_config('storage.operation', 'storage.object.sign', false)")
            const found = await rows('select name from storage.objects where bucket_id = $1 and name = $2', [bucket, path])
            return found.length
              ? Response.json({ signedURL: `/object/sign/${bucket}/${path}?token=mock` })
              : Response.json({ message: 'Object unavailable' }, { status: 404 })
          }
          assert.equal(segments[0], bucket)
          if (init.method === 'POST') {
            const path = segments.slice(1).join('/')
            assert.equal(new Headers(init.headers).get('x-upsert'), 'false')
            await rows("select set_config('storage.operation', 'storage.object.upload', false)")
            await rows('insert into storage.objects(bucket_id, name, owner_id) values ($1, $2, $3)', [bucket, path, actor])
            return Response.json({ Key: `${bucket}/${path}` })
          }
          assert.equal(init.method, 'DELETE')
          await rows("select set_config('storage.operation', 'storage.object.delete_many', false)")
          return Response.json(await rows('delete from storage.objects where bucket_id = $1 and name = any($2::text[]) returning name',
            [bucket, JSON.parse(init.body).prefixes]))
        } catch (error) {
          if (error.code !== '42501') throw error
          return Response.json({ message: 'Access denied' }, { status: 403 })
        }
      } },
    }).storage.from(bucket)
  }
  const storageA = storageAs(a)
  const storageB = storageAs(b)
  const initialTime = '2026-12-20T12:00:00.000Z'
  const laterTime = '2026-12-20T12:01:00.000Z'
  const draft = (title, type = 'worksheet') => ({
    id: crypto.randomUUID(), title, type, subject: 'Алгебра', pages: [], items: [],
    createdAt: initialTime, updatedAt: initialTime,
  })
  const insertFields = (owner, doc) =>
    [doc.id, owner, doc.title, doc.type, doc.subject, doc, doc.createdAt, doc.updatedAt]
  const columns = 'id,owner_id,title,format,subject,content,created_at,updated_at'
  const insert = `insert into materials(${columns})`
  const values = 'values ($1,$2,$3,$4,$5,$6,$7,$8)'
  const coverFor = id => scalar('select cover_path from materials where id = $1', [id])
  const retire = () => rows('select retire_unused_covers() as path')
  const ownDraft = draft('Урок')
  await signIn(a)
  for (const type of ['worksheet', 'cards', 'quiz', 'interactive']) {
    const doc = type === 'worksheet' ? ownDraft : draft('Урок', type)
    await rows(`${insert} ${values}`, insertFields(a, doc))
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    await rows(`insert into materials(${columns},local_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (owner_id,local_id) do nothing`, [...insertFields(a, draft('Импорт')), 'local-fixture'])
  }
  assert.equal(await scalar("select count(*) from materials where local_id = 'local-fixture'"), 1)

  const path = await scalar('select reserve_cover()')
  const upload = storage => storage.upload(path, new Blob(['fixture'], { type: 'image/webp' }), { upsert: false })
  assert.ok((await upload(storageB)).error)
  assert.equal((await upload(storageA)).error, null)
  assert.ok((await storageA.createSignedUrl(path, 120)).error)
  await rows('select set_material_cover($1, null, $2)', [ownDraft.id, path])
  assert.equal((await storageA.createSignedUrl(path, 120)).error, null)

  const otherDraft = draft('Материал B')
  await signIn(b)
  await rows(`${insert} ${values}`, insertFields(b, otherDraft))
  await assert.rejects(rows('update materials set cover_path=$1 where id=$2', [path, otherDraft.id]), { code: '42501' })
  await assert.rejects(rows(`insert into materials(${columns},cover_path) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [...insertFields(b, draft('Чужая обложка')), path]), { code: '42501' })
  await assert.rejects(rows(`${insert} ${values} on conflict(id) do update set cover_path=$9`,
    [...insertFields(b, otherDraft), path]), { code: '42501' })
  assert.equal(await coverFor(otherDraft.id), null)
  assert.ok((await storageB.createSignedUrl(path, 120)).error)

  await signIn(a)
  const edited = { ...ownDraft, title: 'Отредактированный урок', updatedAt: laterTime }
  const autosaved = await scalar(`update materials set title=$1,subject=$2,format=$3,content=$4,updated_at=$5
    where owner_id=$6 and id=$7 returning id`, [edited.title, edited.subject, edited.type, edited, laterTime, a, ownDraft.id])
  assert.equal(autosaved, ownDraft.id)
  assert.equal(await coverFor(ownDraft.id), path)
  const ownCopy = await scalar('select copy_material($1)', [ownDraft.id])
  assert.equal(ownCopy.content.title, 'Отредактированный урок (копия)')
  assert.equal(await scalar('select title from materials where id=$1', [ownCopy.content.id]), ownCopy.content.title)
  assert.equal(ownCopy.cover_path, path)
  await rows("select manage_library($1,'publish',null,$2)", [ownDraft.id, laterTime])
  const firstRevision = await scalar('select revision from library_publications where material_id=$1', [ownDraft.id])

  await signIn(b)
  const publicCopy = await scalar('select copy_material($1, $2)', [ownDraft.id, firstRevision])
  assert.equal(publicCopy.content.title, ownCopy.content.title)
  assert.equal(await scalar('select title from materials where id=$1', [publicCopy.content.id]), publicCopy.content.title)
  assert.equal(publicCopy.cover_path, path)
  assert.equal((await storageB.createSignedUrl(path, 120)).error, null)
  await rows('delete from materials where id=$1', [publicCopy.content.id])
  await signIn(a)
  await rows('select set_material_cover($1,$2,null)', [ownDraft.id, path])
  await rows('delete from materials where id=$1', [ownCopy.content.id])
  assert.deepEqual(await retire(), [])
  assert.deepEqual((await storageA.remove([path])).data, [])

  const remainingCopy = await scalar('select copy_publication($1,$2)', [ownDraft.id, firstRevision])
  await rows("select manage_library($1,'update',$2,$3)", [ownDraft.id, firstRevision, laterTime])
  assert.equal(await scalar('select cover_path from library_publications'), null)
  const newRevision = await scalar('select revision from library_publications')
  await rows("select manage_library($1,'withdraw',$2,null)", [ownDraft.id, newRevision])
  await rows('delete from materials where id=$1', [ownDraft.id])
  assert.equal(await coverFor(remainingCopy.id), path)
  assert.deepEqual(await retire(), [])
  assert.deepEqual((await storageA.remove([path])).data, [])
  assert.ok((await storageB.createSignedUrl(path, 120)).error)

  await signIn(a)
  await rows('delete from materials where id=$1', [remainingCopy.id])
  assert.deepEqual(await retire(), [{ path }])
  assert.deepEqual(await retire(), [{ path }])
  assert.ok((await storageA.createSignedUrl(path, 120)).error)
  assert.deepEqual((await storageB.remove([path])).data, [])
  assert.deepEqual((await storageA.remove([path])).data, [{ name: path }])
  assert.deepEqual(await retire(), [])
})
