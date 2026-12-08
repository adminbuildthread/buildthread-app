import type { AwaabsReport } from '@/lib/awaabs';
import { escapeHtml, safeAccentColor } from '@/lib/html';
import { locationRecordUrl, shortLocationId } from '@/lib/location-links';
import type { MillimetreSize } from '@/lib/page-size';
import { qrSvg } from '@/lib/qr-svg';
import {
  isIsoDate,
  orientedPage,
  type ReportSettings,
  type ReportStage,
} from '@/lib/report-settings';

export type ReportLocationRecord = {
  id: string;
  name: string;
  order: number;
  itemCode: string;
  product: string;
  batch: string;
  archived: boolean;
};

export type ReportPhotoRecord = {
  id: string;
  locationId: string;
  stage: ReportStage;
  uri: string;
  dataUri?: string;
  deviceCapturedAt?: string;
  serverCapturedAt?: string;
  latitude?: number;
  longitude?: number;
  note?: string;
  operativeName?: string;
  importedUnverified?: boolean;
  correctionOf: string | null;
  sequence: number | null;
  photoIndex: number;
};

export type ReportAuditRecord = {
  summary: string;
  at?: string;
  reason?: string;
};

export type ReportJob = {
  projectId: string;
  projectName: string;
  clientName: string;
  siteAddress: string;
  jobReference: string;
  startDate: string;
  endDate: string;
  notes: string;
  projectMode: 'compliance' | 'quick';
  status: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  registrationNumber: string;
  logoDataUri: string;
  coverPhotoDataUri?: string;
  locations: ReportLocationRecord[];
  photos: ReportPhotoRecord[];
  audit: ReportAuditRecord[];
  generatedOn: string;
  /** Present on Awaab's Law jobs. Older report callers can omit it. */
  awaabs?: AwaabsReport<ReportPhotoRecord> | null;
};

const STAGE_LABEL: Record<ReportStage, string> = {
  before: 'Before',
  during: 'During',
  after: 'After',
};

const STAGE_ORDER: Record<ReportStage, number> = {
  before: 0,
  during: 1,
  after: 2,
};

const PAGE_CHROME_MM = 42;
const SUMMARY_BLOCK_MM = 74;

export function ukCalendarDate(iso: string | undefined): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

export function photoMatchesRange(photo: Pick<ReportPhotoRecord, 'deviceCapturedAt' | 'serverCapturedAt'>, from: string, to: string): boolean {
  const start = isIsoDate(from) ? from : '';
  const end = isIsoDate(to) ? to : '';
  if (!start && !end) {
    return true;
  }
  const key = ukCalendarDate(photo.deviceCapturedAt || photo.serverCapturedAt);
  if (!key) {
    return false;
  }
  if (start && key < start) {
    return false;
  }
  if (end && key > end) {
    return false;
  }
  return true;
}

export function resolveSelectedLocations(locations: ReportLocationRecord[], locationIds: string[] | 'all'): ReportLocationRecord[] {
  const ordered = [...locations]
    .filter((location) => !location.archived)
    .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name));
  if (locationIds === 'all') {
    return ordered;
  }
  const wanted = new Set(locationIds);
  const matched = ordered.filter((location) => wanted.has(location.id));
  if (locationIds.length > 0 && matched.length === 0) {
    return ordered;
  }
  return matched;
}

export function selectReportPhotos(
  photos: ReportPhotoRecord[],
  locations: ReportLocationRecord[],
  settings: ReportSettings,
): ReportPhotoRecord[] {
  const order = new Map(locations.map((location, index) => [location.id, index]));
  return photos
    .filter((photo) => order.has(photo.locationId))
    .filter((photo) => settings.stages[photo.stage])
    .filter((photo) => photoMatchesRange(photo, settings.dateFrom, settings.dateTo))
    .sort((left, right) => {
      const locationDelta = (order.get(left.locationId) ?? 0) - (order.get(right.locationId) ?? 0);
      if (locationDelta !== 0) {
        return locationDelta;
      }
      const stageDelta = STAGE_ORDER[left.stage] - STAGE_ORDER[right.stage];
      if (stageDelta !== 0) {
        return stageDelta;
      }
      return (left.photoIndex || 1) - (right.photoIndex || 1);
    });
}

