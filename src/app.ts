import { backupFilename, mergePersisted, parseBackup, shareOrDownload, toBackupJson } from './backup';
import {
  applyEdits,
  deleteEquipment,
  deletePhotoAndSave,
  getPhoto,
  loadEverything,
  loadState,
  putEquipment,
  putMeta,
  putModule,
  putPhotoAndEquipment,
  writeAll,
} from './db';
import { el } from './dom';
import { iconSpan } from './icons';
import { nearbyText, zoneLabel } from './location';
import { resizeImageFile } from './photos';
import {
  deckAbbrev,
  formatNames,
  isPassthrough,
  itemOnDeck,
  rangeBadge,
  rangeLabel,
  resolveSpan,
  resultLine,
  searchPlace,
  spanDeckList,
} from './span';
import {
  EDGE_KEYS,
  EQUIPMENT_TYPES,
  clamp,
  createModule,
  deckAspect,
  deckShape,
  sortModules,
  sortedDecks,
  typeMeta,
  uid,
  type Deck,
  type EdgeKey,
  type Equipment,
  type EquipmentType,
  type Module,
  type Persisted,
  type ViewState,
} from './types';
import {
  edgesOf,
  footprintFractions,
  hasCustomFootprint,
  iconFractions,
  isRoundFootprint,
  resizeByHandle,
  rotateFootprint,
  showFilledFootprint,
  type HandleName,
} from './footprint';
import {
  CROWDED_COUNT,
  clientToFraction,
  clampView,
  fittedView,
  hideMarkerLabel,
  markerScreenScale,
  viewForPinch,
  type MapView,
} from './viewport';

type Sheet =
  | { kind: 'modules' }
  | { kind: 'text'; title: string; label: string; value: string; maxLength: number; autocapitalize?: string; onSave: (value: string) => Promise<void> }
  | { kind: 'confirm'; title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void>; onCancel?: () => void }
  | { kind: 'equipment'; mode: 'create' | 'edit'; id?: string; x: number; y: number; tag: string; type: EquipmentType | ''; description: string; note: string; spans: boolean; spanStartId: string; spanEndId: string; primaryDeckId: string }
  | { kind: 'edges'; focus?: EdgeKey }
  | { kind: 'photo-menu' }
  | { kind: 'photo-view'; index: number; url: string }
  | { kind: 'import'; backup: Persisted; summary: string }
  | { kind: 'backup-ready' };

interface AppState {
  modules: Module[];
  equipment: Equipment[];
  moduleId: string;
  deckId: string;
  selectedId: string | null;
  placing: boolean;
  pending: { x: number; y: number } | null;
  pendingType: EquipmentType | '';
  view: 'map' | 'search';
  query: string;
  searchId: string | null;
  sheet: Sheet | null;
  photoTargetId: string | null;
  readyBackup: string | null;
  photoBlobs: Map<string, Blob>;
  pinching: boolean;
}

const state: AppState = {
  modules: [],
  equipment: [],
  moduleId: '',
  deckId: '',
  selectedId: null,
  placing: false,
  pending: null,
  pendingType: '',
  view: 'map',
  query: '',
  searchId: null,
  sheet: null,
  photoTargetId: null,
  readyBackup: null,
  photoBlobs: new Map(),
  pinching: false,
};

const deckViews = new Map<string, MapView>();
const cancelDrag = new Set<() => void>();
let ignorePlaceUntil = 0;

let renderedSheet: Sheet | null = null;
let detailGen = 0;
const thumbUrls: string[] = [];
let viewerUrl: string | null = null;
let toastTimer = 0;

