import type { EquipmentType } from './types';

export const ICONS: Record<EquipmentType, string> = {
  pump: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.25" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.2 8.7 16.1 12 10.2 15.3Z" fill="currentColor"/></svg>`,
  exchanger: `<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M5 6.5h22M5 12h22M5 17.5h22" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  vessel: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/></svg>`,
  control_valve: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.6 5.1 12 12 3.6 18.9ZM20.4 5.1 12 12l8.4 6.9Z"/></svg>`,
  safety_shower: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6v2.4M7.6 5.2h8.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M9 5.2c.15 1.5.2 2.1.2 2.1M12 5.2v2.3M15 5.2c-.15 1.5-.2 2.1-.2 2.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="11.3" r="1.45" fill="currentColor"/><path d="M12 12.8v3.1M9.5 20.4 12 15.9l2.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  fire_protection: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.2 7.2h5.2a1.7 1.7 0 0 1 1.7 1.7v8.6a2 2 0 0 1-2 2H9.6a1.8 1.8 0 0 1-1.8-1.8V9a1.8 1.8 0 0 1 1.4-1.8Z"/><path d="M12 7.1V4.6h3.5M8 4.7h2.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  stairs: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 19.5h5.2v-4.6h4.6V10h4.8V5.2H21V8.4h-4.2v4.9h-4.6v4.6H3v1.6Z"/></svg>`,
  instrument: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 13 16.3 9.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="13" r="1.25" fill="currentColor"/></svg>`,
  other: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" fill="currentColor"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".85"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".85"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" fill="currentColor" opacity=".7"/></svg>`,
};

export function iconSpan(type: EquipmentType): HTMLElement {
  const span = document.createElement('span');
  span.className = 'svg';
  span.innerHTML = ICONS[type];
  return span;
}
