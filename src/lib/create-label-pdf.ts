import { embedImage } from '@/lib/embed-image';
import { buildLabelHtml, type LabelRecord } from '@/lib/label-document';
import type { LabelPreset } from '@/lib/label-layout';
import type { LabelSettings } from '@/lib/label-settings';
import { printHtmlDocument, shareHtmlDocument } from '@/lib/print-document';

export async function createLabelPdf(input: {
  preset: LabelPreset;
  settings: LabelSettings;
  labels: LabelRecord[];
  jobName: string;
  companyName: string;
  printedOn: string;
  logoUrl?: string;
  mode: 'print' | 'share';
}): Promise<void> {
  let logoDataUri = '';
  if (input.settings.showLogo && input.logoUrl) {
    logoDataUri = (await embedImage(input.logoUrl, { maxEdge: 480, compress: 0.85, format: 'png' })) ?? '';
  }
  const html = buildLabelHtml({
    preset: input.preset,
    settings: input.settings,
    labels: input.labels,
    jobName: input.jobName,
    companyName: input.companyName,
    printedOn: input.printedOn,
    logoDataUri,
  });
  const page = { widthMm: input.preset.widthMm, heightMm: input.preset.heightMm };
  if (input.mode === 'print') {
    await printHtmlDocument(html, page);
    return;
  }
  await shareHtmlDocument(html, page, 'buildthread-labels.pdf');
}