type OverviewPage = { kind: 'overview'; showSummary: boolean; locations: ReportLocationRecord[] };
type PhotoPage = { kind: 'photos'; location: ReportLocationRecord | null; photos: ReportPhotoRecord[]; showQr: boolean };
type QrPage = { kind: 'qr-index'; locations: ReportLocationRecord[] };
type SimplePage = { kind: 'cover' | 'signoff' };
type AwaabsPage = { kind: 'awaabs' };
type AwaabsPhotoPage = { kind: 'awaabs-photos'; title: string; photos: ReportPhotoRecord[] };
export type ReportPagePlan = SimplePage | OverviewPage | PhotoPage | QrPage | AwaabsPage | AwaabsPhotoPage;

function bodyMm(page: MillimetreSize): number {
  return Math.max(40, page.heightMm - PAGE_CHROME_MM);
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  const step = Math.max(1, size);
  for (let index = 0; index < items.length; index += step) {
    groups.push(items.slice(index, index + step));
  }
  return groups;
}

function paginateRows<T>(items: T[], page: MillimetreSize, withSummary: boolean, withQr: boolean): T[][] {
  if (items.length === 0) {
    return withSummary ? [[]] : [];
  }
  const rowMm = withQr ? 20 : 10;
  const first = Math.max(1, Math.floor((bodyMm(page) - (withSummary ? SUMMARY_BLOCK_MM : 0)) / rowMm));
  const next = Math.max(1, Math.floor(bodyMm(page) / rowMm));
  const pages = [items.slice(0, first)];
  for (let index = first; index < items.length; index += next) {
    pages.push(items.slice(index, index + next));
  }
  return pages;
}

export function planReportPages(job: ReportJob, settings: ReportSettings): ReportPagePlan[] {
  const page = orientedPage(settings);
  const locations = resolveSelectedLocations(job.locations, settings.locationIds);
  const photos = selectReportPhotos(job.photos, locations, settings);
  const pages: ReportPagePlan[] = [];
  if (settings.coverPage) {
    pages.push({ kind: 'cover' });
  }
  const showOverview = settings.showSummary || settings.showProjectDetails || settings.showLocationList;
  if (showOverview) {
    const rows = settings.showLocationList ? locations : [];
    paginateRows(rows, page, settings.showSummary || settings.showProjectDetails, settings.showLocationQr && settings.showLocationList).forEach(
      (slice, index) => {
        pages.push({
          kind: 'overview',
          showSummary: index === 0 && (settings.showSummary || settings.showProjectDetails),
          locations: slice,
        });
      },
    );
  }
  if (settings.showLocationQr && !settings.showLocationList) {
    paginateRows(locations, page, false, true).forEach((slice) => {
      pages.push({ kind: 'qr-index', locations: slice });
    });
  }
  if (job.awaabs) {
    pages.push({ kind: 'awaabs' });
    const perPage = Math.max(1, settings.photosPerPage);
    chunk(job.awaabs.investigationPhotos, perPage).forEach((group) => {
      pages.push({ kind: 'awaabs-photos', title: 'Investigation', photos: group });
    });
    chunk(job.awaabs.makeSafePhotos, perPage).forEach((group) => {
      pages.push({ kind: 'awaabs-photos', title: 'Make safe', photos: group });
    });
  }
  if (settings.showPhotos) {
    if (settings.showLocationQr) {
      locations.forEach((location) => {
        const mine = photos.filter((photo) => photo.locationId === location.id);
        chunk(mine, settings.photosPerPage).forEach((group) => {
          pages.push({ kind: 'photos', location, photos: group, showQr: true });
        });
      });
    } else {
      chunk(photos, settings.photosPerPage).forEach((group) => {
        pages.push({ kind: 'photos', location: null, photos: group, showQr: false });
      });
    }
  }
  if (settings.showSignOff) {
    pages.push({ kind: 'signoff' });
  }
  if (pages.length === 0) {
    pages.push({ kind: 'overview', showSummary: true, locations: [] });
  }
  return pages;
}

function mm(value: number): string {
  return `${Math.round(value * 100) / 100}mm`;
}

