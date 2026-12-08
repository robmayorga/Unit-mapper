import { sortedDecks, type Deck, type Equipment, type Module } from './types';

export interface SpanRef {
  deckId: string;
  spanStartDeckId: string;
  spanEndDeckId: string;
}

/** Decks from the lower endpoint through the upper endpoint, in deck order. */
export function spanDeckList(module: Module, item: SpanRef): Deck[] {
  const decks = sortedDecks(module);
  const indexOf = (id: string) => decks.findIndex((deck) => deck.id === id);
  let start = indexOf(item.spanStartDeckId);
  let end = indexOf(item.spanEndDeckId);
  const home = indexOf(item.deckId);
  if (start < 0) start = home;
  if (end < 0) end = home;
  if (start < 0 || end < 0) return home >= 0 ? [decks[home]] : [];
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  return decks.slice(lo, hi + 1);
}

export function itemOnDeck(module: Module, item: SpanRef, deckId: string): boolean {
  return spanDeckList(module, item).some((deck) => deck.id === deckId);
}

/** Dashed style: the item is visible here, and this is not its home deck. */
export function isPassthrough(module: Module, item: SpanRef, deckId: string): boolean {
  const list = spanDeckList(module, item);
  if (list.length < 2) return false;
  if (deckId === item.deckId) return false;
  return list.some((deck) => deck.id === deckId);
}

/** Full names, such as Grade–Deck 3. A single deck returns that deck's name. */
export function rangeLabel(module: Module, item: SpanRef): string {
  const list = spanDeckList(module, item);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0].name;
  return `${list[0].name}\u2013${list[list.length - 1].name}`;
}

/** Short badge, such as G–D3. Empty when the item lives on one deck. */
export function rangeBadge(module: Module, item: SpanRef): string {
  const list = spanDeckList(module, item);
  if (list.length < 2) return '';
  return `${deckAbbrev(list[0].name)}\u2013${deckAbbrev(list[list.length - 1].name)}`;
}

export function searchPlace(module: Module, item: SpanRef): string {
  const where = rangeLabel(module, item);
  return `${module.name} \u00b7 ${where}`;
}

export function resultLine(module: Module, item: Equipment): string {
  return `${item.tag} \u00b7 ${searchPlace(module, item)}`;
}

/**
 * Grade → G, Deck 3 → D3, Roof → R. Other names use the first letter,
 * plus a number when the name has one (Platform 2 → P2).
 */
export function deckAbbrev(name: string): string {
  const trimmed = name.trim();
  const deck = trimmed.match(/^deck\s*(\d+)/i);
  if (deck) return `D${deck[1]}`;
  if (/^grade\b/i.test(trimmed)) return 'G';
  if (/^roof\b/i.test(trimmed)) return 'R';
  if (/^mezz/i.test(trimmed)) return 'M';
  const letter = (trimmed.match(/[A-Za-z]/)?.[0] ?? 'D').toUpperCase();
  const num = trimmed.match(/(\d+)/);
  return num ? `${letter}${num[1]}` : letter;
}

/** The saved span always includes the home deck, even if the pickers sit to one side of it. */
export function resolveSpan(
  module: Module,
  primaryId: string,
  spans: boolean,
  startId: string,
  endId: string,
): { primaryId: string; startId: string; endId: string } {
  const decks = sortedDecks(module);
  if (!decks.length) return { primaryId, startId, endId };
  const indexOf = (id: string) => decks.findIndex((deck) => deck.id === id);
  let home = indexOf(primaryId);
  if (home < 0) home = 0;
  let start = spans ? indexOf(startId) : home;
  let end = spans ? indexOf(endId) : home;
  if (start < 0) start = home;
  if (end < 0) end = home;
  const lo = Math.min(start, end, home);
  const hi = Math.max(start, end, home);
  return {
    primaryId: decks[home].id,
    startId: decks[lo].id,
    endId: decks[hi].id,
  };
}

export function formatNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

export function normalizeItem(module: Module, item: Equipment): Equipment | null {
  const decks = sortedDecks(module);
  if (!decks.length) return null;
  const ids = new Set(decks.map((deck) => deck.id));
  if (!ids.has(item.spanStartDeckId)) {
    item.spanStartDeckId = ids.has(item.deckId) ? item.deckId : decks[0].id;
  }
  if (!ids.has(item.spanEndDeckId)) {
    item.spanEndDeckId = ids.has(item.deckId) ? item.deckId : decks[decks.length - 1].id;
  }
  const list = spanDeckList(module, item);
  if (!list.length) return null;
  if (!list.some((deck) => deck.id === item.deckId)) item.deckId = list[0].id;
  return item;
}
