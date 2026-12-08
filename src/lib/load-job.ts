import { buildAwaabsReport, isAwaabsEvidenceLocation, type AwaabsReport } from '@/lib/awaabs';
import { listStagePhotos, readEvidence } from '@/lib/evidence-record';
import type { ProjectRecord } from '@/lib/firebase-config';
import { resolveJobType, type JobTypeId } from '@/lib/job-types';
import {
  cacheCompanyProfile,
  cacheJobBundle,
  readCachedCompanyProfile,
  readCachedJobBundle,
  readCachedProjectDetail,
  readCachedProjectList,
} from '@/lib/local-cache';
import { parseLocationLink } from '@/lib/location-links';
import type { ReportAuditRecord, ReportLocationRecord, ReportPhotoRecord } from '@/lib/report-document';
import type { ReportStage } from '@/lib/report-settings';

export type LoadedJob = {
  offline: boolean;
  projectId: string;
  projectName: string;
  clientName: string;
  siteName: string;
  siteAddress: string;
  jobReference: string;
  startDate: string;
  endDate: string;
  notes: string;
  projectMode: 'compliance' | 'quick';
  jobType: JobTypeId;
  status: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  registrationNumber: string;
  logoUrl: string;
  coverPhotoUrl: string;
  locations: ReportLocationRecord[];
  photos: ReportPhotoRecord[];
  audit: ReportAuditRecord[];
  awaabs: AwaabsReport<ReportPhotoRecord> | null;
};

export class JobAccessError extends Error {
  constructor(readonly reason: 'denied' | 'missing' | 'offline') {
    super(reason);
    this.name = 'JobAccessError';
  }
}

type CompanyCache = {
  companyName?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  registrationNumber?: string;
  logoUrl?: string;
};

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readLoggedTime(value: unknown): string {
  if (!value || typeof value !== 'object') {
    return '';
  }
  return readText((value as { loggedTime?: unknown }).loggedTime);
}