const CAMERA_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22"><path fill="currentColor" d="M9 6.5 10.2 5h3.6L15 6.5h2.2A1.8 1.8 0 0 1 19 8.3v8a1.8 1.8 0 0 1-1.8 1.8H6.8A1.8 1.8 0 0 1 5 16.3v-8a1.8 1.8 0 0 1 1.8-1.8H9Zm3 9.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/></svg>`;

export async function startApp(): Promise<void> {
  try {
    const loaded = await loadState();
    state.modules = loaded.modules;
    state.equipment = loaded.equipment;
    if (loaded.view) applyView(loaded.view);
    ensureView();
    bindStatic();
    renderLegend();
    render();
    const slot = document.getElementById('map-slot');
    if (slot) new ResizeObserver(() => fitMap()).observe(slot);
    fitMap();
  } catch (err) {
    console.error(err);
    const boot = document.getElementById('boot');
    if (boot) {
      boot.hidden = false;
      boot.textContent = 'This phone blocked local storage, so maps cannot be saved here.';
    }
  }
}

function applyView(view: ViewState): void {
  state.moduleId = view.moduleId;
  state.deckId = view.deckId;
  state.selectedId = view.selectedId;
}

function ensureView(): void {
  sortModules(state.modules);
  if (!state.modules.some((module) => module.id === state.moduleId)) {
    state.moduleId = state.modules[0]?.id ?? '';
  }
  const module = currentModule();
  if (!module) {
    state.deckId = '';
    state.selectedId = null;
    return;
  }
  if (!module.decks.some((deck) => deck.id === state.deckId)) state.deckId = module.decks[0]?.id ?? '';
  if (state.selectedId && !state.equipment.some((item) => item.id === state.selectedId)) state.selectedId = null;
}

function currentModule(): Module | null {
  return state.modules.find((module) => module.id === state.moduleId) ?? null;
}

function currentDeck(): Deck | null {
  return currentModule()?.decks.find((deck) => deck.id === state.deckId) ?? null;
}

function deckById(module: Module, id: string): Deck | undefined {
  return module.decks.find((deck) => deck.id === id);
}

function itemsOn(module: Module, deckId: string): Equipment[] {
  return state.equipment.filter((item) => item.moduleId === module.id && itemOnDeck(module, item, deckId));
}

function moduleOf(item: Equipment): Module | undefined {
  return state.modules.find((module) => module.id === item.moduleId);
}

let viewWrite: Promise<void> = Promise.resolve();

function saveView(): Promise<void> {
  const view: ViewState = { moduleId: state.moduleId, deckId: state.deckId, selectedId: state.selectedId };
  viewWrite = viewWrite.then(() => putMeta('view', view), () => putMeta('view', view));
  return viewWrite;
}

function render(): void {
  const boot = document.getElementById('boot');
  if (boot) boot.hidden = true;
  const map = must('view-map');
  const search = must('view-search');
  map.hidden = state.view !== 'map';
  search.hidden = state.view !== 'search';
  if (state.view === 'map') {
    renderMap();
    void renderDetail();
  } else {
    renderSearch();
  }
  if (state.sheet !== renderedSheet) {
    renderedSheet = state.sheet;
    renderSheet();
  }
  fitMap();
}

function renderMap(): void {
  const module = currentModule();
  const deck = currentDeck();
  const has = Boolean(module && deck);
  must('map-title').hidden = !has;
  must('deck-row').hidden = !has;
  must('map-slot').hidden = !has;
  must('legend').hidden = !has;
  must('dock').hidden = !has;
  must('empty-app').hidden = has;
  const title = must('map-title');
  title.textContent = module && deck ? `${module.name} \u00b7 ${deck.name}` : '';
  const label = must('module-label');
  label.textContent = module?.name ?? 'Modules';
  must('module-open').setAttribute('aria-label', module ? `Module menu, ${module.name}` : 'Module menu');
  renderDecks(module);
  renderEdges(module);
  renderMarkers();
  renderDock();
  const card = must('map-card');
  card.classList.toggle('is-placing', state.placing);
  card.dataset.shape = deckShape(deck);
}

function renderDecks(module: Module | null): void {
  const tabs = must('deck-tabs');
  tabs.replaceChildren();
  if (!module) return;
  for (const deck of sortedDecks(module)) {
    const selected = deck.id === state.deckId;
    const tab = el('button', {
      class: 'deck-tab',
      text: deck.name,
      attrs: { type: 'button', role: 'tab', 'aria-selected': selected ? 'true' : 'false' },
    });
    tab.addEventListener('click', () => {
      state.deckId = deck.id;
      state.placing = false;
      void saveView();
      render();
    });
    tabs.append(tab);
  }
  const selected = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
  selected?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function renderEdges(module: Module | null): void {
  for (const key of EDGE_KEYS) {
    const button = must(`edge-${key}`);
    const value = module?.edges[key] ?? '';
    button.textContent = value;
    const side = key.charAt(0).toUpperCase() + key.slice(1);
    button.setAttribute('aria-label', `${side} side, ${value}`);
  }
}

function renderDock(): void {
  const hint = must('place-hint');
  const add = must('add-btn');
  hint.hidden = !state.placing;
  add.textContent = '+ Add equipment';
  add.setAttribute('aria-label', state.placing ? 'Cancel adding equipment' : '+ Add equipment');
  add.setAttribute('aria-pressed', state.placing ? 'true' : 'false');
}

function renderMarkers(): void {
  const plot = must('map-plot');
  const empty = must('map-empty');
  cancelDrag.clear();
  plot.replaceChildren();
  const module = currentModule();
  const deck = currentDeck();
  if (!module || !deck) {
    empty.hidden = true;
    return;
  }
  const items = itemsOn(module, deck.id);
  empty.hidden = items.length > 0 || state.placing || Boolean(state.pending);
  const world = el('div', { class: 'map-world', attrs: { id: 'map-world' } });
  appendMarkers(world, module, deck.id, items, { interactive: true, highlightId: null });
  if (state.pending) world.append(ghostMarker(state.pending.x, state.pending.y, state.pendingType));
  plot.append(world);
  applyZoom();
}

function appendMarkers(
  plot: HTMLElement,
  module: Module,
  deckId: string,
  items: Equipment[],
  opts: { interactive: boolean; highlightId: string | null },
): void {
  const ordered = [...items].sort(
    (a, b) => Number(isPassthrough(module, b, deckId)) - Number(isPassthrough(module, a, deckId)),
  );
  for (const item of ordered) plot.append(makeMarker(module, deckId, item, opts));
}

function makeMarker(
  module: Module,
  deckId: string,
  item: Equipment,
  opts: { interactive: boolean; highlightId: string | null },
): HTMLElement {
  const meta = typeMeta(item.type);
  const pass = isPassthrough(module, item, deckId);
  const badge = rangeBadge(module, item);
  const node = document.createElement('div');
  node.className = `marker shape-${item.type}${pass ? ' is-passthrough' : ''}${
    opts.interactive && state.selectedId === item.id ? ' is-selected' : ''
  }${opts.highlightId === item.id ? ' is-highlight' : ''}`;
  if (opts.interactive) {
    node.setAttribute('role', 'button');
    node.tabIndex = 0;
  }
  node.style.setProperty('--c', meta.color);
  node.dataset.id = item.id;
  node.dataset.tag = item.tag;
  node.dataset.passthrough = pass ? '1' : '0';
  const through = pass ? ` Passes through ${rangeLabel(module, item)}.` : '';
  node.setAttribute('aria-label', `${item.tag}. ${meta.label}.${through} Press and hold to move.`);
  const foot = el('span', { class: 'foot' });
  const icon = el('span', { class: `tile shape-${item.type}` });
  icon.style.setProperty('--c', meta.color);
  icon.style.setProperty('--ink', meta.ink);
  icon.append(iconSpan(item.type));
  foot.append(icon, el('span', { class: 'marker-label', text: item.tag }));
  node.append(foot);
  if (pass && badge) node.append(el('span', { class: 'marker-badge', text: badge }));
  if (opts.interactive && state.selectedId === item.id) appendHandles(node, item.id);
  layoutMarker(node, item);
  if (opts.interactive) bindMarker(node, item.id);
  return node;
}

function appendHandles(node: HTMLElement, itemId: string): void {
  for (const name of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'] as const) {
    const handle = el('button', {
      class: `handle handle-${name}`,
      attrs: { type: 'button', 'aria-label': `Resize ${name}`, 'data-handle': name },
    });
    bindHandle(handle, itemId, name);
    node.append(handle);
  }
  const rotate = el('button', {
    class: 'handle handle-rotate',
    text: '↻',
    attrs: { type: 'button', 'aria-label': 'Rotate 90 degrees' },
  });
  rotate.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  });
  rotate.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    rotateEquipment(itemId);
  });
  node.append(rotate);
}

/** Show or hide handles without replacing the marker, so a press already on it can still drag. */
function paintSelection(): void {
  const world = document.getElementById('map-world');
  if (!world) {
    render();
    return;
  }
  for (const node of world.querySelectorAll<HTMLElement>(':scope > .marker')) {
    const id = node.dataset.id;
    if (!id) continue;
    const selected = state.selectedId === id;
    node.classList.toggle('is-selected', selected);
    for (const handle of node.querySelectorAll('.handle')) handle.remove();
    if (selected) appendHandles(node, id);
  }
  applyZoom();
  void renderDetail();
}

function layoutMarker(node: HTMLElement, item: Equipment): void {
  const plot = document.getElementById('map-plot');
  const zoom = currentMapView().scale;
  const plotW = plot?.clientWidth || 300;
  const plotH = plot?.clientHeight || 300;
  const filled = showFilledFootprint(item, plotW, plotH, zoom);
  const fractions = footprintFractions(item, plotW, plotH);
  node.classList.toggle('is-footprint', filled);
  node.classList.toggle('is-round', filled && isRoundFootprint(item));
  node.dataset.footprint = filled ? 'shape' : 'icon';
  node.dataset.x = String(item.x);
  node.dataset.y = String(item.y);
  if (hasCustomFootprint(item)) {
    node.dataset.w = String(item.w);
    node.dataset.h = String(item.h);
  } else {
    delete node.dataset.w;
    delete node.dataset.h;
  }
  node.style.left = `${item.x * 100}%`;
  node.style.top = `${item.y * 100}%`;
  if (filled) {
    node.style.width = `${fractions.w * 100}%`;
    node.style.height = `${fractions.h * 100}%`;
  } else {
    const px = item.type === 'exchanger' ? ['58px', '40px'] : ['46px', '46px'];
    node.style.width = px[0];
    node.style.height = px[1];
  }
}

function bindHandle(button: HTMLButtonElement, itemId: string, handle: HandleName): void {
  let active = false;
  let startEdges = edgesOf(0.5, 0.5, 0.1, 0.1);
  let origin = { x: 0.5, y: 0.5, w: 0.1, h: 0.1 };

  const cancel = () => {
    if (!active) return;
    active = false;
    const item = state.equipment.find((entry) => entry.id === itemId);
    if (!item) return;
    item.x = origin.x;
    item.y = origin.y;
    item.w = origin.w;
    item.h = origin.h;
    const node = button.closest<HTMLElement>('.marker');
    if (node) layoutMarker(node, item);
    applyZoom();
  };
  cancelDrag.add(cancel);

  button.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || state.pinching) return;
    ev.preventDefault();
    ev.stopPropagation();
    const item = state.equipment.find((entry) => entry.id === itemId);
    const plot = document.getElementById('map-plot');
    if (!item || !plot) return;
    if (!hasCustomFootprint(item)) {
      const icon = iconFractions(plot.clientWidth, plot.clientHeight, item.type);
      item.w = icon.w;
      item.h = icon.h;
    }
    origin = { x: item.x, y: item.y, w: item.w ?? 0.1, h: item.h ?? 0.1 };
    startEdges = edgesOf(item.x, item.y, origin.w, origin.h);
    active = true;
    try {
      button.setPointerCapture(ev.pointerId);
    } catch {
      /* Capture can fail if the pointer already ended. */
    }
  });

  button.addEventListener('pointermove', (ev) => {
    if (!active || state.pinching) return;
    ev.preventDefault();
    ev.stopPropagation();
    const spot = fractionFromClient(ev.clientX, ev.clientY);
    const item = state.equipment.find((entry) => entry.id === itemId);
    if (!spot || !item) return;
    const next = resizeByHandle(startEdges, handle, spot.x, spot.y);
    item.x = next.x;
    item.y = next.y;
    item.w = next.w;
    item.h = next.h;
    const node = button.closest<HTMLElement>('.marker');
    if (node) layoutMarker(node, item);
    applyZoom();
  });

  const finish = (ev: PointerEvent) => {
    ev.stopPropagation();
    if (!active) return;
    active = false;
    const item = state.equipment.find((entry) => entry.id === itemId);
    if (!item) return;
    item.updatedAt = Date.now();
    void putEquipment(item).then(() => {
      window.setTimeout(() => render(), 0);
    });
  };
  button.addEventListener('pointerup', finish);
  button.addEventListener('pointercancel', (ev) => {
    ev.stopPropagation();
    cancel();
  });
}

function rotateEquipment(id: string): void {
  const item = state.equipment.find((entry) => entry.id === id);
  const plot = document.getElementById('map-plot');
  if (!item || !plot) return;
  if (!hasCustomFootprint(item)) {
    const icon = iconFractions(plot.clientWidth, plot.clientHeight, item.type);
    item.w = icon.w;
    item.h = icon.h;
  }
  const next = rotateFootprint(item.w ?? 0.1, item.h ?? 0.1, item.x, item.y);
  item.w = next.w;
  item.h = next.h;
  item.x = next.x;
  item.y = next.y;
  item.updatedAt = Date.now();
  void putEquipment(item).then(() => render());
}

function ghostMarker(x: number, y: number, type: EquipmentType | ''): HTMLElement {
  const node = el('div', { class: 'marker is-pending' });
  node.style.left = `${x * 100}%`;
  node.style.top = `${y * 100}%`;
  const icon = el('span', { class: 'tile', text: '+' });
  const meta = type ? typeMeta(type) : null;
  icon.style.background = meta?.color ?? '#4c8dff';
  icon.style.color = '#fff';
  node.append(icon, el('span', { class: 'marker-label', text: 'New' }));
  return node;
}

function bindMarker(btn: HTMLElement, itemId: string): void {
  let timer = 0;
  let startX = 0;
  let startY = 0;
  let dragging = false;
  let moved = false;
  let settled = false;
  let pointerId = -1;
  let dragOriginX = 0;
  let dragOriginY = 0;
  let grabDx = 0;
  let grabDy = 0;

  const clearTimer = () => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };

  const cancel = () => {
    clearTimer();
    settled = true;
    if (dragging) {
      const item = state.equipment.find((entry) => entry.id === itemId);
      if (item) {
        item.x = dragOriginX;
        item.y = dragOriginY;
        btn.style.left = `${item.x * 100}%`;
        btn.style.top = `${item.y * 100}%`;
        btn.dataset.x = String(item.x);
        btn.dataset.y = String(item.y);
      }
    }
    dragging = false;
    btn.classList.remove('is-dragging');
    try {
      btn.releasePointerCapture(pointerId);
    } catch {
      /* Capture may already be gone. */
    }
    applyZoom();
  };
  cancelDrag.add(cancel);

  btn.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || state.pinching) return;
    ev.preventDefault();
    ev.stopPropagation();
    settled = false;
    dragging = false;
    moved = false;
    pointerId = ev.pointerId;
    startX = ev.clientX;
    startY = ev.clientY;
    const item = state.equipment.find((entry) => entry.id === itemId);
    dragOriginX = item?.x ?? 0;
    dragOriginY = item?.y ?? 0;
    const grab = fractionFromClient(ev.clientX, ev.clientY);
    grabDx = item && grab ? item.x - grab.x : 0;
    grabDy = item && grab ? item.y - grab.y : 0;
    clearTimer();
    timer = window.setTimeout(() => {
      if (state.pinching) return;
      dragging = true;
      btn.classList.add('is-dragging');
      applyZoom();
      try {
        btn.setPointerCapture(pointerId);
      } catch {
        /* The pointer can end before capture. */
      }
      if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
    }, 320);
  });

  btn.addEventListener('pointermove', (ev) => {
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!dragging || state.pinching) {
      if (dx * dx + dy * dy > 64) {
        moved = true;
        clearTimer();
      }
      return;
    }
    ev.preventDefault();
    const spot = fractionFromClient(ev.clientX, ev.clientY);
    const item = state.equipment.find((entry) => entry.id === itemId);
    if (!spot || !item) return;
    const plot = document.getElementById('map-plot');
    const fractions = footprintFractions(item, plot?.clientWidth || 300, plot?.clientHeight || 300);
    item.x = clamp(spot.x + grabDx, fractions.w / 2, 1 - fractions.w / 2);
    item.y = clamp(spot.y + grabDy, fractions.h / 2, 1 - fractions.h / 2);
    layoutMarker(btn, item);
  });

  const finish = (ev: PointerEvent) => {
    if (settled) return;
    const wasDragging = dragging;
    clearTimer();
    dragging = false;
    btn.classList.remove('is-dragging');
    if (wasDragging) {
      settled = true;
      ev.preventDefault();
      ev.stopPropagation();
      const item = state.equipment.find((entry) => entry.id === itemId);
      if (!item) return;
      item.updatedAt = Date.now();
      state.selectedId = item.id;
      state.placing = false;
      void putEquipment(item)
        .then(() => saveView())
        .catch(() => toast('Could not save the new spot.'));
      // Let the click that follows pointerup finish before the marker node is replaced.
      window.setTimeout(() => render(), 0);
      return;
    }
    if (ev.type !== 'pointerup' || moved) return;
    settled = true;
    state.placing = false;
    state.selectedId = state.selectedId === itemId ? null : itemId;
    void saveView();
    // Update handles and the card in place. Replacing the marker would drop
    // a press-and-hold that already started on this tag.
    paintSelection();
  };

  btn.addEventListener('pointerup', finish);
  btn.addEventListener('pointercancel', finish);
  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  });
  btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

async function renderDetail(): Promise<void> {
  const gen = ++detailGen;
  revokeThumbs();
  const host = must('detail');
  const module = currentModule();
  const deck = currentDeck();
  const item = module && deck
    ? state.equipment.find((entry) => entry.id === state.selectedId && itemOnDeck(module, entry, deck.id))
    : undefined;
  if (!module || !deck || !item || state.view !== 'map') {
    host.hidden = true;
    host.replaceChildren();
    fitMap();
    return;
  }
  const photos: { id: string; blob: Blob }[] = [];
  for (const id of item.photoIds) {
    const blob = await loadPhotoBlob(id);
    if (gen !== detailGen) return;
    if (blob) photos.push({ id, blob });
  }
  if (gen !== detailGen) return;
  host.hidden = false;
  host.replaceChildren();

  const slot = el('button', {
    class: 'photo-slot',
    attrs: { type: 'button', 'aria-label': photos.length ? `View photos of ${item.tag}` : 'Add photo' },
  });
  if (photos.length) {
    const img = el('img', { attrs: { alt: '' } });
    const url = URL.createObjectURL(photos[0].blob);
    thumbUrls.push(url);
    img.src = url;
    slot.append(img);
    slot.addEventListener('click', () => void openViewer(item.id, 0));
  } else {
    slot.innerHTML = CAMERA_SVG;
    slot.append(el('span', { text: 'Photo' }));
    slot.setAttribute('aria-label', 'Add photo');
    slot.addEventListener('click', () => openPhotoMenu(item.id));
  }

  const main = el('div', { class: 'detail-main' });
  main.append(el('h2', { class: 'detail-tag', text: item.tag, attrs: { id: 'detail-tag' } }));
  if (item.description) main.append(el('p', { class: 'detail-desc', text: item.description, attrs: { id: 'detail-desc' } }));
  else main.append(el('p', { class: 'detail-desc', text: '', attrs: { id: 'detail-desc' } }));
  const pass = isPassthrough(module, item, deck.id);
  const multi = spanDeckList(module, item).length > 1;
  main.append(el('span', { class: 'chip', text: `${deck.name}, ${zoneLabel(item.x, item.y)}`, attrs: { id: 'detail-zone' } }));
  const span = el('p', {
    class: 'span-line',
    text: multi ? (pass ? `Passes through \u00b7 ${rangeLabel(module, item)}` : `Spans ${rangeLabel(module, item)}`) : '',
    attrs: { id: 'detail-span' },
  });
  span.hidden = !multi;
  main.append(span);
  if (item.note) {
    const note = el('p', { class: 'detail-note' });
    note.append(el('strong', { text: 'Note: ' }), document.createTextNode(item.note));
    main.append(note);
  }
  if (photos.length) {
    const more = el('button', { class: 'linkish', text: 'Add photo', attrs: { type: 'button' } });
    more.addEventListener('click', () => openPhotoMenu(item.id));
    main.append(more);
  }

  const actions = el('div', { class: 'detail-actions' });
  const edit = el('button', { class: 'btn-edit', text: 'Edit', attrs: { type: 'button' } });
  const remove = el('button', { class: 'btn-delete', text: 'Delete', attrs: { type: 'button' } });
  edit.addEventListener('click', () => openEdit(item));
  remove.addEventListener('click', () => confirmDeleteItem(module, item));
  actions.append(edit, remove);

  host.append(slot, main, actions);
  fitMap();
}

function renderSearch(): void {
  const input = mustInput('search-input');
  const clear = must('search-clear');
  clear.hidden = input.value.length === 0;
  const query = state.query.trim();
  const matches = matchingItems(query);
  if (!matches.some(({ item }) => item.id === state.searchId)) state.searchId = matches[0]?.item.id ?? null;
  const count = must('search-count');
  const noun = matches.length === 1 ? 'RESULT' : 'RESULTS';
  count.textContent = query ? `${matches.length} ${noun}` : `${matches.length} ${matches.length === 1 ? 'ITEM' : 'ITEMS'}`;
  const list = must('search-results');
  list.replaceChildren();
  if (!matches.length) {
    list.append(el('p', {
      class: 'muted-block',
      text: query ? 'Nothing matches that search.' : 'No equipment yet. Add tags on a deck, then search will list them here.',
    }));
  }
  for (const { module, item } of matches) {
    const active = item.id === state.searchId;
    const button = el('button', {
      class: `result${active ? ' is-active' : ''}`,
      attrs: { type: 'button', 'aria-label': resultLine(module, item) },
    });
    const text = el('span');
    text.append(el('span', { class: 'result-tag', text: item.tag }));
    text.append(el('span', { class: 'result-where', text: searchPlace(module, item) }));
    button.append(tile(item.type), text, el('span', { class: 'result-chev', text: '›', attrs: { 'aria-hidden': 'true' } }));
    button.addEventListener('click', () => {
      state.searchId = item.id;
      renderSearch();
    });
    list.append(button);
  }
  const preview = must('search-preview');
  const picked = matches.find(({ item }) => item.id === state.searchId);
  if (!picked) {
    preview.hidden = true;
    preview.replaceChildren();
    return;
  }
  preview.hidden = false;
  preview.replaceChildren();
  const top = el('div', { class: 'preview-top' });
  const titles = el('div');
  titles.append(el('p', { class: 'preview-kicker', text: `Preview: ${picked.item.tag}` }));
  titles.append(el('p', { class: 'preview-sub', text: searchPlace(picked.module, picked.item) }));
  const open = el('button', { class: 'open-map', text: 'Open full map ›', attrs: { type: 'button', 'aria-label': 'Open full map' } });
  open.addEventListener('click', () => jumpTo(picked.item));
  top.append(titles, open);
  const body = el('div', { class: 'preview-body' });
  const home = deckById(picked.module, picked.item.deckId) ?? sortedDecks(picked.module)[0];
  body.append(miniMap(picked.module, home, itemsOn(picked.module, home.id), picked.item.id));
  const meta = el('div');
  meta.append(metaPair('Tag', picked.item.tag));
  meta.append(metaPair('Description', picked.item.description || '—'));
  const place = spanDeckList(picked.module, picked.item).length > 1
    ? `${rangeLabel(picked.module, picked.item)}, ${zoneLabel(picked.item.x, picked.item.y)}`
    : `${home.name}, ${zoneLabel(picked.item.x, picked.item.y)}`;
  meta.append(metaPair('Location', place));
  meta.append(metaPair('Nearby', nearbyText(itemsOn(picked.module, home.id), picked.item.id)));
  body.append(meta);
  preview.append(top, body);
}

function matchingItems(query: string): { module: Module; item: Equipment }[] {
  const q = query.trim().toLowerCase();
  const rows: { module: Module; item: Equipment }[] = [];
  for (const item of state.equipment) {
    const module = moduleOf(item);
    if (!module) continue;
    if (q && !haystack(item).includes(q)) continue;
    rows.push({ module, item });
  }
  rows.sort((a, b) => a.item.tag.localeCompare(b.item.tag, undefined, { numeric: true }));
  return rows;
}

function haystack(item: Equipment): string {
  const meta = typeMeta(item.type);
  return `${item.tag} ${item.description} ${meta.label} ${meta.legend} ${meta.id.replaceAll('_', ' ')}`.toLowerCase();
}

function tile(type: EquipmentType): HTMLElement {
  const meta = typeMeta(type);
  const node = el('span', { class: `tile shape-${type}` });
  node.style.setProperty('--c', meta.color);
  node.style.setProperty('--ink', meta.ink);
  node.append(iconSpan(type));
  return node;
}

function metaPair(label: string, value: string): HTMLElement {
  const wrap = el('div');
  wrap.append(el('p', { class: 'meta-k', text: label.toUpperCase() }), el('p', { class: 'meta-v', text: value }));
  return wrap;
}

function miniMap(module: Module, deck: Deck, items: Equipment[], highlightId: string): HTMLElement {
  const card = el('div', { class: 'map-card mini' });
  const shape = deckShape(deck);
  const aspect = deckAspect(shape);
  card.dataset.shape = shape;
  if (aspect >= 2) {
    card.style.width = '168px';
    card.style.height = '84px';
  } else if (aspect <= 0.5) {
    card.style.width = '84px';
    card.style.height = '168px';
  }
  const compass = el('div', { class: 'compass', attrs: { 'aria-hidden': 'true' } });
  compass.append(el('span', { text: 'N' }), el('span', { class: 'arrow' }));
  card.append(compass);
  for (const key of EDGE_KEYS) {
    const side = key === 'north' ? 'edge-n' : key === 'east' ? 'edge-e' : key === 'south' ? 'edge-s' : 'edge-w';
    card.append(el('div', { class: `edge ${side}`, text: module.edges[key] }));
  }
  const plot = el('div', { class: 'map-plot' });
  const world = el('div', { class: 'map-world' });
  appendMarkers(world, module, deck.id, items, { interactive: false, highlightId });
  plot.append(world);
  card.append(plot);
  return card;
}

function jumpTo(item: Equipment): void {
  state.moduleId = item.moduleId;
  state.deckId = item.deckId;
  state.selectedId = item.id;
  state.view = 'map';
  state.placing = false;
  ensureView();
  void saveView();
  render();
}

function renderLegend(): void {
  const list = must('legend');
  if (list.childElementCount) return;
  for (const type of EQUIPMENT_TYPES) {
    const swatch = el('span', { class: 'swatch' });
    swatch.style.background = type.color;
    list.append(el('li', {}, [swatch, type.legend]));
  }
}

function renderSheet(): void {
  const root = must('sheet-root');
  root.replaceChildren();
  const sheet = state.sheet;
  if (!sheet) return;
  const backdrop = el('div', { class: 'backdrop' });
  const panel = el('div', { class: 'sheet', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': sheetTitle(sheet) } });
  panel.append(el('div', { class: 'sheet-handle', attrs: { 'aria-hidden': 'true' } }));
  fillSheet(panel, sheet);
  if (backdropCloses(sheet.kind)) {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) closeSheet();
    });
  }
  backdrop.append(panel);
  root.append(backdrop);
  requestAnimationFrame(() => {
    panel.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  });
}

function sheetTitle(sheet: Sheet): string {
  switch (sheet.kind) {
    case 'modules': return 'Modules';
    case 'text': return sheet.title;
    case 'confirm': return sheet.title;
    case 'equipment': return sheet.mode === 'create' ? 'New equipment' : 'Edit equipment';
    case 'edges': return 'Side names';
    case 'photo-menu': return 'Add a photo';
    case 'photo-view': return 'Photo';
    case 'import': return 'Restore backup';
    case 'backup-ready': return 'Backup ready';
  }
}

function backdropCloses(kind: Sheet['kind']): boolean {
  return kind === 'modules' || kind === 'photo-menu' || kind === 'photo-view' || kind === 'confirm' || kind === 'import' || kind === 'backup-ready';
}

function fillSheet(panel: HTMLElement, sheet: Sheet): void {
  switch (sheet.kind) {
    case 'modules': return fillModules(panel);
    case 'text': return fillText(panel, sheet);
    case 'confirm': return fillConfirm(panel, sheet);
    case 'equipment': return fillEquipment(panel, sheet);
    case 'edges': return fillEdges(panel, sheet.focus);
    case 'photo-menu': return fillPhotoMenu(panel);
    case 'photo-view': return fillPhotoView(panel, sheet);
    case 'import': return fillImport(panel, sheet);
    case 'backup-ready': return fillBackupReady(panel);
  }
}

function fillModules(panel: HTMLElement): void {
  panel.append(el('h2', { text: 'Modules' }));
  const current = currentModule();
  for (const module of state.modules) {
    const button = el('button', {
      class: 'mod-btn',
      text: module.id === current?.id ? `${module.name}  ✓` : module.name,
      attrs: { type: 'button', 'aria-current': module.id === current?.id ? 'true' : 'false' },
    });
    button.addEventListener('click', () => {
      state.moduleId = module.id;
      state.deckId = sortedDecks(module)[0]?.id ?? '';
      state.selectedId = null;
      state.placing = false;
      state.sheet = null;
      void saveView();
      render();
    });
    panel.append(button);
  }
  panel.append(actionButton('New module', 'wide-btn btn-primary', () => openText({
    title: 'New module',
    label: 'Name',
    value: nextModuleName(),
    maxLength: 60,
    onSave: async (name) => {
      const order = state.modules.reduce((max, module) => Math.max(max, module.order), -1) + 1;
      const module = createModule(name, order);
      state.modules.push(module);
      state.moduleId = module.id;
      state.deckId = module.decks[0].id;
      state.selectedId = null;
      await putModule(module);
      await saveView();
    },
  })));

  if (current) {
    panel.append(el('p', { class: 'section-label', text: 'This module' }));
    panel.append(actionButton('Rename module', 'wide-btn btn-ghost', () => openText({
      title: 'Rename module',
      label: 'Name',
      value: current.name,
      maxLength: 60,
      onSave: async (name) => {
        current.name = name;
        current.updatedAt = Date.now();
        await putModule(current);
      },
    })));
    panel.append(actionButton('Edit side names', 'wide-btn btn-ghost', () => openEdges()));
    panel.append(actionButton('Delete module', 'wide-btn btn-danger', () => {
      const count = state.equipment.filter((item) => item.moduleId === current.id).length;
      openConfirm({
        title: `Delete ${current.name}?`,
        body: count
          ? `This removes ${count} item${count === 1 ? '' : 's'} and their photos from this phone.`
          : 'This removes the module from this phone.',
        confirmLabel: 'Delete module',
        onConfirm: () => deleteModule(current),
        onCancel: () => reopenModules(),
      });
    }));

    panel.append(el('p', { class: 'section-label', text: 'Decks' }));
    for (const deck of sortedDecks(current)) {
      const card = el('div', { class: 'deck-admin' });
      card.append(el('div', { class: 'deck-admin-name', text: deck.name }));
      const row = el('div', { class: 'deck-admin-actions' });
      row.append(smallButton(`Rename ${deck.name}`, 'Rename', () => openText({
        title: 'Rename deck',
        label: 'Name',
        value: deck.name,
        maxLength: 60,
        onSave: async (name) => {
          deck.name = name;
          current.updatedAt = Date.now();
          await putModule(current);
        },
      })));
      const up = smallButton(`Move ${deck.name} up`, 'Up', () => moveDeck(current, deck.id, -1));
      const down = smallButton(`Move ${deck.name} down`, 'Down', () => moveDeck(current, deck.id, 1));
      const decks = sortedDecks(current);
      up.disabled = decks[0]?.id === deck.id;
      down.disabled = decks[decks.length - 1]?.id === deck.id;
      const shapes = el('div', { class: 'choice-row', attrs: { role: 'radiogroup', 'aria-label': `Shape of ${deck.name}` } });
      for (const option of [
        ['square', 'Square'],
        ['wide', 'Wide'],
        ['tall', 'Tall'],
      ] as const) {
        const [shapeId, label] = option;
        const choice = el('button', {
          class: 'choice',
          text: label,
          attrs: {
            type: 'button',
            role: 'radio',
            'aria-checked': deckShape(deck) === shapeId ? 'true' : 'false',
            'aria-label': `${label} shape for ${deck.name}`,
          },
        });
        choice.addEventListener('click', () => {
          deck.shape = shapeId;
          current.updatedAt = Date.now();
          resetDeckView(deck.id);
          void putModule(current).then(() => {
            state.sheet = { kind: 'modules' };
            render();
          });
        });
        shapes.append(choice);
      }
      card.append(shapes);
      const remove = smallButton(`Remove ${deck.name}`, 'Remove', () => openConfirm({
        title: `Remove ${deck.name}?`,
        body: deckRemovalCopy(current, deck),
        confirmLabel: 'Remove deck',
        onConfirm: () => removeDeck(current, deck),
        onCancel: () => reopenModules(),
      }));
      remove.disabled = current.decks.length <= 1;
      row.append(up, down, remove);
      card.append(row);
      panel.append(card);
    }
    panel.append(actionButton('Add deck', 'wide-btn btn-primary', () => openText({
      title: 'New deck',
      label: 'Name',
      value: 'New deck',
      maxLength: 60,
      onSave: async (name) => {
        const deck = { id: uid(), name, order: sortedDecks(current).length };
        current.decks.push(deck);
        current.updatedAt = Date.now();
        state.deckId = deck.id;
        await putModule(current);
        await saveView();
      },
    })));
  }

  panel.append(el('p', { class: 'section-label', text: 'Backup' }));
  panel.append(el('p', { class: 'help', text: 'A backup is one file with your modules, tags, notes, photos, and deck spans. On iPhone, share it to Files and choose iCloud Drive.' }));
  panel.append(actionButton('Back up this phone', 'wide-btn btn-ghost', () => void prepareBackup()));
  panel.append(actionButton('Restore a backup', 'wide-btn btn-ghost', () => mustInput('file-import').click()));
  panel.append(actionButton('Done', 'wide-btn btn-primary', () => closeSheet()));
}

function fillText(panel: HTMLElement, sheet: Extract<Sheet, { kind: 'text' }>): void {
  const form = el('form');
  form.append(el('h2', { text: sheet.title }));
  const error = el('p', { class: 'form-error', attrs: { role: 'alert' } });
  error.hidden = true;
  const field = el('label', { class: 'field' });
  field.append(el('span', { text: sheet.label }));
  const input = el('input', {
    attrs: {
      'data-autofocus': 'true',
      maxlength: String(sheet.maxLength),
      autocomplete: 'off',
      autocapitalize: sheet.autocapitalize ?? 'sentences',
    },
  }) as HTMLInputElement;
  input.value = sheet.value;
  field.append(input);
  const actions = el('div', { class: 'sheet-actions' });
  const save = el('button', { class: 'btn-primary', text: 'Save', attrs: { type: 'submit' } });
  const cancel = el('button', { class: 'btn-ghost', text: 'Cancel', attrs: { type: 'button' } });
  cancel.addEventListener('click', () => closeSheet());
  actions.append(save, cancel);
  form.append(error, field, actions);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const value = input.value.trim();
    if (!value) {
      error.textContent = 'Add a name.';
      error.hidden = false;
      return;
    }
    save.setAttribute('disabled', 'true');
    void sheet.onSave(value).then(() => {
      state.sheet = null;
      render();
    }).catch(() => {
      save.removeAttribute('disabled');
      error.textContent = 'Could not save that change.';
      error.hidden = false;
    });
  });
  panel.append(form);
}

function fillConfirm(panel: HTMLElement, sheet: Extract<Sheet, { kind: 'confirm' }>): void {
  panel.append(el('h2', { text: sheet.title }));
  panel.append(el('p', { class: 'help', text: sheet.body }));
  const actions = el('div', { class: 'sheet-actions' });
  const confirm = el('button', { class: sheet.danger === false ? 'btn-primary' : 'btn-danger', text: sheet.confirmLabel, attrs: { type: 'button' } });
  const keep = el('button', { class: 'btn-ghost', text: 'Keep it', attrs: { type: 'button' } });
  confirm.addEventListener('click', () => {
    confirm.setAttribute('disabled', 'true');
    void sheet.onConfirm().catch(() => {
      confirm.removeAttribute('disabled');
      toast('Could not finish that change.');
    });
  });
  keep.addEventListener('click', () => closeSheet());
  actions.append(confirm, keep);
  panel.append(actions);
}

function fillEquipment(panel: HTMLElement, sheet: Extract<Sheet, { kind: 'equipment' }>): void {
  const module = currentModule();
  if (!module) return;
  const form = el('form');
  form.append(el('h2', { text: sheet.mode === 'create' ? 'New equipment' : 'Edit equipment' }));
  const error = el('p', { class: 'form-error', attrs: { role: 'alert' } });
  error.hidden = true;

  const tagField = el('label', { class: 'field' });
  tagField.append(el('span', { text: 'Tag' }));
  const tag = el('input', {
    attrs: { 'data-autofocus': 'true', maxlength: '40', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'P-301A' },
  }) as HTMLInputElement;
  tag.value = sheet.tag;
  tagField.append(tag);

  form.append(error, tagField, el('p', { class: 'section-label', text: 'Type' }));
  const types = el('div', { class: 'type-grid' });
  for (const type of EQUIPMENT_TYPES) {
    const button = el('button', {
      class: 'type-btn',
      attrs: { type: 'button', 'aria-pressed': sheet.type === type.id ? 'true' : 'false', 'data-type': type.id },
    });
    button.append(tile(type.id), el('span', { text: type.label }));
    button.addEventListener('click', () => {
      for (const other of types.querySelectorAll('button')) other.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      state.pendingType = type.id;
      const ghost = document.querySelector<HTMLElement>('.is-pending .tile');
      if (ghost) {
        ghost.style.background = type.color;
        ghost.textContent = '';
        ghost.append(iconSpan(type.id));
      }
    });
    types.append(button);
  }
  form.append(types);

  const spans = el('label', { class: 'switch' });
  const toggle = el('input', { attrs: { type: 'checkbox', id: 'span-toggle' } }) as HTMLInputElement;
  toggle.checked = sheet.spans;
  spans.append(toggle, el('span', { text: 'Spans decks' }));
  form.append(spans, el('p', { class: 'help', text: 'For a tower, column, tall vessel, or stack that passes through other decks.' }));

  const spanFields = el('div', { attrs: { id: 'span-fields' } });
  spanFields.hidden = !sheet.spans;
  spanFields.append(el('p', { class: 'section-label', text: 'From' }));
  const from = deckChoices('span-from', 'From', module, sheet.spanStartId);
  spanFields.append(from, el('p', { class: 'section-label', text: 'Through' }));
  const through = deckChoices('span-through', 'Through', module, sheet.spanEndId);
  const summary = el('p', { attrs: { id: 'span-summary' } });
  spanFields.append(through, summary);
  form.append(spanFields);

  const updateSummary = () => {
    const chosenStart = from.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
    const chosenEnd = through.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
    const resolved = resolveSpan(module, sheet.primaryDeckId, toggle.checked, chosenStart, chosenEnd);
    const list = spanDeckList(module, { deckId: resolved.primaryId, spanStartDeckId: resolved.startId, spanEndDeckId: resolved.endId });
    const home = deckById(module, resolved.primaryId)?.name ?? 'this deck';
    if (list.length < 2) {
      summary.textContent = `Only on ${home}.`;
      return;
    }
    const others = list.filter((deck) => deck.id !== resolved.primaryId).map((deck) => deck.name);
    const badge = `${deckAbbrev(list[0].name)}\u2013${deckAbbrev(list[list.length - 1].name)}`;
    summary.textContent = `Drawn solid on ${home}. Dashed on ${formatNames(others)} with a ${badge} badge.`;
  };
  toggle.addEventListener('change', () => {
    spanFields.hidden = !toggle.checked;
    updateSummary();
  });
  updateSummary();

  const descField = el('label', { class: 'field' });
  descField.append(el('span', { text: 'Description' }));
  const desc = el('input', { attrs: { maxlength: '200', placeholder: 'Feed pump' } }) as HTMLInputElement;
  desc.value = sheet.description;
  descField.append(desc);
  const noteField = el('label', { class: 'field' });
  noteField.append(el('span', { text: 'Note' }));
  const note = el('textarea', { attrs: { maxlength: '500', placeholder: 'Optional' } }) as HTMLTextAreaElement;
  note.value = sheet.note;
  noteField.append(note);
  form.append(descField, noteField);

  const plotSize = document.getElementById('map-plot');
  const editing = sheet.mode === 'edit' ? state.equipment.find((entry) => entry.id === sheet.id) : undefined;
  const baseFoot = iconFractions(plotSize?.clientWidth || 300, plotSize?.clientHeight || 300, editing?.type ?? 'pump');
  const startW = Math.round(((editing && hasCustomFootprint(editing) ? editing.w ?? baseFoot.w : baseFoot.w) * 1000)) / 10;
  const startH = Math.round(((editing && hasCustomFootprint(editing) ? editing.h ?? baseFoot.h : baseFoot.h) * 1000)) / 10;
  const startRound = editing ? isRoundFootprint(editing) : false;
  form.append(el('p', { class: 'section-label', text: 'Footprint' }));
  form.append(el('p', { class: 'help', text: 'Percent of this deck. A long exchanger or a big drum can be wider or taller than the icon. The same size is used on every deck the tag spans.' }));
  const widthInput = percentField('Width', startW);
  const heightInput = percentField('Height', startH);
  const roundLabel = el('label', { class: 'switch' });
  const roundInput = el('input', { attrs: { type: 'checkbox', id: 'foot-round' } }) as HTMLInputElement;
  roundInput.checked = startRound;
  roundLabel.append(roundInput, el('span', { text: 'Round footprint' }));
  const rotateBtn = el('button', {
    class: 'btn-ghost wide-btn',
    text: 'Rotate 90°',
    attrs: { type: 'button', 'aria-label': 'Rotate 90 degrees' },
  });
  rotateBtn.addEventListener('click', () => {
    const swap = widthInput.input.value;
    widthInput.input.value = heightInput.input.value;
    heightInput.input.value = swap;
  });
  form.append(widthInput.field, heightInput.field, roundLabel, rotateBtn);

  const actions = el('div', { class: 'sheet-actions' });
  const save = el('button', { class: 'btn-primary', text: 'Save', attrs: { type: 'submit' } });
  const cancel = el('button', { class: 'btn-ghost', text: 'Cancel', attrs: { type: 'button' } });
  cancel.addEventListener('click', () => closeSheet());
  actions.append(save, cancel);
  form.append(actions);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const type = types.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.dataset.type ?? '';
    const chosenStart = from.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
    const chosenEnd = through.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
    const widthPct = Number(widthInput.input.value);
    const heightPct = Number(heightInput.input.value);
    const round = roundInput.checked;
    const footprintChanged = Math.abs(widthPct - startW) > 0.4 || Math.abs(heightPct - startH) > 0.4 || round !== startRound;
    const footprint = footprintChanged || (editing && hasCustomFootprint(editing))
      ? { w: clamp(widthPct / 100, 0.025, 0.96), h: clamp(heightPct / 100, 0.025, 0.96), round }
      : undefined;
    if (!tag.value.trim()) {
      error.textContent = 'Add a tag, like P-301A.';
      error.hidden = false;
      tag.focus();
      return;
    }
    if (!type || !isEquipmentTypeValue(type)) {
      error.textContent = 'Pick a type.';
      error.hidden = false;
      return;
    }
    save.setAttribute('disabled', 'true');
    void commitEquipment(sheet, {
      tag: tag.value.trim(),
      type,
      description: desc.value.trim(),
      note: note.value.trim(),
      spans: toggle.checked,
      spanStartId: chosenStart,
      spanEndId: chosenEnd,
      footprint,
    }).catch(() => {
      save.removeAttribute('disabled');
      error.textContent = 'Could not save that change.';
      error.hidden = false;
    });
  });
  panel.append(form);
}

function deckChoices(id: string, prefix: string, module: Module, selectedId: string): HTMLElement {
  const group = el('div', { class: 'choice-row', attrs: { id, role: 'radiogroup', 'aria-label': prefix === 'From' ? 'Span start' : 'Span end' } });
  for (const deck of sortedDecks(module)) {
    const button = el('button', {
      class: 'choice',
      text: deck.name,
      attrs: {
        type: 'button',
        role: 'radio',
        'aria-checked': deck.id === selectedId ? 'true' : 'false',
        'aria-label': `${prefix} ${deck.name}`,
      },
    });
      button.dataset.deckId = deck.id;
      button.addEventListener('click', () => {
        for (const other of group.querySelectorAll('button')) other.setAttribute('aria-checked', 'false');
        button.setAttribute('aria-checked', 'true');
        const summary = document.getElementById('span-summary');
      const toggle = document.getElementById('span-toggle') as HTMLInputElement | null;
      const from = document.getElementById('span-from');
      const through = document.getElementById('span-through');
      if (!summary || !toggle || !from || !through) return;
      const sheet = state.sheet;
      if (!sheet || sheet.kind !== 'equipment') return;
      const start = from.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
      const end = through.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.deckId ?? sheet.primaryDeckId;
      const resolved = resolveSpan(module, sheet.primaryDeckId, toggle.checked, start, end);
      const list = spanDeckList(module, { deckId: resolved.primaryId, spanStartDeckId: resolved.startId, spanEndDeckId: resolved.endId });
      const home = deckById(module, resolved.primaryId)?.name ?? 'this deck';
      if (list.length < 2) summary.textContent = `Only on ${home}.`;
      else {
        const others = list.filter((entry) => entry.id !== resolved.primaryId).map((entry) => entry.name);
        const badge = `${deckAbbrev(list[0].name)}\u2013${deckAbbrev(list[list.length - 1].name)}`;
        summary.textContent = `Drawn solid on ${home}. Dashed on ${formatNames(others)} with a ${badge} badge.`;
      }
    });
    group.append(button);
  }
  return group;
}

function fillEdges(panel: HTMLElement, focus?: EdgeKey): void {
  const module = currentModule();
  if (!module) return;
  const form = el('form');
  form.append(el('h2', { text: 'Side names' }));
  form.append(el('p', { class: 'help', text: 'These are the names on the four sides of every deck in this module. North stays at the top of the map.' }));
  const inputs = {} as Record<EdgeKey, HTMLInputElement>;
  for (const key of EDGE_KEYS) {
    const field = el('label', { class: 'field' });
    const side = key.charAt(0).toUpperCase() + key.slice(1);
    field.append(el('span', { text: side }));
    const input = el('input', {
      attrs: { maxlength: '40', 'aria-label': side, ...(focus === key || (!focus && key === 'north') ? { 'data-autofocus': 'true' } : {}) },
    }) as HTMLInputElement;
    input.value = module.edges[key];
    inputs[key] = input;
    field.append(input);
    form.append(field);
  }
  const actions = el('div', { class: 'sheet-actions' });
  const save = el('button', { class: 'btn-primary', text: 'Save side names', attrs: { type: 'submit' } });
  const cancel = el('button', { class: 'btn-ghost', text: 'Cancel', attrs: { type: 'button' } });
  cancel.addEventListener('click', () => closeSheet());
  actions.append(save, cancel);
  form.append(actions);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    for (const key of EDGE_KEYS) module.edges[key] = inputs[key].value.trim() || module.edges[key];
    module.updatedAt = Date.now();
    void putModule(module).then(() => {
      state.sheet = null;
      render();
    });
  });
  panel.append(form);
}

function fillPhotoMenu(panel: HTMLElement): void {
  panel.append(el('h2', { text: 'Add a photo' }));
  panel.append(el('p', { class: 'help', text: 'The picture is resized and saved on this phone with the equipment.' }));
  panel.append(actionButton('Take photo', 'wide-btn btn-primary', () => mustInput('file-camera').click()));
  panel.append(actionButton('Choose from library', 'wide-btn btn-ghost', () => mustInput('file-library').click()));
  panel.append(actionButton('Cancel', 'wide-btn btn-ghost', () => closeSheet()));
}

function fillPhotoView(panel: HTMLElement, sheet: Extract<Sheet, { kind: 'photo-view' }>): void {
  const item = state.equipment.find((entry) => entry.id === state.photoTargetId);
  panel.append(el('h2', { text: item ? item.tag : 'Photo' }));
  const img = el('img', { attrs: { src: sheet.url, alt: item ? `Photo of ${item.tag}` : 'Photo' } });
  const viewer = el('div', { class: 'viewer' });
  viewer.append(img);
  if (item) viewer.append(el('p', { class: 'help', text: `Photo ${sheet.index + 1} of ${item.photoIds.length}` }));
  const row = el('div', { class: 'pair' });
  const prev = el('button', { class: 'btn-ghost', text: 'Previous', attrs: { type: 'button' } });
  const next = el('button', { class: 'btn-ghost', text: 'Next', attrs: { type: 'button' } });
  prev.disabled = !item || sheet.index <= 0;
  next.disabled = !item || sheet.index >= item.photoIds.length - 1;
  prev.addEventListener('click', () => void openViewer(state.photoTargetId ?? '', sheet.index - 1));
  next.addEventListener('click', () => void openViewer(state.photoTargetId ?? '', sheet.index + 1));
  row.append(prev, next);
  const remove = el('button', { class: 'btn-danger wide-btn', text: 'Remove photo', attrs: { type: 'button' } });
  remove.addEventListener('click', () => {
    if (!item) return;
    const photoId = item.photoIds[sheet.index];
    openConfirm({
      title: 'Remove this photo?',
      body: 'This deletes the photo from this phone.',
      confirmLabel: 'Remove photo',
      onConfirm: async () => {
        item.photoIds = item.photoIds.filter((id) => id !== photoId);
        item.updatedAt = Date.now();
        state.photoBlobs.delete(photoId);
        await deletePhotoAndSave(item, photoId);
        if (item.photoIds.length) await openViewer(item.id, Math.min(sheet.index, item.photoIds.length - 1));
        else {
          state.sheet = null;
          render();
        }
      },
      onCancel: () => void openViewer(item.id, sheet.index),
    });
  });
  const close = el('button', { class: 'btn-ghost wide-btn', text: 'Close', attrs: { type: 'button' } });
  close.addEventListener('click', () => closeSheet());
  viewer.append(row, remove, close);
  panel.append(viewer);
}

function fillImport(panel: HTMLElement, sheet: Extract<Sheet, { kind: 'import' }>): void {
  panel.append(el('h2', { text: 'Restore backup' }));
  panel.append(el('p', { class: 'help', text: sheet.summary }));
  panel.append(el('p', { class: 'help', text: 'Merge keeps every item already on this phone and brings in items from the file. When both copies have the same item, the later edit is kept. Photos from both copies are kept.' }));
  panel.append(actionButton('Merge', 'wide-btn btn-primary', () => void applyImport('merge', sheet.backup)));
  panel.append(el('p', { class: 'help', text: 'Replace loads the file as the maps on this phone. Take a backup first if you still want what is on this phone now.' }));
  panel.append(actionButton('Replace', 'wide-btn btn-danger', () => void applyImport('replace', sheet.backup)));
  panel.append(actionButton('Cancel', 'wide-btn btn-ghost', () => closeSheet()));
}

function fillBackupReady(panel: HTMLElement): void {
  panel.append(el('h2', { text: 'Backup ready' }));
  panel.append(el('p', { class: 'help', text: 'This file has every module, tag, note, photo, and deck span. On iPhone, Save or share opens the share sheet. Choose Files, then iCloud Drive.' }));
  panel.append(actionButton('Save or share', 'wide-btn btn-primary', () => {
    const json = state.readyBackup;
    if (!json) return;
    void shareOrDownload(backupFilename(), json).then((mode) => {
      state.readyBackup = null;
      state.sheet = null;
      render();
      toast(mode === 'shared'
        ? 'Backup ready to share. In the share sheet, choose Files, then iCloud Drive.'
        : 'Backup downloaded.');
    }).catch((err: unknown) => {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast('Could not share the backup.');
    });
  }));
  panel.append(actionButton('Close', 'wide-btn btn-ghost', () => {
    state.readyBackup = null;
    closeSheet();
  }));
}

function actionButton(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', { class: className, text, attrs: { type: 'button' } });
  button.addEventListener('click', onClick);
  return button;
}

function percentField(label: string, value: number): { field: HTMLElement; input: HTMLInputElement } {
  const field = el('label', { class: 'field' });
  field.append(el('span', { text: `${label} (%)` }));
  const input = el('input', { attrs: { type: 'number', min: '3', max: '96', step: '1', 'aria-label': label } }) as HTMLInputElement;
  input.value = String(Math.round(value));
  const slider = el('input', { attrs: { type: 'range', min: '3', max: '96', step: '1', 'aria-label': `${label} slider` } }) as HTMLInputElement;
  slider.value = input.value;
  input.addEventListener('input', () => { slider.value = input.value; });
  slider.addEventListener('input', () => { input.value = slider.value; });
  field.append(input, slider);
  return { field, input };
}

function smallButton(label: string, text: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', { text, attrs: { type: 'button', 'aria-label': label } });
  button.addEventListener('click', onClick);
  return button;
}

function openText(options: Omit<Extract<Sheet, { kind: 'text' }>, 'kind'>): void {
  state.sheet = { kind: 'text', ...options };
  render();
}

function openEdges(focus?: EdgeKey): void {
  state.sheet = { kind: 'edges', focus };
  render();
}

function openConfirm(options: Omit<Extract<Sheet, { kind: 'confirm' }>, 'kind'>): void {
  state.sheet = { kind: 'confirm', ...options };
  render();
}

function reopenModules(): void {
  state.sheet = { kind: 'modules' };
  render();
}

function closeSheet(): void {
  const sheet = state.sheet;
  if (sheet?.kind === 'confirm' && sheet.onCancel) {
    sheet.onCancel();
    return;
  }
  if (sheet?.kind === 'equipment') {
    state.pending = null;
    state.pendingType = '';
  }
  if (sheet?.kind === 'photo-view' && viewerUrl) {
    URL.revokeObjectURL(viewerUrl);
    viewerUrl = null;
  }
  state.sheet = null;
  render();
}

function openCreate(x: number, y: number): void {
  const deckId = state.deckId;
  state.placing = false;
  state.pending = { x, y };
  state.pendingType = '';
  state.sheet = {
    kind: 'equipment',
    mode: 'create',
    x,
    y,
    tag: '',
    type: '',
    description: '',
    note: '',
    spans: false,
    spanStartId: deckId,
    spanEndId: deckId,
    primaryDeckId: deckId,
  };
  render();
}

function openEdit(item: Equipment): void {
  const multi = spanDeckList(moduleOf(item) ?? currentModule()!, item).length > 1;
  state.pending = null;
  state.sheet = {
    kind: 'equipment',
    mode: 'edit',
    id: item.id,
    x: item.x,
    y: item.y,
    tag: item.tag,
    type: item.type,
    description: item.description,
    note: item.note,
    spans: multi,
    spanStartId: item.spanStartDeckId,
    spanEndId: item.spanEndDeckId,
    primaryDeckId: item.deckId,
  };
  render();
}

async function commitEquipment(
  sheet: Extract<Sheet, { kind: 'equipment' }>,
  fields: {
    tag: string;
    type: EquipmentType;
    description: string;
    note: string;
    spans: boolean;
    spanStartId: string;
    spanEndId: string;
    footprint?: { w: number; h: number; round: boolean };
  },
): Promise<void> {
  const module = currentModule();
  if (!module) return;
  const resolved = resolveSpan(module, sheet.primaryDeckId, fields.spans, fields.spanStartId, fields.spanEndId);
  const now = Date.now();
  let item: Equipment;
  if (sheet.mode === 'create') {
    item = {
      id: uid(),
      moduleId: module.id,
      deckId: resolved.primaryId,
      spanStartDeckId: resolved.startId,
      spanEndDeckId: resolved.endId,
      tag: fields.tag,
      type: fields.type,
      description: fields.description,
      note: fields.note,
      x: sheet.x,
      y: sheet.y,
      ...(fields.footprint ? { w: fields.footprint.w, h: fields.footprint.h, round: fields.footprint.round } : {}),
      photoIds: [],
      createdAt: now,
      updatedAt: now,
    };
    state.equipment.push(item);
    await putEquipment(item);
  } else {
    const existing = state.equipment.find((entry) => entry.id === sheet.id);
    if (!existing) return;
    existing.tag = fields.tag;
    existing.type = fields.type;
    existing.description = fields.description;
    existing.note = fields.note;
    existing.deckId = resolved.primaryId;
    existing.spanStartDeckId = resolved.startId;
    existing.spanEndDeckId = resolved.endId;
    if (fields.footprint) {
      existing.w = fields.footprint.w;
      existing.h = fields.footprint.h;
      existing.round = fields.footprint.round;
    }
    existing.updatedAt = now;
    item = existing;
    await putEquipment(existing);
  }
  state.selectedId = item.id;
  state.pending = null;
  state.pendingType = '';
  state.placing = false;
  state.sheet = null;
  if (!itemOnDeck(module, item, state.deckId)) {
    state.deckId = item.deckId;
    const home = deckById(module, item.deckId)?.name ?? 'its home deck';
    toast(`${item.tag} is on ${home}.`);
  }
  await saveView();
  render();
}

function confirmDeleteItem(module: Module, item: Equipment): void {
  const list = spanDeckList(module, item);
  const where = list.length > 1
    ? `This removes it from ${rangeLabel(module, item)}.`
    : `This removes it from ${list[0]?.name ?? 'this deck'}.`;
  const photos = item.photoIds.length ? ' Photos on this item are removed too.' : '';
  openConfirm({
    title: `Delete ${item.tag}?`,
    body: `${where}${photos}`,
    confirmLabel: 'Delete item',
    onConfirm: async () => {
      state.equipment = state.equipment.filter((entry) => entry.id !== item.id);
      if (state.selectedId === item.id) state.selectedId = null;
      for (const id of item.photoIds) state.photoBlobs.delete(id);
      await deleteEquipment(item);
      state.sheet = null;
      await saveView();
      render();
    },
  });
}

async function deleteModule(module: Module): Promise<void> {
  const doomed = state.equipment.filter((item) => item.moduleId === module.id);
  state.modules = state.modules.filter((entry) => entry.id !== module.id);
  state.equipment = state.equipment.filter((item) => item.moduleId !== module.id);
  for (const item of doomed) for (const id of item.photoIds) state.photoBlobs.delete(id);
  if (state.moduleId === module.id) state.selectedId = null;
  await applyEdits({ deleteModuleIds: [module.id], deleteEquipment: doomed });
  ensureView();
  state.sheet = null;
  await saveView();
  render();
}

function moveDeck(module: Module, deckId: string, dir: -1 | 1): void {
  const decks = sortedDecks(module);
  const index = decks.findIndex((deck) => deck.id === deckId);
  const next = index + dir;
  if (index < 0 || next < 0 || next >= decks.length) return;
  const [moved] = decks.splice(index, 1);
  decks.splice(next, 0, moved);
  decks.forEach((deck, order) => {
    deck.order = order;
  });
  module.decks = decks;
  module.updatedAt = Date.now();
  void putModule(module).then(() => {
    state.sheet = { kind: 'modules' };
    render();
  });
}

function deckRemovalCopy(module: Module, deck: Deck): string {
  let onlyHere = 0;
  let passing = 0;
  for (const item of state.equipment) {
    if (item.moduleId !== module.id) continue;
    const span = spanDeckList(module, item);
    if (!span.some((entry) => entry.id === deck.id)) continue;
    if (span.length === 1) onlyHere += 1;
    else passing += 1;
  }
  const parts = [`Remove ${deck.name}?`];
  if (onlyHere) parts.push(`${onlyHere} item${onlyHere === 1 ? '' : 's'} only on this deck will be deleted.`);
  if (passing) parts.push(`${passing} item${passing === 1 ? '' : 's'} that also span other decks will stay on those decks.`);
  if (!onlyHere && !passing) parts.push('This deck is empty.');
  return parts.join(' ');
}

async function removeDeck(module: Module, deck: Deck): Promise<void> {
  if (module.decks.length <= 1) {
    toast('A module keeps at least one deck. Rename it if you want a different name.');
    return;
  }
  const before = sortedDecks(module);
  const deleted: Equipment[] = [];
  const updated: Equipment[] = [];
  for (const item of state.equipment) {
    if (item.moduleId !== module.id) continue;
    const span = spanDeckList(module, item);
    if (!span.some((entry) => entry.id === deck.id)) continue;
    const remaining = span.filter((entry) => entry.id !== deck.id);
    if (!remaining.length) {
      deleted.push(item);
      continue;
    }
    const next: Equipment = { ...item, photoIds: [...item.photoIds], updatedAt: Date.now() };
    if (next.spanStartDeckId === deck.id) next.spanStartDeckId = remaining[0].id;
    if (next.spanEndDeckId === deck.id) next.spanEndDeckId = remaining[remaining.length - 1].id;
    if (next.deckId === deck.id) {
      const oldIndex = span.findIndex((entry) => entry.id === deck.id);
      const neighbor = span[oldIndex + 1] ?? span[oldIndex - 1];
      next.deckId = remaining.find((entry) => entry.id === neighbor?.id)?.id ?? remaining[0].id;
    }
    updated.push(next);
  }
  const decks = before.filter((entry) => entry.id !== deck.id);
  decks.forEach((entry, order) => {
    entry.order = order;
  });
  module.decks = decks;
  module.updatedAt = Date.now();
  for (const item of updated) {
    const index = state.equipment.findIndex((entry) => entry.id === item.id);
    if (index >= 0) state.equipment[index] = item;
  }
  const removedIds = new Set(deleted.map((item) => item.id));
  state.equipment = state.equipment.filter((item) => !removedIds.has(item.id));
  for (const item of deleted) for (const id of item.photoIds) state.photoBlobs.delete(id);
  if (state.selectedId && removedIds.has(state.selectedId)) state.selectedId = null;
  if (state.deckId === deck.id) {
    const index = before.findIndex((entry) => entry.id === deck.id);
    state.deckId = (before[index + 1] ?? before[index - 1])?.id ?? decks[0]?.id ?? '';
  }
  await applyEdits({ modules: [module], upsertEquipment: updated, deleteEquipment: deleted });
  state.sheet = { kind: 'modules' };
  await saveView();
  render();
}

function openPhotoMenu(itemId: string): void {
  state.photoTargetId = itemId;
  state.sheet = { kind: 'photo-menu' };
  render();
}

async function openViewer(itemId: string, index: number): Promise<void> {
  const item = state.equipment.find((entry) => entry.id === itemId);
  if (!item) return;
  const photoId = item.photoIds[index];
  if (!photoId) return;
  const blob = await loadPhotoBlob(photoId);
  if (!blob) return;
  state.photoTargetId = itemId;
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = URL.createObjectURL(blob);
  state.sheet = { kind: 'photo-view', index, url: viewerUrl };
  render();
}

async function onPhotoFile(file: File): Promise<void> {
  const item = state.equipment.find((entry) => entry.id === state.photoTargetId);
  if (!item) return;
  try {
    const blob = await resizeImageFile(file);
    const photo = { id: uid(), equipmentId: item.id, blob, createdAt: Date.now() };
    item.photoIds = [...item.photoIds, photo.id];
    item.updatedAt = Date.now();
    await putPhotoAndEquipment(photo, item);
    state.photoBlobs.set(photo.id, blob);
    state.sheet = null;
    render();
    toast('Photo saved on this phone.');
  } catch {
    toast('Could not read that photo. Try a JPEG or take a new one with the camera.');
  }
}

async function prepareBackup(): Promise<void> {
  toast('Preparing backup…');
  try {
    const json = await toBackupJson(await loadEverything());
    state.readyBackup = json;
    state.sheet = { kind: 'backup-ready' };
    render();
  } catch {
    toast('Could not create the backup.');
  }
}

async function onImportFile(file: File): Promise<void> {
  if (file.size > 120 * 1024 * 1024) {
    toast('That backup is larger than 120 MB.');
    return;
  }
  try {
    const backup = parseBackup(await file.text());
    const modules = backup.modules.length;
    const items = backup.equipment.length;
    const photos = backup.photos.length;
    state.sheet = {
      kind: 'import',
      backup,
      summary: `This file has ${modules} module${modules === 1 ? '' : 's'}, ${items} item${items === 1 ? '' : 's'}, and ${photos} photo${photos === 1 ? '' : 's'}.`,
    };
    render();
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Could not read that backup.');
  }
}

async function applyImport(mode: 'merge' | 'replace', backup: Persisted): Promise<void> {
  const local = await loadEverything();
  const next = mode === 'merge' ? mergePersisted(local, backup) : backup;
  await writeAll(next);
  state.modules = next.modules;
  state.equipment = next.equipment;
  state.photoBlobs.clear();
  revokeThumbs();
  ensureView();
  state.sheet = null;
  state.view = 'map';
  await saveView();
  render();
  toast(mode === 'merge' ? 'Backup merged.' : 'Backup loaded.');
}

function nextModuleName(): string {
  const names = new Set(state.modules.map((module) => module.name));
  let n = state.modules.length + 1;
  while (names.has(`Module ${n}`)) n += 1;
  return `Module ${n}`;
}

function bindStatic(): void {
  must('module-open').addEventListener('click', () => {
    state.sheet = { kind: 'modules' };
    render();
  });
  must('empty-add').addEventListener('click', () => openText({
    title: 'New module',
    label: 'Name',
    value: nextModuleName(),
    maxLength: 60,
    onSave: async (name) => {
      const module = createModule(name, 0);
      state.modules.push(module);
      state.moduleId = module.id;
      state.deckId = module.decks[0].id;
      await putModule(module);
      await saveView();
    },
  }));
  must('search-open').addEventListener('click', () => {
    state.view = 'search';
    state.placing = false;
    render();
    mustInput('search-input').focus();
  });
  must('search-back').addEventListener('click', () => {
    state.view = 'map';
    render();
  });
  const searchInput = mustInput('search-input');
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    state.searchId = null;
    renderSearch();
  });
  must('search-clear').addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    state.searchId = null;
    renderSearch();
    searchInput.focus();
  });
  must('deck-prev').addEventListener('click', () => must('deck-tabs').scrollBy({ left: -140, behavior: 'smooth' }));
  must('deck-next').addEventListener('click', () => must('deck-tabs').scrollBy({ left: 140, behavior: 'smooth' }));
  for (const key of EDGE_KEYS) {
    must(`edge-${key}`).addEventListener('click', () => openEdges(key));
  }
  must('add-btn').addEventListener('click', () => {
    if (state.sheet || !currentDeck()) return;
    state.placing = !state.placing;
    render();
  });
  must('fit-zoom').addEventListener('click', () => {
    resetDeckView(state.deckId);
    applyZoom();
  });
  bindMapGestures();
  must('map-plot').addEventListener('click', (ev) => {
    if (!state.placing || Date.now() < ignorePlaceUntil) return;
    const target = ev.target;
    const world = document.getElementById('map-world');
    if (target !== must('map-plot') && target !== world) return;
    const spot = fractionFromClient(ev.clientX, ev.clientY);
    if (!spot) return;
    openCreate(clamp(spot.x, 0.04, 0.96), clamp(spot.y, 0.04, 0.96));
  });
  for (const id of ['file-camera', 'file-library'] as const) {
    mustInput(id).addEventListener('change', () => {
      const input = mustInput(id);
      const file = input.files?.[0];
      input.value = '';
      if (file) void onPhotoFile(file);
    });
  }
  mustInput('file-import').addEventListener('change', () => {
    const input = mustInput('file-import');
    const file = input.files?.[0];
    input.value = '';
    if (file) void onImportFile(file);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.sheet) {
      ev.preventDefault();
      closeSheet();
    }
  });
}

async function loadPhotoBlob(id: string): Promise<Blob | null> {
  const cached = state.photoBlobs.get(id);
  if (cached) return cached;
  const record = await getPhoto(id);
  if (!record) return null;
  state.photoBlobs.set(id, record.blob);
  return record.blob;
}

function revokeThumbs(): void {
  for (const url of thumbUrls) URL.revokeObjectURL(url);
  thumbUrls.length = 0;
}

function fitMap(): void {
  const slot = document.getElementById('map-slot');
  const card = document.getElementById('map-card');
  if (!slot || !card || slot.hidden) return;
  const aspect = deckAspect(deckShape(currentDeck()));
  const slotWidth = slot.clientWidth;
  const slotHeight = slot.clientHeight;
  if (slotWidth < 80 || slotHeight < 80) return;
  let width = slotWidth;
  let height = width / aspect;
  if (height > slotHeight) {
    height = slotHeight;
    width = height * aspect;
  }
  card.style.width = `${Math.floor(width)}px`;
  card.style.height = `${Math.floor(height)}px`;
  applyZoom();
}

function currentMapView(): MapView {
  return deckViews.get(state.deckId) ?? fittedView();
}

function resetDeckView(deckId: string): void {
  if (deckId) deckViews.set(deckId, fittedView());
}

function fractionFromClient(clientX: number, clientY: number): { x: number; y: number } | null {
  const plot = document.getElementById('map-plot');
  if (!plot) return null;
  const rect = plot.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return clientToFraction(clientX, clientY, rect, currentMapView());
}

function applyZoom(): void {
  const plot = document.getElementById('map-plot');
  const world = document.getElementById('map-world');
  if (!plot || !world) return;
  const view = currentMapView();
  const width = plot.clientWidth;
  const height = plot.clientHeight;
  const tx = width / 2 - view.originX * width * view.scale;
  const ty = height / 2 - view.originY * height * view.scale;
  world.style.transform = `translate(${tx}px, ${ty}px) scale(${view.scale})`;
  plot.dataset.zoom = view.scale.toFixed(2);
  const module = currentModule();
  const deck = currentDeck();
  const count = module && deck ? itemsOn(module, deck.id).length : 0;
  const crowded = count >= CROWDED_COUNT;
  const screen = markerScreenScale(view.scale, crowded);
  for (const marker of world.querySelectorAll<HTMLElement>('.marker')) {
    const id = marker.dataset.id;
    const item = id ? state.equipment.find((entry) => entry.id === id) : undefined;
    if (item) layoutMarker(marker, item);
    const selected = marker.classList.contains('is-selected') || marker.classList.contains('is-highlight');
    const lift = marker.classList.contains('is-dragging') ? 1.08 : 1;
    const footprint = marker.classList.contains('is-footprint');
    const scale = footprint ? lift : (screen / view.scale) * lift;
    marker.style.transform = `translate(-50%, -50%) scale(${scale})`;
    marker.style.setProperty('--inv', footprint ? String(1 / view.scale) : '1');
    const labelHidden = footprint
      ? false
      : hideMarkerLabel(view.scale, crowded, selected);
    marker.classList.toggle('is-label-hidden', labelHidden);
  }
  const fit = document.getElementById('fit-zoom');
  if (fit) {
    const zoomed = view.scale > 1.05;
    fit.dataset.zoom = view.scale.toFixed(2);
    fit.setAttribute('aria-label', zoomed ? `Fit map, now ${view.scale.toFixed(1)} times` : 'Fit map');
  }
}

function bindMapGestures(): void {
  const card = must('map-card');
  const plot = must('map-plot');
  const points = new Map<number, { x: number; y: number }>();
  let pinch: { start: MapView; fraction: { x: number; y: number }; distance: number } | null = null;

  const syncPoint = (ev: PointerEvent) => {
    points.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  };
  const dropPoint = (id: number) => {
    points.delete(id);
    if (points.size < 2 && pinch) {
      pinch = null;
      state.pinching = false;
      ignorePlaceUntil = Date.now() + 120;
    }
  };

  card.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    syncPoint(ev);
    if (points.size !== 2) return;
    const [a, b] = [...points.values()];
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const fraction = fractionFromClient(midX, midY) ?? { x: 0.5, y: 0.5 };
    pinch = {
      start: { ...currentMapView() },
      fraction,
      distance: Math.hypot(a.x - b.x, a.y - b.y),
    };
    state.pinching = true;
    for (const cancel of cancelDrag) cancel();
  }, { capture: true });

  card.addEventListener('pointermove', (ev) => {
    if (!points.has(ev.pointerId)) return;
    syncPoint(ev);
    if (!pinch || points.size < 2) return;
    ev.preventDefault();
    const [a, b] = [...points.values()];
    const rect = plot.getBoundingClientRect();
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const next = viewForPinch(
      pinch.start,
      pinch.fraction,
      pinch.distance,
      Math.hypot(a.x - b.x, a.y - b.y),
      midX - rect.left,
      midY - rect.top,
      rect.width,
      rect.height,
    );
    deckViews.set(state.deckId, next);
    applyZoom();
  }, { capture: true });

  card.addEventListener('pointerup', (ev) => dropPoint(ev.pointerId), { capture: true });
  card.addEventListener('pointercancel', (ev) => dropPoint(ev.pointerId), { capture: true });

  plot.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const rect = plot.getBoundingClientRect();
    const before = clientToFraction(ev.clientX, ev.clientY, rect, currentMapView());
    const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
    const scale = clamp(currentMapView().scale * factor, 1, 6);
    deckViews.set(state.deckId, clampView({
      scale,
      originX: before.x - (ev.clientX - rect.left - rect.width / 2) / (rect.width * scale),
      originY: before.y - (ev.clientY - rect.top - rect.height / 2) / (rect.height * scale),
    }));
    applyZoom();
  }, { passive: false });
}

function toast(message: string): void {
  const node = must('toast');
  node.textContent = message;
  node.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    node.hidden = true;
  }, 3200);
}

function isEquipmentTypeValue(value: string): value is EquipmentType {
  return EQUIPMENT_TYPES.some((type) => type.id === value);
}

function must(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node;
}

function mustInput(id: string): HTMLInputElement {
  const node = must(id);
  if (!(node instanceof HTMLInputElement)) throw new Error(`#${id} is not an input`);
  return node;
}
