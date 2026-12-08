import type { Equipment } from './types';

/** Map y grows downward, so a small y is the north side of the deck. */
export function zoneLabel(x: number, y: number): string {
  const col = x < 0.34 ? 'W' : x > 0.66 ? 'E' : '';
  const row = y < 0.34 ? 'N' : y > 0.66 ? 'S' : '';
  const key = `${row}${col}`;
  const names: Record<string, string> = {
    N: 'North side',
    S: 'South side',
    E: 'East side',
    W: 'West side',
    NE: 'NE corner',
    NW: 'NW corner',
    SE: 'SE corner',
    SW: 'SW corner',
    '': 'Center',
  };
  return names[key] ?? 'Center';
}

export function nearbyText(items: Equipment[], id: string): string {
  const self = items.find((item) => item.id === id);
  if (!self) return 'None';
  const ranked = items
    .filter((item) => item.id !== id)
    .map((item) => ({
      item,
      distance: (item.x - self.x) ** 2 + (item.y - self.y) ** 2,
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 2);
  if (!ranked.length) return 'None on this deck';
  return ranked
    .map(({ item }) => {
      const extra = item.description.trim();
      return extra && extra.length <= 24 ? `${item.tag} (${extra})` : item.tag;
    })
    .join(', ');
}
