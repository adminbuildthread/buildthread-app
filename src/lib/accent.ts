export const ACCENT_IDS = ['blue', 'yellow', 'red', 'teal', 'green'] as const;

export type AccentId = (typeof ACCENT_IDS)[number];

export type AccentProfile = {
  id: AccentId;
  label: string;
  /** Solid colour used on buttons. */
  color: string;
};

export const DEFAULT_ACCENT_ID: AccentId = 'blue';

/**
 * Yellow, red, teal, and green follow the public tool colours tradespeople
 * recognise. Names stay as colours. Blue is the app's own button colour.
 */
export const ACCENT_PROFILES: readonly AccentProfile[] = [
  { id: 'blue', label: 'Blue', color: '#208AEF' },
  { id: 'yellow', label: 'Yellow', color: '#FEBD17' },
  { id: 'red', label: 'Red', color: '#DB011C' },
  { id: 'teal', label: 'Teal', color: '#008A97' },
  { id: 'green', label: 'Green', color: '#46B82E' },
];

export function accentProfile(id: string | null | undefined): AccentProfile {
  return ACCENT_PROFILES.find((profile) => profile.id === id) ?? ACCENT_PROFILES[0];
}

/** Text that stays readable on a filled button. Yellow needs dark text. */
export function accentInk(hex: string): '#11181C' | '#FFFFFF' {
  const value = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(value)) {
    return '#FFFFFF';
  }
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.64 ? '#11181C' : '#FFFFFF';
}
