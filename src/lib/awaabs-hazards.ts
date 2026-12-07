/**
 * Phase 2 hazard categories from the 30 November 2026 guidance.
 * Falls is one category covering level, stairs, and between levels.
 * Domestic hygiene covers sanitation, drainage, food safety, and pests.
 */

export const AWAABS_HAZARDS = [
  {
    id: 'damp-mould',
    label: 'Damp and mould',
    subtitle: 'Phase 1, and still in force.',
  },
  {
    id: 'excess-cold',
    label: 'Excess cold',
    subtitle: 'The home cannot be kept warm enough.',
  },
  {
    id: 'excess-heat',
    label: 'Excess heat',
    subtitle: 'The home cannot be kept safely cool.',
  },
  {
    id: 'falls',
    label: 'Falls',
    subtitle: 'On the level, on stairs, and between levels.',
  },
  {
    id: 'structural-collapse',
    label: 'Structural collapse',
    subtitle: 'Collapse, or parts of the building falling.',
  },
  {
    id: 'fire-explosions',
    label: 'Fire and explosions',
    subtitle: 'Fire, smoke, or an explosion risk.',
  },
  {
    id: 'electrical',
    label: 'Electrical hazards',
    subtitle: 'Shock, burns, or a fire risk from the wiring.',
  },
  {
    id: 'domestic-hygiene',
    label: 'Domestic hygiene',
    subtitle: 'Sanitation, drainage, food safety, and pests.',
  },
] as const;

export type AwaabsHazardId = (typeof AWAABS_HAZARDS)[number]['id'];

const HAZARD_IDS = new Set<string>(AWAABS_HAZARDS.map((hazard) => hazard.id));

export function isAwaabsHazardId(value: string): value is AwaabsHazardId {
  return HAZARD_IDS.has(value);
}

export function awaabsHazardLabel(id: string): string {
  return AWAABS_HAZARDS.find((hazard) => hazard.id === id)?.label ?? id;
}