function withLoggedTime(date: string, details: unknown): string {
  const time = readLoggedTime(details);
  return [date, time].filter(Boolean).join(' ');
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

function isDenied(error: unknown): boolean {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : '';
  return code.includes('permission-denied') || code.includes('unauthorized') || /permission/i.test(message);
}

function isOffline(error: unknown): boolean {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : '';
  return code.includes('unavailable') || code.includes('network') || /network|offline|internet|failed to fetch/i.test(message);
}

function companyFrom(data: Record<string, unknown> | undefined): CompanyCache {
  return {
    companyName: readText(data?.companyName),
    address: readText(data?.address),
    phone: readText(data?.phone),
    email: readText(data?.email),
    website: readText(data?.website),
    registrationNumber: readText(data?.registrationNumber),
    logoUrl: readText(data?.logoUrl),
  };
}

function applyCompany(job: LoadedJob, company: CompanyCache): LoadedJob {
  return {
    ...job,
    companyName: company.companyName ?? '',
    companyAddress: company.address ?? '',
    companyPhone: company.phone ?? '',
    companyEmail: company.email ?? '',
    companyWebsite: company.website ?? '',
    registrationNumber: company.registrationNumber ?? '',
    logoUrl: company.logoUrl ?? '',
  };
}

type Slot = {
  downloadUrl?: string;
  capturedAt?: string;
  location?: { latitude?: number; longitude?: number } | null;
  note?: string;
};

function photoFromEvidence(record: ReturnType<typeof readEvidence>): ReportPhotoRecord | null {
  if (!record) {
    return null;
  }
  const uri = record.stampedUrl || record.originalUrl;
  if (!uri) {
    return null;
  }
  return {
    id: record.id,
    locationId: record.locationId,
    stage: record.stage,
    uri,
    deviceCapturedAt: record.deviceCapturedAt ?? undefined,
    serverCapturedAt: record.serverCapturedAt ?? undefined,
    latitude: record.latitude ?? undefined,
    longitude: record.longitude ?? undefined,
    note: record.note,
    operativeName: record.operativeName,
    importedUnverified: record.importedUnverified,
    correctionOf: record.correctionOf,
    sequence: record.sequence,
    photoIndex: record.sequence ?? 1,
  };
}

function photoFromSlot(locationId: string, stage: ReportStage, slot: Slot | null | undefined): ReportPhotoRecord | null {
  if (!slot?.downloadUrl) {
    return null;
  }
  return {
    id: `legacy-${locationId}-${stage}`,
    locationId,
    stage,
    uri: slot.downloadUrl,
    deviceCapturedAt: slot.capturedAt,
    latitude: typeof slot.location?.latitude === 'number' ? slot.location.latitude : undefined,
    longitude: typeof slot.location?.longitude === 'number' ? slot.location.longitude : undefined,
    note: slot.note,
    correctionOf: null,
    sequence: 1,
    photoIndex: 1,
  };
}

function stagePhotos(evidencePhotos: ReportPhotoRecord[], legacyPhotos: ReportPhotoRecord[]): ReportPhotoRecord[] {
  const grouped = new Map<string, ReportPhotoRecord[]>();
  evidencePhotos.forEach((photo) => {
    const key = `${photo.locationId}:${photo.stage}`;
    grouped.set(key, [...(grouped.get(key) ?? []), photo]);
  });
  const photos: ReportPhotoRecord[] = [];
  grouped.forEach((group) => {
    listStagePhotos(group).forEach(({ index, photo }) => {
      photos.push({ ...photo, photoIndex: index });
    });
  });
  legacyPhotos.forEach((photo) => {
    const key = `${photo.locationId}:${photo.stage}`;
    if (!grouped.has(key)) {
      photos.push(photo);
    }
  });
  return photos;
}

async function loadCachedJob(projectId: string, fallbackName: string | undefined): Promise<LoadedJob | null> {
  const bundled = await readCachedJobBundle<LoadedJob>(projectId);
  if (bundled?.projectId === projectId && Array.isArray(bundled.locations)) {
    const company = (await readCachedCompanyProfile<CompanyCache>()) ?? {};
    return {
      ...applyCompany(bundled, company),
      offline: true,
      projectName: bundled.projectName || fallbackName || 'Project',
      siteName: bundled.siteName ?? '',
      jobType: resolveJobType(bundled.jobType, bundled.projectMode),
      awaabs: bundled.awaabs ?? null,
    };
  }

  const [detail, projects, company] = await Promise.all([
    readCachedProjectDetail<{
      locations?: (ReportLocationRecord & { before?: Slot | null; during?: Slot | null; after?: Slot | null })[];
      evidence?: unknown[];
      projectMode?: string;
      projectStatus?: string;
      endDate?: string;
      jobReference?: string;
    }>(projectId),
    readCachedProjectList<ProjectRecord[]>(),
    readCachedCompanyProfile<CompanyCache>(),
  ]);
  const project = projects?.find((item) => item.id === projectId);
  const locations = (detail?.locations ?? []).map((location, index) => ({
    id: location.id,
    name: location.name || 'Location',
    order: typeof location.order === 'number' ? location.order : index,
    itemCode: location.itemCode || '',
    product: location.product || '',
    batch: location.batch || '',
    archived: location.archived === true,
  }));
  if (!project && locations.length === 0) {
    return null;
  }
  const evidencePhotos = (detail?.evidence ?? []).flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const record = item as { id?: string };
    const photo = photoFromEvidence(readEvidence(record.id ?? '', item));
    return photo ? [photo] : [];
  });
  const slotPhotos = (detail?.locations ?? []).flatMap((location) =>
    (['before', 'during', 'after'] as const).flatMap((stage) => {
      const photo = photoFromSlot(location.id, stage, location[stage]);
      return photo ? [photo] : [];
    }),
  );
  return applyCompany(
    {
      offline: true,
      projectId,
      projectName: project?.name || fallbackName || 'Project',
      clientName: project?.clientName || '',
      siteName: project?.siteName || '',
      siteAddress: project?.address || '',
      jobReference: project?.jobReference || detail?.jobReference || '',
      startDate: '',
      endDate: project?.endDate || detail?.endDate || '',
      notes: '',
      projectMode: detail?.projectMode === 'quick' || project?.projectMode === 'quick' ? 'quick' : 'compliance',
      jobType: resolveJobType(project?.jobType, detail?.projectMode === 'quick' || project?.projectMode === 'quick' ? 'quick' : project?.projectMode),
      status: detail?.projectStatus || project?.status || 'active',
      companyName: '',
      companyAddress: '',
      companyPhone: '',
      companyEmail: '',
      companyWebsite: '',
      registrationNumber: '',
      logoUrl: '',
      coverPhotoUrl: project?.coverPhotoUrl || '',
      locations,
      photos: stagePhotos(evidencePhotos, slotPhotos).filter((photo) => !isAwaabsEvidenceLocation(photo.locationId)),
      audit: [],
      awaabs: null,
    },
    company ?? {},
  );
}

