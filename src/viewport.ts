import { clamp } from './types';

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;
/** Below this zoom, a crowded deck hides labels and draws smaller icons. */
export const LABEL_ZOOM = 1.45;
export const CROWDED_COUNT = 8;

export interface MapView {
  scale: number;
  originX: number;
  originY: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function fittedView(): MapView {
  return { scale: 1, originX: 0.5, originY: 0.5 };
}

export function clampView(view: MapView): MapView {
  const scale = clamp(view.scale, MIN_ZOOM, MAX_ZOOM);
  const half = 0.5 / scale;
  return {
    scale,
    originX: clamp(view.originX, half, 1 - half),
    originY: clamp(view.originY, half, 1 - half),
  };
}

/** Map a screen point to the 0–1 fraction of the deck, at the current zoom. */
export function clientToFraction(clientX: number, clientY: number, rect: Box, view: MapView): { x: number; y: number } {
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  return {
    x: view.originX + (localX - rect.width / 2) / (rect.width * view.scale),
    y: view.originY + (localY - rect.height / 2) / (rect.height * view.scale),
  };
}

/**
 * Pinch: scale around the deck point that was under the fingers when the gesture started,
 * then keep that point under the fingers if they also slide.
 */
export function viewForPinch(
  startView: MapView,
  startFraction: { x: number; y: number },
  startDistance: number,
  distance: number,
  localX: number,
  localY: number,
  width: number,
  height: number,
): MapView {
  const scale = clamp(startView.scale * (distance / Math.max(startDistance, 1)), MIN_ZOOM, MAX_ZOOM);
  return clampView({
    scale,
    originX: startFraction.x - (localX - width / 2) / (width * scale),
    originY: startFraction.y - (localY - height / 2) / (height * scale),
  });
}

/** On-screen icon scale. The map zoom is divided back out so icons stay readable. */
export function markerScreenScale(zoom: number, crowded: boolean): number {
  if (crowded && zoom < LABEL_ZOOM) return 0.68;
  return 1;
}

export function hideMarkerLabel(zoom: number, crowded: boolean, selected: boolean): boolean {
  if (selected) return false;
  return crowded && zoom < LABEL_ZOOM;
}
