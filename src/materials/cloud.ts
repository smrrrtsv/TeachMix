import { client } from '../lib/supabase'
import { database } from './database'
import type { WorksheetMaterial } from './types'

function fields(doc: WorksheetMaterial) {
  return { title: doc.title, subject: doc.subject, format: doc.type, content: doc, updated_at: doc.updatedAt }
}

export async function listMaterials(owner: string) {
  const docs: WorksheetMaterial[] = []
  const imported = new Set<string>()
  for (;;) {
    const { data, error } = await client().from('materials').select('content,local_id')
      .eq('owner_id', owner).order('updated_at', { ascending: false }).order('id')
      .range(docs.length, docs.length + 49)
    if (error) throw error
    if (!data.length) return { docs, imported }
    for (const row of data) {
      docs.push(row.content as WorksheetMaterial)
      if (row.local_id) imported.add(row.local_id)
    }
  }
}

export async function createMaterial(owner: string, doc: WorksheetMaterial) {
  const { error } = await client().from('materials').insert({
    ...fields(doc), owner_id: owner, id: doc.id, created_at: doc.createdAt,
  })
  if (error) throw error
}

export async function updateMaterial(owner: string, doc: WorksheetMaterial) {
  const { error } = await client().from('materials').update(fields(doc))
    .eq('owner_id', owner).eq('id', doc.id).select('id').single()
  if (error) throw error
}

export async function removeMaterial(owner: string, id: string) {
  const { error } = await client().from('materials').delete()
    .eq('owner_id', owner).eq('id', id).select('id').single()
  if (error) throw error
}

export async function pendingLocal(imported: Set<string>) {
  const keys = await database.materials.toCollection().primaryKeys()
  return keys.filter(key => !imported.has(key))
}

export async function importLocal(owner: string, keys: string[]) {
  for (const localId of keys) {
    const local = await database.materials.get(localId)
    if (!local) continue
    const doc = { ...local, id: crypto.randomUUID() }
    const { error } = await client().from('materials').upsert({
      ...fields(doc), owner_id: owner, id: doc.id, created_at: doc.createdAt, local_id: localId,
    }, { onConflict: 'owner_id,local_id', ignoreDuplicates: true })
    if (error) throw error
  }
}
