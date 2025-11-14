import Dexie, { Table } from 'dexie';
import type { PageFacts, Position } from '@context-compass/engine';

export type ShortContextRecord = {
  id: string;
  facts: PageFacts;
  summary: string[];
  structure: { entities: unknown; events: unknown; task: unknown };
  position: Position;
  badges: string[];
  createdAt: number;
  revisits: number;
};

export type LongContextRecord = {
  id: string;
  text: string;
  tags: string[];
  createdAt: number;
};

export type StructureRecord = {
  id: string;
  payload: ShortContextRecord['structure'];
  createdAt: number;
};

class ContextDB extends Dexie {
  short_context!: Table<ShortContextRecord>;
  long_context!: Table<LongContextRecord>;
  structures!: Table<StructureRecord>;

  constructor() {
    super('context_compass_hex');
    this.version(1).stores({
      short_context: '&id, createdAt',
      long_context: '&id, createdAt',
      structures: '&id, createdAt'
    });
  }
}

export const db = new ContextDB();

export async function saveShort(record: ShortContextRecord) {
  await db.short_context.put(record);
}

export async function getShort(id: string) {
  return db.short_context.get(id);
}

export async function recentShort(limit = 20): Promise<ShortContextRecord[]> {
  return db.short_context.orderBy('createdAt').reverse().limit(limit).toArray();
}

export async function saveLong(record: LongContextRecord) {
  await db.long_context.put(record);
}

export async function saveStructure(record: StructureRecord) {
  await db.structures.put(record);
}

export async function latestStructure() {
  return db.structures.orderBy('createdAt').last();
}