function text(value: string | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? escapeHtml(trimmed) : '';
}

function formatWhen(value: string | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return escapeHtml(value);
  }
  return escapeHtml(
    date.toLocaleString('en-GB', {
      timeZone: 'Europe/London',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );
}

function fact(label: string, value: string | undefined): string {
  return `<div class="fact"><div class="fact-label">${escapeHtml(label)}</div><div>${text(value) || '—'}</div></div>`;
}

function identityLine(location: ReportLocationRecord): string {
  return [fact('Item ID', location.itemCode), fact('Product', location.product), fact('Batch', location.batch)].join('');
}

function qrBlock(projectId: string, locationId: string, sizeMm: number): string {
  return `<div class="qr" style="width:${mm(sizeMm)};height:${mm(sizeMm)}">${qrSvg(locationRecordUrl(projectId, locationId))}</div>`;
}

function toneClass(tone: string): string {
  if (tone === 'met') {
    return 'met';
  }
  if (tone === 'missed' || tone === 'overdue') {
    return 'missed';
  }
  if (tone === 'due-soon' || tone === 'due-today') {
    return 'due';
  }
  return '';
}

function awaabsPhotoCell(photo: ReportPhotoRecord, settings: ReportSettings, title: string): string {
  const src = photo.dataUri || '';
  const image = src
    ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(title)} photo" />`
    : `<div class="missing">Photo unavailable</div>`;
  const when = photo.deviceCapturedAt || photo.serverCapturedAt;
  const gps =
    typeof photo.latitude === 'number' && typeof photo.longitude === 'number'
      ? `GPS ${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`
      : 'GPS missing';
  const meta = [
    `<div class="stage">${escapeHtml(title)} ${photo.photoIndex || 1}/3</div>`,
    settings.showGpsTimestamps ? `<div>${formatWhen(when) || 'Time not recorded'}</div><div>${escapeHtml(gps)}</div>` : '',
    settings.showNotes && photo.note?.trim() ? `<div class="note">Note ${text(photo.note)}</div>` : '',
    photo.operativeName ? `<div>${text(photo.operativeName)}</div>` : '',
  ]
    .filter(Boolean)
    .join('');
  return `<article class="cell">${image}<div class="caption">${meta}</div></article>`;
}

function photoCell(job: ReportJob, photo: ReportPhotoRecord, settings: ReportSettings, compact: boolean): string {
  const location = job.locations.find((item) => item.id === photo.locationId);
  const src = photo.dataUri || '';
  const image = src
    ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(STAGE_LABEL[photo.stage])} photo" />`
    : `<div class="missing">Photo unavailable</div>`;
  const when = photo.deviceCapturedAt || photo.serverCapturedAt;
  const gps =
    typeof photo.latitude === 'number' && typeof photo.longitude === 'number'
      ? `GPS ${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`
      : 'GPS missing';
  const meta = [
    `<div class="stage">${escapeHtml(STAGE_LABEL[photo.stage])} ${photo.photoIndex || 1}/3${photo.importedUnverified ? ' · Imported, unverified' : ''}</div>`,
    location ? `<div class="loc">${escapeHtml(location.name)}</div>` : '',
    compact
      ? ''
      : `<div class="facts">${identityLine(location ?? { id: '', name: '', order: 0, itemCode: '', product: '', batch: '', archived: false })}</div>`,
    settings.showGpsTimestamps ? `<div>${formatWhen(when) || 'Time not recorded'}</div><div>${escapeHtml(gps)}</div>` : '',
    settings.showNotes && photo.note?.trim() ? `<div class="note">Note ${text(photo.note)}</div>` : '',
    photo.operativeName ? `<div>${text(photo.operativeName)}</div>` : '',
  ]
    .filter(Boolean)
    .join('');
  return `<article class="cell">${image}<div class="caption">${meta}</div></article>`;
}

