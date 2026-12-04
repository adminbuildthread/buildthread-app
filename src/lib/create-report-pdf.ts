import { embedImage } from '@/lib/embed-image';
import type { LoadedJob } from '@/lib/load-job';
import { printHtmlDocument, shareHtmlDocument } from '@/lib/print-document';
import { buildReportHtml, selectReportPhotos, resolveSelectedLocations, type ReportJob } from '@/lib/report-document';
import { IMAGE_QUALITY, orientedPage, type ReportSettings } from '@/lib/report-settings';

export async function createReportPdf(input: {
  job: LoadedJob;
  settings: ReportSettings;
  mode: 'print' | 'share';
  onProgress?: (message: string) => void;
  isCancelled?: () => boolean;
}): Promise<void> {
  const locations = resolveSelectedLocations(input.job.locations, input.settings.locationIds);
  const photos = selectReportPhotos(input.job.photos, locations, input.settings);
  const quality = IMAGE_QUALITY[input.settings.imageQuality];
  const prepared = [];
  for (let index = 0; index < photos.length; index += 1) {
    if (input.isCancelled?.()) {
      return;
    }
    input.onProgress?.(photos.length === 0 ? 'Preparing the report' : `Preparing photo ${index + 1} of ${photos.length}`);
    const photo = photos[index];
    const dataUri = photo.uri
      ? await embedImage(photo.uri, { maxEdge: quality.maxEdge, compress: quality.compress })
      : null;
    prepared.push({ ...photo, dataUri: dataUri ?? '' });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (input.isCancelled?.()) {
    return;
  }
  input.onProgress?.('Creating the PDF');
  let logoDataUri = '';
  if (input.settings.showLogo && input.job.logoUrl) {
    logoDataUri = (await embedImage(input.job.logoUrl, { maxEdge: 640, compress: 0.85, format: 'png' })) ?? '';
  }
  const report: ReportJob = {
    ...input.job,
    logoDataUri,
    photos: prepared,
    generatedOn: new Date().toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
  const html = buildReportHtml(report, input.settings);
  const page = orientedPage(input.settings);
  if (input.mode === 'print') {
    await printHtmlDocument(html, page);
    return;
  }
  const safeName = input.job.projectName.replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'job';
  await shareHtmlDocument(html, page, `buildthread-${safeName}.pdf`);
}
