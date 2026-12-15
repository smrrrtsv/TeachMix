import Dexie, { type Table } from 'dexie'
import type { WorksheetMaterial } from './types'

class WorksheetDatabase extends Dexie {
  materials!: Table<WorksheetMaterial, string>

  constructor() {
    super('worksheet-studio')
    this.version(1).stores({ materials: 'id, updatedAt, type, subject' })
  }
}

export const database = new WorksheetDatabase()
