export const EQUIPMENT_TYPES = [
  { id: 'pump', label: 'Pump', legend: 'Pump', color: '#4c8dff', ink: '#ffffff' },
  { id: 'exchanger', label: 'Exchanger', legend: 'Exchanger', color: '#f39a2e', ink: '#ffffff' },
  { id: 'vessel', label: 'Vessel / drum', legend: 'Vessel / drum', color: '#3dce57', ink: '#ffffff' },
  { id: 'control_valve', label: 'Control valve', legend: 'Control valve', color: '#f2c200', ink: '#1c1402' },
  { id: 'safety_shower', label: 'Safety shower', legend: 'Safety shower', color: '#ff7eb3', ink: '#ffffff' },
  { id: 'fire_protection', label: 'Fire protection', legend: 'Fire protection', color: '#ff5d52', ink: '#ffffff' },
  { id: 'stairs', label: 'Stairs / ladder', legend: 'Stairs', color: '#8e95a8', ink: '#ffffff' },
  { id: 'instrument', label: 'Instrument', legend: 'Instrument', color: '#38bdf8', ink: '#ffffff' },
  { id: 'other', label: 'Other', legend: 'Other', color: '#a78bfa', ink: '#ffffff' },
] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number]['id'];

export interface TypeMeta {
  id: EquipmentType;
  label: string;
  legend: string;
  color: string;
  ink: string;
}

const TYPE_SET = new Set<string>(EQUIPMENT_TYPES.map((type) => type.id));

export function isEquipmentType(value: string): value is EquipmentType {
  return TYPE_SET.has(value);
}

export function typeMeta(id: EquipmentType): TypeMeta {
  return EQUIPMENT_TYPES.find((type) => type.id === id) ?? EQUIPMENT_TYPES[8];
}

export type DeckShape = 'square' | 'wide' | 'tall';

export interface Deck {
  id: string;
  name: string;
  order: number;
  /** Missing on older saves. Treat that as square. */
  shape?: DeckShape;
}

export function deckShape(deck: { shape?: string } | null | undefined): DeckShape {
  return deck?.shape === 'wide' || deck?.shape === 'tall' ? deck.shape : 'square';
}

/** Width divided by height. Fractions still run 0–1 across each side. */
export function deckAspect(shape: DeckShape): number {
  if (shape === 'wide') return 2;
  if (shape === 'tall') return 0.5;
  return 1;
}

export interface Edges {
  north: string;
  east: string;
  south: string;
  west: string;
}

export type EdgeKey = keyof Edges;

export const EDGE_KEYS: EdgeKey[] = ['north', 'east', 'south', 'west'];

export const DEFAULT_DECK_NAMES = ['Grade', 'Deck 1', 'Deck 2', 'Deck 3', 'Roof'];

export const DEFAULT_EDGES: Edges = {
  north: 'Pipe rack side',
  east: 'Stairs',
  south: 'Road side',
  west: 'Unit boundary',
};

export interface Module {
  id: string;
  name: string;
  order: number;
  edges: Edges;
  decks: Deck[];
  createdAt: number;
  updatedAt: number;
}

/** One record. `deckId` is the solid home deck. The span is every deck from start through end. */
export interface Equipment {
  id: string;
  moduleId: string;
  deckId: string;
  spanStartDeckId: string;
  spanEndDeckId: string;
  tag: string;
  type: EquipmentType;
  description: string;
  note: string;
  x: number;
  y: number;
  /** Width and height as fractions of the deck. Missing means the small icon. */
  w?: number;
  h?: number;
  /** Ellipse footprint. Missing means a circle only for vessels. */
  round?: boolean;
  photoIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PhotoRecord {
  id: string;
  equipmentId: string;
  createdAt: number;
  blob: Blob;
}

export interface ViewState {
  moduleId: string;
  deckId: string;
  selectedId: string | null;
}

export interface Persisted {
  modules: Module[];
  equipment: Equipment[];
  photos: PhotoRecord[];
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

export function createModule(name: string, order: number): Module {
  const now = Date.now();
  return {
    id: uid(),
    name,
    order,
    edges: { ...DEFAULT_EDGES },
    decks: DEFAULT_DECK_NAMES.map((deckName, index) => ({
      id: uid(),
      name: deckName,
      order: index,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

export function sortedDecks(module: Module): Deck[] {
  return [...module.decks].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function sortModules(modules: Module[]): Module[] {
  modules.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  for (const module of modules) module.decks = sortedDecks(module);
  return modules;
}
