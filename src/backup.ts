import { normalizeItem } from './span';
import {
  DEFAULT_EDGES,
  EDGE_KEYS,
  isEquipmentType,
  sortModules,
  uid,
  clamp,
  type Deck,
  type DeckShape,
  type Edges,
  type Equipment,
  type Module,
  type Persisted,
  type PhotoRecord,
} from './types';

export async function toBackupJson(data: Persisted): Promise<string> {
  const photos = [];
  for (const photo of data.photos) {
    photos.push({
      id: photo.id,
      equipmentId: photo.equipmentId,
      createdAt: photo.createdAt,
      mime: photo.blob.type || 'image/jpeg',
      dataBase64: await blobToBase64(photo.blob),
    });
  }
  return JSON.stringify(
    {
      app: 'unit-mapper',
      version: 1,
      exportedAt: new Date().toISOString(),
      modules: data.modules,
      equipment: data.equipment,
      photos,
    },
    null,
    2,
  );
}

export function parseBackup(text: string): Persisted {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Unit Mapper backup.");
  }
  if (!raw || typeof raw !== 'object') throw new Error("That file isn't a Unit Mapper backup.");
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'unit-mapper') throw new Error("That file isn't a Unit Mapper backup.");
  if (obj.version !== 1) throw new Error('This backup is from a different version of Unit Mapper.');
  if (!Array.isArray(obj.modules) || !Array.isArray(obj.equipment) || !Array.isArray(obj.photos)) {
    throw new Error("That file isn't a Unit Mapper backup.");
  }
  const modules = obj.modules.map(readModule).filter((module): module is Module => module !== null);
  const equipment = obj.equipment.map(readEquipment).filter((item): item is Equipment => item !== null);
  const photos = obj.photos.map(readPhoto).filter((photo): photo is PhotoRecord => photo !== null);
  return repair({ modules, equipment, photos });
}

/** Keep phone-only records. When both copies share an id, the later edit wins, and photos from both are kept. */
export function mergePersisted(local: Persisted, incoming: Persisted): Persisted {
  const modules = mergeModules(local.modules, incoming.modules);
  const equipment = mergeEquipment(local.equipment, incoming.equipment);
  const photos = mergePhotos(local.photos, incoming.photos);
  return repair({ modules, equipment, photos });
}

export function repair(data: Persisted): Persisted {
  const modules = sortModules(
    data.modules.map((module) => {
      const copy = structuredClone(module);
      if (!copy.decks.length) copy.decks = [{ id: uid(), name: 'Deck 1', order: 0 }];
      copy.decks = [...copy.decks].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      copy.decks.forEach((deck, index) => {
        deck.order = index;
      });
      copy.edges = normalizeEdges(copy.edges);
      return copy;
    }),
  );
  const byId = new Map(modules.map((module) => [module.id, module]));
  const equipment: Equipment[] = [];
  for (const item of data.equipment) {
    const module = byId.get(item.moduleId);
    if (!module) continue;
    const fixed = normalizeItem(module, structuredClone(item));
    if (!fixed) continue;
    fixed.x = clamp(fixed.x, 0, 1);
    fixed.y = clamp(fixed.y, 0, 1);
    equipment.push(fixed);
  }
  const referenced = new Set(equipment.flatMap((item) => item.photoIds));
  const photos = data.photos.filter((photo) => referenced.has(photo.id));
  const have = new Set(photos.map((photo) => photo.id));
  for (const item of equipment) item.photoIds = item.photoIds.filter((id) => have.has(id));
  return { modules, equipment, photos };
}

function mergeModules(local: Module[], incoming: Module[]): Module[] {
  const map = new Map(local.map((module) => [module.id, structuredClone(module)]));
  let nextOrder = local.reduce((max, module) => Math.max(max, module.order), -1);
  for (const inc of incoming) {
    const current = map.get(inc.id);
    if (!current) {
      const copy = structuredClone(inc);
      copy.order = ++nextOrder;
      map.set(copy.id, copy);
      continue;
    }
    const backupNewer = inc.updatedAt > current.updatedAt;
    const primary = structuredClone(backupNewer ? inc : current);
    const secondary = backupNewer ? current : inc;
    const seen = new Set(primary.decks.map((deck) => deck.id));
    const decks = primary.decks.map((deck) => ({ ...deck }));
    for (const deck of secondary.decks) {
      if (!seen.has(deck.id)) decks.push({ ...deck });
    }
    decks.forEach((deck, index) => {
      deck.order = index;
    });
    primary.decks = decks;
    primary.order = current.order;
    primary.updatedAt = Math.max(current.updatedAt, inc.updatedAt);
    primary.createdAt = Math.min(current.createdAt || primary.createdAt, inc.createdAt || primary.createdAt);
    map.set(primary.id, primary);
  }
  return [...map.values()];
}