export async function loadJob(projectId: string, fallbackName?: string): Promise<LoadedJob> {
  try {
    const [{ collection, doc, getDoc, getDocs, orderBy, query }, { getDb }, { requireUserId }] = await Promise.all([
      import('@/lib/firestore'),
      import('@/lib/firebase'),
      import('@/lib/firebase-auth'),
    ]);
    const database = getDb();
    const userId = requireUserId();
    const [projectSnapshot, profileSnapshot, locationsSnapshot, evidenceSnapshot, auditSnapshot] = await Promise.all([
      getDoc(doc(database, 'projects', projectId)),
      getDoc(doc(database, 'settings', userId)),
      getDocs(query(collection(database, 'projects', projectId, 'locations'), orderBy('order', 'asc'))),
      getDocs(collection(database, 'projects', projectId, 'evidence')),
      getDocs(collection(database, 'projects', projectId, 'audit')),
    ]);
    if (!projectSnapshot.exists()) {
      throw new JobAccessError('missing');
    }
    const projectData = projectSnapshot.data() ?? {};
    const company = companyFrom(profileSnapshot.data());
    await cacheCompanyProfile(company);
    const locations: ReportLocationRecord[] = locationsSnapshot.docs.map((locationDoc, index) => {
      const data = locationDoc.data();
      return {
        id: locationDoc.id,
        name: readText(data.name) || 'Location',
        order: typeof data.order === 'number' ? data.order : index,
        itemCode: readText(data.itemCode),
        product: readText(data.product),
        batch: readText(data.batch),
        archived: data.archived === true,
      };
    });
    const evidencePhotos = evidenceSnapshot.docs.flatMap((item) => {
      const photo = photoFromEvidence(readEvidence(item.id, item.data()));
      return photo ? [photo] : [];
    });
    const legacyPhotos = locationsSnapshot.docs.flatMap((locationDoc) => {
      const data = locationDoc.data();
      return (['before', 'during', 'after'] as const).flatMap((stage) => {
        const slot = data[stage];
        const photo =
          slot && typeof slot === 'object'
            ? photoFromSlot(locationDoc.id, stage, slot as Slot)
            : null;
        return photo ? [photo] : [];
      });
    });
    const allPhotos = stagePhotos(evidencePhotos, legacyPhotos);
    const audit: ReportAuditRecord[] = auditSnapshot.docs
      .map((item) => {
        const data = item.data();
        const at = data.at;
        let when = '';
        if (typeof at === 'string') {
          when = at;
        } else if (at && typeof at === 'object' && 'toDate' in at && typeof at.toDate === 'function') {
          const date = at.toDate();
          if (date instanceof Date && !Number.isNaN(date.getTime())) {
            when = date.toISOString();
          }
        }
        return {
          summary: readText(data.summary),
          at: when || undefined,
          reason: readText(data.reason) || undefined,
        };
      })
      .sort((left, right) => (Date.parse(right.at ?? '') || 0) - (Date.parse(left.at ?? '') || 0))
      .slice(0, 40);
    const job: LoadedJob = {
      offline: false,
      projectId,
      projectName: readText(projectData.name) || fallbackName || 'Project',
      clientName: readText(projectData.clientName),
      siteName: readText(projectData.siteName),
      siteAddress: readText(projectData.siteAddress),
      jobReference: readText(projectData.jobReference),
      startDate: withLoggedTime(readText(projectData.startDate), projectData.jobDetails),
      endDate: readText(projectData.endDate),
      notes: readText(projectData.notes),
      projectMode: projectData.projectMode === 'quick' ? 'quick' : 'compliance',
      jobType: resolveJobType(projectData.jobType, projectData.projectMode),
      status: readText(projectData.status) || 'active',
      companyName: company.companyName ?? '',
      companyAddress: company.address ?? '',
      companyPhone: company.phone ?? '',
      companyEmail: company.email ?? '',
      companyWebsite: company.website ?? '',
      registrationNumber: company.registrationNumber ?? '',
      logoUrl: company.logoUrl ?? '',
      coverPhotoUrl: readText(projectData.coverPhotoUrl),
      locations,
      photos: allPhotos.filter((photo) => !isAwaabsEvidenceLocation(photo.locationId)),
      audit,
      awaabs:
        resolveJobType(projectData.jobType, projectData.projectMode) === 'awaabs-law'
          ? buildAwaabsReport({
              details: projectData.jobDetails,
              progress: projectData.awaabsProgress,
              photos: allPhotos.filter((photo) => isAwaabsEvidenceLocation(photo.locationId)),
            })
          : null,
    };
    await cacheJobBundle(projectId, job);
    return job;
  } catch (error) {
    if (error instanceof JobAccessError) {
      throw error;
    }
    if (isDenied(error)) {
      throw new JobAccessError('denied');
    }
    const cached = await loadCachedJob(projectId, fallbackName);
    if (cached) {
      return cached;
    }
    throw new JobAccessError(isOffline(error) ? 'offline' : 'offline');
  }
}

export async function resolveLocationLinkTarget(
  projectId: string,
  locationId: string,
): Promise<{ status: 'ready'; projectName: string } | { status: 'denied' | 'missing' | 'offline' | 'invalid' }> {
  if (!parseLocationLink(`https://buildthread.uk/l/${encodeURIComponent(projectId)}/${encodeURIComponent(locationId)}`)) {
    return { status: 'invalid' };
  }
  try {
    const job = await loadJob(projectId);
    if (!job.locations.some((location) => location.id === locationId)) {
      return { status: 'missing' };
    }
    return { status: 'ready', projectName: job.projectName };
  } catch (error) {
    if (error instanceof JobAccessError) {
      return { status: error.reason };
    }
    return { status: 'offline' };
  }
}
