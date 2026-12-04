import type { LabelSettings } from '@/lib/label-settings';
import {
  labelShowsLogo,
  layoutLabelContent,
  pageCountForLabels,
  placeLabels,
  type LabelPreset,
} from '@/lib/label-layout';
import { escapeHtml } from '@/lib/html';
import { shortLocationId } from '@/lib/location-links';
import { qrSvg } from '@/lib/qr-svg';

export type LabelRecord = {
  id: string;
  name: string;
  itemCode: string;
  url: string;
  stages?: string;
};

export type LabelCopyInput = {
  locationName: string;
  itemCode: string;
  jobName: string;
  companyName: string;
  printedOn: string;
  instruction: string;
  idText: string;
  stages?: string;
};

export function labelTextLines(fields: LabelCopyInput, settings: LabelSettings): string[] {
  const lines: string[] = [];
  if (settings.showLocationName) {
    const name = fields.locationName.trim() || 'Location';
    const code = fields.itemCode.trim();
    lines.push(code ? `${code} · ${name}` : name);
  }
  if (settings.showJobName && fields.jobName.trim()) {
    lines.push(fields.jobName.trim());
  }
  if (settings.showCompanyName && fields.companyName.trim()) {
    lines.push(fields.companyName.trim());
  }
  if (settings.showInstruction && fields.instruction.trim()) {
    lines.push(fields.instruction.trim());
  }
  if (settings.showDate && fields.printedOn.trim()) {
    lines.push(fields.printedOn.trim());
  }
  if (fields.stages?.trim()) {
    lines.push(fields.stages.trim());
  }
  return lines;
}

export function labelShowsLogoMark(preset: LabelPreset, settings: LabelSettings): boolean {
  return labelShowsLogo(preset, settings.showLogo);
}

function mm(value: number): string {
  return `${Math.round(value * 100) / 100}mm`;
}

export function buildLabelHtml({
  preset,
  settings,
  labels,
  jobName,
  companyName,
  printedOn,
  logoDataUri,
}: {
  preset: LabelPreset;
  settings: LabelSettings;
  labels: LabelRecord[];
  jobName: string;
  companyName: string;
  printedOn: string;
  logoDataUri?: string;
}): string {
  const copies = Math.max(1, settings.copies);
  const physical: LabelRecord[] = [];
  labels.forEach((label) => {
    for (let copy = 0; copy < copies; copy += 1) {
      physical.push(label);
    }
  });
  const placed = placeLabels(preset, physical.length, settings.startPosition);
  const pages = pageCountForLabels(preset, physical.length, settings.startPosition);
  const showLogo = labelShowsLogoMark(preset, settings) && Boolean(logoDataUri);
  const sheets = Array.from({ length: pages }, (_, pageIndex) => {
    const cells = placed
      .map((slot, index) => ({ slot, label: physical[index] }))
      .filter((entry) => entry.slot.pageIndex === pageIndex && entry.label)
      .map(({ slot, label }) => {
        const idText = settings.showIdText ? shortLocationId(label.id) : '';
        const lines = labelTextLines(
          {
            locationName: label.name,
            itemCode: label.itemCode,
            jobName,
            companyName,
            printedOn,
            instruction: settings.instruction,
            idText,
            stages: label.stages,
          },
          settings,
        );
        const box = layoutLabelContent(preset, settings.qrScale, settings.fontScale, lines.length + (idText ? 1 : 0));
        const text = lines
          .map((line, lineIndex) => `<div class="${lineIndex === 0 ? 'name' : 'muted'}">${escapeHtml(line)}</div>`)
          .join('');
        const logo = showLogo
          ? `<img class="logo" src="${escapeHtml(logoDataUri ?? '')}" alt="" />`
          : '';
        return `<div class="label${settings.border ? ' bordered' : ''}" style="left:${mm(slot.xMm)};top:${mm(slot.yMm)};width:${mm(preset.labelWidthMm)};height:${mm(preset.labelHeightMm)};padding:${mm(box.paddingMm)};font-size:${mm(box.fontMm)};line-height:${mm(box.lineMm)}">
          <div class="qr" style="width:${mm(box.qrMm)};height:${mm(box.qrMm)}">${qrSvg(label.url)}${idText ? `<div class="id">${escapeHtml(idText)}</div>` : ''}</div>
          <div class="copy">${logo}${text}</div>
        </div>`;
      })
      .join('');
    const last = pageIndex === pages - 1;
    return `<section class="sheet" style="width:${mm(preset.widthMm)};height:${mm(preset.heightMm)};break-after:${last ? 'auto' : 'page'}">${cells}</section>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: ${mm(preset.widthMm)} ${mm(preset.heightMm)}; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; font-family: Helvetica, Arial, sans-serif; }
    .sheet { position: relative; overflow: hidden; }
    .label { position: absolute; display: flex; align-items: center; gap: 1.2mm; overflow: hidden; background: #ffffff; }
    .bordered { border: 0.25mm solid #111111; }
    .qr { flex: 0 0 auto; }
    .qr svg { display: block; width: 100%; height: auto; }
    .id { margin-top: 0.3mm; text-align: center; font-size: 0.85em; letter-spacing: 0.04em; }
    .copy { min-width: 0; flex: 1; overflow: hidden; }
    .logo { display: block; max-width: 16mm; max-height: 6mm; object-fit: contain; margin-bottom: 0.4mm; }
    .name, .muted { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .name { font-weight: 700; }
    .muted { color: #3f3f46; }
  </style>
</head>
<body>${sheets}</body>
</html>`;
}
