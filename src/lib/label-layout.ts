import type { MillimetreSize } from '@/lib/page-size';

export type LabelPreset = MillimetreSize & {
  id: string;
  name: string;
  detail: string;
  kind: 'sheet' | 'single';
  labelWidthMm: number;
  labelHeightMm: number;
  columns: number;
  rows: number;
  marginTopMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
};

const A4 = { widthMm: 210, heightMm: 297 };

function sheet(preset: Omit<LabelPreset, 'kind' | 'widthMm' | 'heightMm'> & { page?: MillimetreSize }): LabelPreset {
  const page = preset.page ?? A4;
  return {
    ...preset,
    kind: 'sheet',
    widthMm: page.widthMm,
    heightMm: page.heightMm,
  };
}

function single(id: string, name: string, detail: string, widthMm: number, heightMm: number): LabelPreset {
  return {
    id,
    name,
    detail,
    kind: 'single',
    widthMm,
    heightMm,
    labelWidthMm: widthMm,
    labelHeightMm: heightMm,
    columns: 1,
    rows: 1,
    marginTopMm: 0,
    marginLeftMm: 0,
    gapXMm: 0,
    gapYMm: 0,
  };
}

export const LABEL_PRESETS: LabelPreset[] = [
  sheet({
    id: 'avery-l7160-21',
    name: 'A4 21-up',
    detail: 'Avery L7160 · 63.5 × 38.1 mm',
    labelWidthMm: 63.5,
    labelHeightMm: 38.1,
    columns: 3,
    rows: 7,
    marginTopMm: 15.15,
    marginLeftMm: 7.21,
    gapXMm: 2.5,
    gapYMm: 0,
  }),
  sheet({
    id: 'avery-l7161-18',
    name: 'A4 18-up',
    detail: 'Avery L7161 · 63.5 × 46.6 mm',
    labelWidthMm: 63.5,
    labelHeightMm: 46.6,
    columns: 3,
    rows: 6,
    marginTopMm: 8.7,
    marginLeftMm: 7.25,
    gapXMm: 2.5,
    gapYMm: 0,
  }),
  sheet({
    id: 'avery-l7162-16',
    name: 'A4 16-up',
    detail: 'Avery L7162 · 99.1 × 33.9 mm',
    labelWidthMm: 99.1,
    labelHeightMm: 33.9,
    columns: 2,
    rows: 8,
    marginTopMm: 12.9,
    marginLeftMm: 4.65,
    gapXMm: 2.5,
    gapYMm: 0,
  }),
  sheet({
    id: 'avery-l7163-14',
    name: 'A4 14-up',
    detail: 'Avery L7163 · 99.1 × 38.1 mm',
    labelWidthMm: 99.1,
    labelHeightMm: 38.1,
    columns: 2,
    rows: 7,
    marginTopMm: 15.15,
    marginLeftMm: 4.65,
    gapXMm: 2.5,
    gapYMm: 0,
  }),
  sheet({
    id: 'avery-l7651-65',
    name: 'A4 65-up',
    detail: 'Avery L7651 · 38.1 × 21.2 mm',
    labelWidthMm: 38.1,
    labelHeightMm: 21.2,
    columns: 5,
    rows: 13,
    marginTopMm: 10.7,
    marginLeftMm: 4.75,
    gapXMm: 2.5,
    gapYMm: 0,
  }),
  single('tape-62', '62 mm tape', 'Brother-style continuous · 62 × 100 mm', 62, 100),
  single('label-50x25', '50 × 25 mm', 'Small die-cut label', 50, 25),
  single('label-100x50', '100 × 50 mm', 'Wide die-cut label', 100, 50),
];

export const CUSTOM_LABEL_PRESET_ID = 'custom';

export function labelPresetById(id: string): LabelPreset {
  return LABEL_PRESETS.find((preset) => preset.id === id) ?? LABEL_PRESETS[0];
}

