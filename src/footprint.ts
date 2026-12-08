import { clamp, type Equipment, type EquipmentType } from './types';

export const MIN_FOOTPRINT = 0.025;
/** Below this on-screen size, draw the icon instead of a filled footprint. */
export const ICON_FALLBACK_PX = 56;

export type HandleName = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function hasCustomFootprint(item: { w?: number; h?: number }): boolean {
  return typeof item.w === 'number' && typeof item.h === 'number' && item.w > 0 && item.h > 0;
}

export function isRoundFootprint(item: { round?: boolean; type: EquipmentType }): boolean {
  if (item.round === true) return true;
  if (item.round === false) return false;
  return item.type === 'vessel';
}

/** Pixel size of the default icon, matching the markers used before footprints. */
export function iconPixels(type: EquipmentType): { w: number; h: number } {
  if (type === 'exchanger') return { w: 58, h: 40 };
  return { w: 46, h: 46 };
}

export function iconFractions(plotWidth: number, plotHeight: number, type: EquipmentType): { w: number; h: number } {
  const px = iconPixels(type);
  return {
    w: clamp(px.w / Math.max(plotWidth, 1), MIN_FOOTPRINT, 0.5),
    h: clamp(px.h / Math.max(plotHeight, 1), MIN_FOOTPRINT, 0.5),
  };
}

export function footprintFractions(item: Equipment, plotWidth: number, plotHeight: number): { w: number; h: number } {
  if (hasCustomFootprint(item)) return { w: item.w as number, h: item.h as number };
  return iconFractions(plotWidth, plotHeight, item.type);
}

/** Filled shape only when the footprint is large enough on screen at this zoom. */
export function showFilledFootprint(
  item: Equipment,
  plotWidth: number,
  plotHeight: number,
  zoom: number,
): boolean {
  if (!hasCustomFootprint(item)) return false;
  const wPx = plotWidth * (item.w as number) * zoom;
  const hPx = plotHeight * (item.h as number) * zoom;
  return Math.max(wPx, hPx) >= ICON_FALLBACK_PX;
}

export function edgesOf(x: number, y: number, w: number, h: number): Edges {
  return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
}

/** Move the edges a handle controls. The opposite edges stay put. */
export function resizeByHandle(start: Edges, handle: HandleName, x: number, y: number): { x: number; y: number; w: number; h: number } {
  let { left, right, top, bottom } = start;
  const min = MIN_FOOTPRINT;
  if (handle === 'e' || handle === 'ne' || handle === 'se') right = clamp(x, left + min, 0.99);
  if (handle === 'w' || handle === 'nw' || handle === 'sw') left = clamp(x, 0.01, right - min);
  if (handle === 's' || handle === 'se' || handle === 'sw') bottom = clamp(y, top + min, 0.99);
  if (handle === 'n' || handle === 'ne' || handle === 'nw') top = clamp(y, 0.01, bottom - min);
  const w = right - left;
  const h = bottom - top;
  return { x: (left + right) / 2, y: (top + bottom) / 2, w, h };
}

export function rotateFootprint(w: number, h: number, x: number, y: number): { w: number; h: number; x: number; y: number } {
  const nextW = h;
  const nextH = w;
  return {
    w: nextW,
    h: nextH,
    x: clamp(x, nextW / 2, 1 - nextW / 2),
    y: clamp(y, nextH / 2, 1 - nextH / 2),
  };
}