function mergeEquipment(local: Equipment[], incoming: Equipment[]): Equipment[] {
  const map = new Map(local.map((item) => [item.id, structuredClone(item)]));
  for (const inc of incoming) {
    const current = map.get(inc.id);
    if (!current) {
      map.set(inc.id, structuredClone(inc));
      continue;
    }
    const preferIncoming = inc.updatedAt > current.updatedAt;
    const winner = structuredClone(preferIncoming ? inc : current);
    winner.photoIds = [...new Set([...current.photoIds, ...inc.photoIds])];
    winner.createdAt = Math.min(current.createdAt || winner.createdAt, inc.createdAt || winner.createdAt);
    winner.updatedAt = Math.max(current.updatedAt, inc.updatedAt);
    map.set(winner.id, winner);
  }
  return [...map.values()];
}

function mergePhotos(local: PhotoRecord[], incoming: PhotoRecord[]): PhotoRecord[] {
  const map = new Map(local.map((photo) => [photo.id, photo]));
  for (const photo of incoming) {
    if (!map.has(photo.id)) map.set(photo.id, photo);
  }
  return [...map.values()];
}

function readModule(value: unknown): Module | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id) return null;
  const name = clip(obj.name, 60) || 'Module';
  const decks = Array.isArray(obj.decks) ? obj.decks.map(readDeck).filter((deck): deck is Deck => deck !== null) : [];
  const now = Date.now();
  return {
    id: obj.id,
    name,
    order: numberOr(obj.order, 0),
    edges: normalizeEdges(obj.edges),
    decks,
    createdAt: numberOr(obj.createdAt, 0),
    updatedAt: numberOr(obj.updatedAt, now),
  };
}

function readDeck(value: unknown): Deck | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id) return null;
  const deck: Deck = {
    id: obj.id,
    name: clip(obj.name, 60) || 'Deck',
    order: numberOr(obj.order, 0),
  };
  const shape = readShape(obj.shape);
  if (shape) deck.shape = shape;
  return deck;
}

function readFootprint(obj: Record<string, unknown>): { w?: number; h?: number; round?: boolean } {
  const w = readUnitFraction(obj.w);
  const h = readUnitFraction(obj.h);
  const footprint: { w?: number; h?: number; round?: boolean } = {};
  if (w !== undefined && h !== undefined) {
    footprint.w = w;
    footprint.h = h;
  }
  if (obj.round === true || obj.round === false) footprint.round = obj.round;
  return footprint;
}

function readUnitFraction(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1) return undefined;
  return value;
}

function readShape(value: unknown): DeckShape | undefined {
  if (value === 'square' || value === 'wide' || value === 'tall') return value;
  return undefined;
}

function readEquipment(value: unknown): Equipment | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id) return null;
  if (typeof obj.moduleId !== 'string' || !obj.moduleId) return null;
  const tag = clip(obj.tag, 40);
  if (!tag) return null;
  const type = typeof obj.type === 'string' && isEquipmentType(obj.type) ? obj.type : 'other';
  const deckId = typeof obj.deckId === 'string' && obj.deckId ? obj.deckId : '';
  if (!deckId) return null;
  const spanStart = typeof obj.spanStartDeckId === 'string' && obj.spanStartDeckId ? obj.spanStartDeckId : deckId;
  const spanEnd = typeof obj.spanEndDeckId === 'string' && obj.spanEndDeckId ? obj.spanEndDeckId : deckId;
  const now = Date.now();
  return {
    id: obj.id,
    moduleId: obj.moduleId,
    deckId,
    spanStartDeckId: spanStart,
    spanEndDeckId: spanEnd,
    tag,
    type,
    description: clip(obj.description, 200),
    note: clip(obj.note, 500),
    x: numberOr(obj.x, 0.5),
    y: numberOr(obj.y, 0.5),
    ...readFootprint(obj),
    photoIds: Array.isArray(obj.photoIds) ? obj.photoIds.filter((id): id is string => typeof id === 'string') : [],
    createdAt: numberOr(obj.createdAt, 0),
    updatedAt: numberOr(obj.updatedAt, now),
  };
}

function readPhoto(value: unknown): PhotoRecord | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.dataBase64 !== 'string' || typeof obj.equipmentId !== 'string') return null;
  const mime = typeof obj.mime === 'string' && obj.mime ? obj.mime : 'image/jpeg';
  try {
    return {
      id: obj.id,
      equipmentId: obj.equipmentId,
      createdAt: numberOr(obj.createdAt, 0),
      blob: base64ToBlob(obj.dataBase64, mime),
    };
  } catch {
    return null;
  }
}

function normalizeEdges(value: unknown): Edges {
  const obj = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const edges = { ...DEFAULT_EDGES };
  for (const key of EDGE_KEYS) edges[key] = clip(obj[key], 40) || DEFAULT_EDGES[key];
  return edges;
}

function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x1000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function backupFilename(date = new Date()): string {
  return `unit-mapper-backup-${date.toISOString().slice(0, 10)}.json`;
}

export async function shareOrDownload(filename: string, contents: string): Promise<'shared' | 'downloaded'> {
  const file = new File([contents], filename, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  // Automated browsers report canShare and then leave share() pending. A real phone uses the share sheet.
  if (!navigator.webdriver && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Unit Mapper backup' });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
