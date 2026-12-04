import { CUSTOM_LABEL_PRESET_ID, LABEL_PRESETS, customLabelPreset, type LabelPreset } from '@/lib/label-layout';

export type LabelSettings = {
  presetId: string;
  customWidthMm: number;
  customHeightMm: number;
  showLocationName: boolean;
  showJobName: boolean;
  showCompanyName: boolean;
  showLogo: boolean;
  showDate: boolean;
  showInstruction: boolean;
  instruction: string;
  showIdText: boolean;
  qrScale: number;
  fontScale: number;
  border: boolean;
  copies: number;
  startPosition: number;
};

export const defaultLabelSettings: LabelSettings = {
  presetId: 'avery-l7160-21',
  customWidthMm: 62,
  customHeightMm: 40,
  showLocationName: true,
  showJobName: true,
  showCompanyName: true,
  showLogo: false,
  showDate: true,
  showInstruction: true,
  instruction: 'Scan for fire-stopping records',
  showIdText: false,
  qrScale: 0.72,
  fontScale: 1,
  border: true,
  copies: 1,
  startPosition: 1,
};

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function numberSetting(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, parsed));
}

export function normalizeLabelSettings(value: unknown): LabelSettings {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const presetId = typeof record.presetId === 'string' ? record.presetId : defaultLabelSettings.presetId;
  const known = presetId === CUSTOM_LABEL_PRESET_ID || LABEL_PRESETS.some((preset) => preset.id === presetId);
  return {
    presetId: known ? presetId : defaultLabelSettings.presetId,
    customWidthMm: numberSetting(record.customWidthMm, defaultLabelSettings.customWidthMm, 15, 297),
    customHeightMm: numberSetting(record.customHeightMm, defaultLabelSettings.customHeightMm, 15, 420),
    showLocationName: booleanSetting(record.showLocationName, defaultLabelSettings.showLocationName),
    showJobName: booleanSetting(record.showJobName, defaultLabelSettings.showJobName),
    showCompanyName: booleanSetting(record.showCompanyName, defaultLabelSettings.showCompanyName),
    showLogo: booleanSetting(record.showLogo, defaultLabelSettings.showLogo),
    showDate: booleanSetting(record.showDate, defaultLabelSettings.showDate),
    showInstruction: booleanSetting(record.showInstruction, defaultLabelSettings.showInstruction),
    instruction:
      typeof record.instruction === 'string'
        ? record.instruction.trim().slice(0, 80)
        : defaultLabelSettings.instruction,
    showIdText: booleanSetting(record.showIdText, defaultLabelSettings.showIdText),
    qrScale: numberSetting(record.qrScale, defaultLabelSettings.qrScale, 0.35, 0.92),
    fontScale: numberSetting(record.fontScale, defaultLabelSettings.fontScale, 0.7, 1.6),
    border: booleanSetting(record.border, defaultLabelSettings.border),
    copies: Math.round(numberSetting(record.copies, defaultLabelSettings.copies, 1, 30)),
    startPosition: Math.round(numberSetting(record.startPosition, defaultLabelSettings.startPosition, 1, 200)),
  };
}

export function resolveLabelPreset(settings: LabelSettings): LabelPreset | null {
  if (settings.presetId === CUSTOM_LABEL_PRESET_ID) {
    return customLabelPreset(settings.customWidthMm, settings.customHeightMm);
  }
  return LABEL_PRESETS.find((preset) => preset.id === settings.presetId) ?? LABEL_PRESETS[0];
}
