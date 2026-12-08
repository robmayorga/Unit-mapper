import {
  createModule,
  sortModules,
  type Equipment,
  type Module,
  type Persisted,
  type PhotoRecord,
  type ViewState,
} from './types';

export const DB_NAME = 'unit-mapper';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Database request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Database transaction aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('Database transaction failed'));
  });
}

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('modules')) db.createObjectStore('modules', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('equipment')) db.createObjectStore('equipment', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('photos')) {
        const photos = db.createObjectStore('photos', { keyPath: 'id' });
        photos.createIndex('byEquipment', 'equipmentId');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Could not open the map database'));
    };
  });
  return dbPromise;
}

export async function putModule(module: Module): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('modules', 'readwrite');
  tx.objectStore('modules').put(module);
  await transactionDone(tx);
}

export async function putEquipment(item: Equipment): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('equipment', 'readwrite');
  tx.objectStore('equipment').put(item);
  await transactionDone(tx);
}

export async function putPhotoAndEquipment(photo: PhotoRecord, item: Equipment): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['photos', 'equipment'], 'readwrite');
  tx.objectStore('photos').put(photo);
  tx.objectStore('equipment').put(item);
  await transactionDone(tx);
}

export async function deletePhotoAndSave(item: Equipment, photoId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['photos', 'equipment'], 'readwrite');
  tx.objectStore('photos').delete(photoId);
  tx.objectStore('equipment').put(item);
  await transactionDone(tx);
}

export async function deleteEquipment(item: Equipment): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['equipment', 'photos'], 'readwrite');
  tx.objectStore('equipment').delete(item.id);
  for (const photoId of item.photoIds) tx.objectStore('photos').delete(photoId);
  await transactionDone(tx);
}

export interface Edits {
  modules?: Module[];
  deleteModuleIds?: string[];
  upsertEquipment?: Equipment[];
  deleteEquipment?: Equipment[];
}

export async function applyEdits(edits: Edits): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['modules', 'equipment', 'photos'], 'readwrite');
  const modules = tx.objectStore('modules');
  const equipment = tx.objectStore('equipment');
  const photos = tx.objectStore('photos');
  for (const module of edits.modules ?? []) modules.put(module);
  for (const id of edits.deleteModuleIds ?? []) modules.delete(id);
  for (const item of edits.upsertEquipment ?? []) equipment.put(item);
  for (const item of edits.deleteEquipment ?? []) {
    equipment.delete(item.id);
    for (const photoId of item.photoIds) photos.delete(photoId);
  }
  await transactionDone(tx);
}

export async function getPhoto(id: string): Promise<PhotoRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction('photos', 'readonly');
  const photo = await request<PhotoRecord | undefined>(tx.objectStore('photos').get(id));
  await transactionDone(tx);
  return photo;
}

export async function putMeta(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  await transactionDone(tx);
}

export async function loadState(): Promise<{
  modules: Module[];
  equipment: Equipment[];
  view: ViewState | null;
}> {
  const db = await openDb();
  const readModules = db.transaction('modules', 'readonly');
  let modules = await request<Module[]>(readModules.objectStore('modules').getAll());
  await transactionDone(readModules);
  if (modules.length === 0) {
    const first = createModule('Module 1', 0);
    await putModule(first);
    modules = [first];
  }
  const readRest = db.transaction(['equipment', 'meta'], 'readonly');
  // Queue both reads before awaiting so the transaction stays active.
  const equipmentReq = readRest.objectStore('equipment').getAll();
  const viewReq = readRest.objectStore('meta').get('view');
  const equipment = await request<Equipment[]>(equipmentReq);
  const view = await request<ViewState | undefined>(viewReq);
  await transactionDone(readRest);
  return { modules: sortModules(modules), equipment, view: view ?? null };
}

export async function loadEverything(): Promise<Persisted> {
  const db = await openDb();
  const tx = db.transaction(['modules', 'equipment', 'photos'], 'readonly');
  const modulesReq = tx.objectStore('modules').getAll();
  const equipmentReq = tx.objectStore('equipment').getAll();
  const photosReq = tx.objectStore('photos').getAll();
  const modules = await request<Module[]>(modulesReq);
  const equipment = await request<Equipment[]>(equipmentReq);
  const photos = await request<PhotoRecord[]>(photosReq);
  await transactionDone(tx);
  return { modules: sortModules(modules), equipment, photos };
}

export async function writeAll(data: Persisted): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['modules', 'equipment', 'photos'], 'readwrite');
  const modules = tx.objectStore('modules');
  const equipment = tx.objectStore('equipment');
  const photos = tx.objectStore('photos');
  modules.clear();
  equipment.clear();
  photos.clear();
  for (const module of data.modules) modules.put(module);
  for (const item of data.equipment) equipment.put(item);
  for (const photo of data.photos) photos.put(photo);
  await transactionDone(tx);
}