function shell(index: number, total: number, job: ReportJob, settings: ReportSettings, body: string): string {
  const size = orientedPage(settings);
  const accent = safeAccentColor(settings.accentColor);
  const company = settings.showCompanyName && job.companyName.trim() ? job.companyName.trim() : 'BuildThread';
  const last = index === total - 1;
  return `<section class="page" style="width:${mm(size.widthMm)};height:${mm(size.heightMm)};break-after:${last ? 'auto' : 'page'}">
    <div class="accent" style="background:${accent}"></div>
    <header class="run"><span>${escapeHtml(company)}</span><span>${text(job.projectName) || 'Project'}</span><span>${index + 1} / ${total}</span></header>
    <div class="body">${body}</div>
    <footer>${text(settings.footerText) || 'BuildThread'}</footer>
  </section>`;
}

export function buildReportHtml(job: ReportJob, settings: ReportSettings): string {
  const pages = planReportPages(job, settings);
  const size = orientedPage(settings);
  const accent = safeAccentColor(settings.accentColor);
  const locationById = new Map(job.locations.filter((location) => !location.archived).map((location) => [location.id, location]));

  function stagesOnRecord(photos: ReportPhotoRecord[]): string[] {
  const present = new Set(photos.map((photo) => photo.stage));
  return (['before', 'during', 'after'] as ReportStage[]).filter((stage) => present.has(stage)).map((stage) => STAGE_LABEL[stage]);
}

function summaryCopy(current: ReportJob, currentSettings: ReportSettings): string {
    const chosen = resolveSelectedLocations(current.locations, currentSettings.locationIds);
    const chosenPhotos = selectReportPhotos(current.photos, chosen, currentSettings);
    const stages =
      current.projectMode === 'quick'
        ? stagesOnRecord(chosenPhotos)
        : (['before', 'during', 'after'] as ReportStage[])
            .filter((stage) => currentSettings.stages[stage])
            .map((stage) => STAGE_LABEL[stage]);
    const range =
      currentSettings.dateFrom || currentSettings.dateTo
        ? ` Dates ${currentSettings.dateFrom || '…'} to ${currentSettings.dateTo || '…'}.`
        : '';
    return `${chosen.length} location${chosen.length === 1 ? '' : 's'}, ${chosenPhotos.length} photo${chosenPhotos.length === 1 ? '' : 's'}. Stages: ${stages.join(', ') || 'none'}.${range} ${locationById.size} location${locationById.size === 1 ? '' : 's'} on the job.`;
  }

  function auditBlock(audit: ReportAuditRecord[]): string {
    const lines = audit.slice(0, 8);
    if (lines.length === 0) {
      return '';
    }
    return `<h2>Recent audit</h2><ul>${lines
      .map((entry) => {
        const when = entry.at ? formatWhen(entry.at) : '';
        const reason = text(entry.reason);
        return `<li>${when ? `${when} — ` : ''}${text(entry.summary) || 'Recorded'}${reason ? ` (${reason})` : ''}</li>`;
      })
      .join('')}</ul>`;
  }

  const htmlPages = pages.map((page, index) => {
    if (page.kind === 'cover') {
      const logo = settings.showLogo && job.logoDataUri ? `<img class="cover-logo" src="${escapeHtml(job.logoDataUri)}" alt="" />` : '';
      const company = settings.showCompanyName ? text(job.companyName) : '';
      return shell(
        index,
        pages.length,
        job,
        settings,
        `<div class="cover">
          ${job.coverPhotoDataUri ? `<img class="cover-photo" src="${escapeHtml(job.coverPhotoDataUri)}" alt="" />` : ''}
          ${logo}
          ${company ? `<div class="company">${company}</div>` : ''}
          <div class="kicker" style="color:${accent}">${job.projectMode === 'quick' ? 'Job photo log' : 'Compliance evidence report'}</div>
          <h1>${text(job.projectName) || 'Project'}</h1>
          <div class="facts wide">${[
            fact('Client', job.clientName),
            fact('Site', job.siteAddress),
            fact('Job reference', job.jobReference),
            fact('Status', job.status),
            fact('Start', job.startDate),
            fact('End', job.endDate),
          ].join('')}</div>
          <div class="generated">Generated ${escapeHtml(job.generatedOn)}</div>
        </div>`,
      );
    }
    if (page.kind === 'overview') {
      const summary = page.showSummary
        ? `<section class="summary">
            ${settings.showSummary ? `<h2>Summary</h2><p>${escapeHtml(summaryCopy(job, settings))}</p>` : ''}
            ${settings.showProjectDetails ? `<div class="facts">${[
              fact('Client', job.clientName),
              fact('Site', job.siteAddress),
              fact('Job reference', job.jobReference),
              fact('Start', job.startDate),
              fact('End', job.endDate),
              fact('Scope', job.notes),
            ].join('')}</div>` : ''}
            ${settings.showSummary ? auditBlock(job.audit) : ''}
          </section>`
        : '';
      const rows = page.locations
        .map((location) => {
          const qr = settings.showLocationQr ? qrBlock(job.projectId, location.id, 16) : '';
          return `<div class="loc-row">${qr}<div><strong>${escapeHtml(location.name)}</strong>${location.archived ? ' · Archived' : ''}<div class="facts">${identityLine(location)}</div><div class="muted">${escapeHtml(shortLocationId(location.id))}</div></div></div>`;
        })
        .join('');
      const list = settings.showLocationList ? `<h2>Locations</h2>${rows || '<p>No locations in this report.</p>'}` : '';
      return shell(index, pages.length, job, settings, `${summary}${list}`);
    }
    if (page.kind === 'qr-index') {
      const rows = page.locations
        .map(
          (location) =>
            `<div class="loc-row">${qrBlock(job.projectId, location.id, 22)}<div><strong>${escapeHtml(location.name)}</strong><div class="facts">${identityLine(location)}</div></div></div>`,
        )
        .join('');
      return shell(index, pages.length, job, settings, `<h2>Location codes</h2>${rows}`);
    }
    if (page.kind === 'signoff') {
      return shell(
        index,
        pages.length,
        job,
        settings,
        `<h2>Sign-off</h2>
        <p>I confirm that the photographs and details in this report are the records held for this job.</p>
        <div class="sign-line">Signature</div>
        <div class="facts">${fact('Name', settings.signatoryName)}${fact('Date', '')}</div>`,
      );
    }
    if (page.kind === 'awaabs' && job.awaabs) {
      const pack = job.awaabs;
      const deadline = (label: string, when: string, status: string, tone: string, detail: string, note: string) =>
        `<div class="deadline"><div class="fact-label">${escapeHtml(label)}</div><div>${text(when) || '—'}</div><div class="${toneClass(tone)}">${escapeHtml(status)}</div><div>${text(detail)}</div>${
          note.trim() ? `<div class="note">Note ${text(note)}</div>` : ''
        }</div>`;
      return shell(
        index,
        pages.length,
        job,
        settings,
        `<h2>Awaab's Law evidence pack</h2>
        <div class="facts">${[
          fact('Hazards', pack.hazards),
          fact('Urgency', pack.severityLabel),
          fact('Landlord', pack.landlord),
          fact('Property reference', pack.propertyReference),
          fact('Vulnerable occupants', pack.vulnerable),
          fact('Landlord became aware', pack.aware),
        ].join('')}</div>
        <div class="deadlines">${deadline('Investigate by', pack.investigateBy, pack.investigateStatus, pack.investigateTone, pack.investigateDetail, pack.investigationNote)}${deadline('Make safe by', pack.makeSafeBy, pack.makeSafeStatus, pack.makeSafeTone, pack.makeSafeDetail, pack.makeSafeNote)}</div>
        <p class="rule">${text(pack.ruleNote)}</p>
        ${pack.legacyHazards ? '<p>Hazard categories were not stored on this job. It is treated as damp and mould.</p>' : ''}
        ${pack.investigationPhotos.length === 0 ? '<p>No investigation photos filed.</p>' : ''}
        ${pack.makeSafePhotos.length === 0 ? '<p>No make-safe photos filed.</p>' : ''}`,
      );
    }
    if (page.kind === 'awaabs-photos') {
      const cells = page.photos.map((photo) => awaabsPhotoCell(photo, settings, page.title)).join('');
      return shell(
        index,
        pages.length,
        job,
        settings,
        `<h2>${escapeHtml(page.title)}</h2><div class="grid grid-${settings.photosPerPage}${size.widthMm > size.heightMm ? ' land' : ''}">${cells}</div>`,
      );
    }
    if (page.kind === 'photos') {
      const header = page.location
        ? `<div class="photo-head">${page.showQr ? qrBlock(job.projectId, page.location.id, 18) : ''}<div><h2>${escapeHtml(page.location.name)}</h2><div class="facts">${identityLine(page.location)}</div></div></div>`
        : '';
      const compact = settings.photosPerPage >= 4;
      const cells = page.photos
        .map((photo) => photoCell(job, photo, settings, compact || Boolean(page.location)))
        .join('');
      return shell(
        index,
        pages.length,
        job,
        settings,
        `${header}<div class="grid grid-${settings.photosPerPage}${size.widthMm > size.heightMm ? ' land' : ''}">${cells}</div>`,
      );
    }
    return shell(index, pages.length, job, settings, '');
  });

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: ${mm(size.widthMm)} ${mm(size.heightMm)}; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #18181b; font-family: Helvetica, Arial, sans-serif; }
    .page { position: relative; display: flex; flex-direction: column; overflow: hidden; padding: 8mm 10mm 8mm; }
    .accent { position: absolute; left: 0; right: 0; top: 0; height: 3mm; }
    .run, footer { display: flex; justify-content: space-between; gap: 4mm; color: #52525b; font-size: 9px; }
    .run { margin-top: 2mm; }
    .run span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .run span:nth-child(2) { flex: 1; text-align: center; }
    footer { margin-top: auto; padding-top: 2mm; }
    .body { flex: 1; min-height: 0; overflow: hidden; padding-top: 3mm; }
    h1 { margin: 0 0 4mm; font-size: 28px; line-height: 1.15; }
    h2 { margin: 0 0 2mm; font-size: 14px; }
    .cover { height: 100%; display: flex; flex-direction: column; justify-content: center; }
    .cover-photo { width: 100%; height: 70mm; object-fit: cover; border-radius: 2mm; margin-bottom: 6mm; }
    .cover-logo { max-width: 48mm; max-height: 18mm; object-fit: contain; margin-bottom: 4mm; }
    .company { font-size: 14px; font-weight: 700; margin-bottom: 2mm; }
    .kicker { font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 2mm; }
    .facts { display: flex; flex-wrap: wrap; gap: 2mm 4mm; }
    .fact { min-width: 28mm; max-width: 100%; }
    .fact-label { color: #71717a; font-size: 8px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
    .wide .fact { min-width: 40mm; }
    .generated { margin-top: 6mm; color: #52525b; }
    .summary { margin-bottom: 4mm; }
    .loc-row, .photo-head { display: flex; gap: 3mm; align-items: center; margin-bottom: 2mm; }
    .qr svg { width: 100%; height: auto; display: block; }
    .muted, .note { color: #3f3f46; }
    .note { white-space: pre-wrap; }
    .grid { display: grid; gap: 3mm; height: 100%; min-height: 0; }
    .grid-1 { grid-template-columns: 1fr; grid-template-rows: 1fr; }
    .grid-2 { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
    .grid-2.land { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }
    .grid-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
    .grid-6 { grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 1fr 1fr; }
    .cell { min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
    .cell img, .missing { width: 100%; flex: 1; min-height: 0; object-fit: contain; background: #f4f4f5; }
    .missing { display: flex; align-items: center; justify-content: center; color: #71717a; border: 1px dashed #d4d4d8; }
    .caption { font-size: 9px; line-height: 1.3; max-height: 22mm; overflow: hidden; }
    .stage, .loc { font-weight: 700; }
    .deadlines { display: flex; flex-direction: column; gap: 3mm; margin: 3mm 0; }
    .deadline { border-left: 0.8mm solid #208AEF; padding-left: 3mm; }
    .met { color: #067647; font-weight: 700; }
    .missed { color: #B42318; font-weight: 700; }
    .due { color: #B54708; font-weight: 700; }
    .rule { color: #3f3f46; font-size: 10px; }
    .sign-line { margin: 16mm 0 8mm; border-bottom: 0.3mm solid #18181b; width: 70mm; padding-top: 8mm; }
    ul { margin: 0; padding-left: 4mm; }
  </style>
</head>
<body>
${htmlPages.join('\n')}
</body>
</html>`;
}