export function slotsPerPage(preset: LabelPreset): number {
  return preset.columns * preset.rows;
}

export function presetFitsPage(preset: LabelPreset): boolean {
  const usedWidth = preset.marginLeftMm + preset.columns * preset.labelWidthMm + Math.max(0, preset.columns - 1) * preset.gapXMm;
  const usedHeight = preset.marginTopMm + preset.rows * preset.labelHeightMm + Math.max(0, preset.rows - 1) * preset.gapYMm;
  return usedWidth <= preset.widthMm + 0.2 && usedHeight <= preset.heightMm + 0.2;
}

export function customLabelPreset(widthMm: number, heightMm: number): LabelPreset | null {
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) {
    return null;
  }
  const width = Math.round(widthMm * 10) / 10;
  const height = Math.round(heightMm * 10) / 10;
  if (width < 15 || height < 15 || width > 297 || height > 420) {
    return null;
  }
  return {
    ...single(CUSTOM_LABEL_PRESET_ID, 'Custom', `${width} × ${height} mm`, width, height),
  };
}

export type PlacedLabel = {
  pageIndex: number;
  column: number;
  row: number;
  xMm: number;
  yMm: number;
};

export function clampStartPosition(preset: LabelPreset, startPosition: number): number {
  if (preset.kind !== 'sheet') {
    return 1;
  }
  const max = slotsPerPage(preset);
  if (!Number.isFinite(startPosition)) {
    return 1;
  }
  return Math.min(max, Math.max(1, Math.round(startPosition)));
}

export function placeLabels(preset: LabelPreset, count: number, startPosition: number): PlacedLabel[] {
  const perPage = slotsPerPage(preset);
  const start = clampStartPosition(preset, startPosition);
  const placed: PlacedLabel[] = [];
  for (let index = 0; index < count; index += 1) {
    const slot = start - 1 + index;
    const pageIndex = Math.floor(slot / perPage);
    const slotIndex = slot % perPage;
    const column = slotIndex % preset.columns;
    const row = Math.floor(slotIndex / preset.columns);
    placed.push({
      pageIndex,
      column,
      row,
      xMm: preset.marginLeftMm + column * (preset.labelWidthMm + preset.gapXMm),
      yMm: preset.marginTopMm + row * (preset.labelHeightMm + preset.gapYMm),
    });
  }
  return placed;
}

export function pageCountForLabels(preset: LabelPreset, count: number, startPosition: number): number {
  if (count <= 0) {
    return 0;
  }
  const placed = placeLabels(preset, count, startPosition);
  return placed[placed.length - 1].pageIndex + 1;
}

export type LabelContentBox = {
  paddingMm: number;
  qrMm: number;
  fontMm: number;
  lineMm: number;
};

export function labelShowsLogo(preset: LabelPreset, showLogo: boolean): boolean {
  return showLogo && preset.labelHeightMm >= 32 && preset.labelWidthMm >= 45;
}

export function layoutLabelContent(preset: LabelPreset, qrScale: number, fontScale: number, lineCount: number): LabelContentBox {
  const scale = clamp(qrScale, 0.35, 0.92);
  const font = clamp(fontScale, 0.7, 1.6);
  const paddingMm = preset.labelHeightMm < 28 ? 1 : 1.6;
  const innerWidth = Math.max(8, preset.labelWidthMm - paddingMm * 2);
  const innerHeight = Math.max(8, preset.labelHeightMm - paddingMm * 2);
  const fontMm = clamp(2.4 * font, 1.5, preset.labelHeightMm < 28 ? 2.4 : 4.2);
  const lineMm = fontMm * 1.25;
  const textMm = lineCount * lineMm;
  const maxQr = Math.min(innerWidth * 0.62, innerHeight - Math.min(textMm, innerHeight * 0.55));
  const qrMm = clamp(Math.min(innerWidth, innerHeight) * scale, 8, Math.max(8, maxQr));
  return { paddingMm, qrMm, fontMm, lineMm };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}
