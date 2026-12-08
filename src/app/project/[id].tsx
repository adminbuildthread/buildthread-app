import { requireOptionalNativeModule } from 'expo';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Ionicons } from '@expo/vector-icons';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { AwaabsPanel } from '@/components/awaabs-panel';
import { EvidenceStamp } from '@/components/evidence-stamp';
import { PhotoCapture } from '@/components/photo-capture';
import { StageReminderSheet } from '@/components/stage-reminder-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { commitNoteCorrection, readCaptureContext } from '@/lib/commit-evidence';
import { EMPTY_AWAABS_PROGRESS, readAwaabsCase, readAwaabsProgress, type AwaabsProgress } from '@/lib/awaabs';
import { jobTypeById, readJobType, type JobTypeId } from '@/lib/job-types';
import {
  addAnotherPrompt,
  createEvidenceId,
  evidenceObjectPaths,
  listStagePhotos,
  MAX_STAGE_PHOTOS,
  nextPhotoSequence,
  readEvidence,
  STAGE_PHOTO_LIMIT_HINT,
  type EvidenceRecord,
} from '@/lib/evidence-record';
import { cacheProjectDetail, readCachedProjectDetail } from '@/lib/local-cache';
import { prepareCapture, type PreparedCapture } from '@/lib/prepare-capture';
import {
  archiveLocation,
  completeProject,
  deleteLocationCompletely,
  reopenProject as reopenStoredProject,
  restoreLocation,
  saveLocationDetails,
} from '@/lib/project-actions';
import type { QueuedPhoto } from '@/utils/offlineQueue';
import { buildPendingCompliance, readPendingCompliance, samePendingCompliance } from '@/utils/pendingCompliance';
import { formatReminderWhen } from '@/utils/reminder-format';

type GpsPoint = {
  latitude?: number;
  longitude?: number;
};

type PhotoSlot = {
  downloadUrl: string;
  capturedAt?: string;
  serverCapturedAt?: string;
  location?: GpsPoint | null;
  note?: string;
  pending?: boolean;
  queueId?: string;
  evidenceId?: string;
  importedUnverified?: boolean;
  sha256?: string;
  operativeName?: string;
  photoIndex: number;
  driftFlag?: boolean | null;
  record?: EvidenceRecord;
};

type SelectedPhoto = {
  locationId: string;
  locationName: string;
  itemCode: string;
  product: string;
  batch: string;
  stage: SlotStage;
  photoData: PhotoSlot;
};

type SlotStage = 'before' | 'during' | 'after';

type ProjectLocation = {
  id: string;
  name: string;
  order: number;
  itemCode: string;
  product: string;
  batch: string;
  archived: boolean;
  before: PhotoSlot | null;
  during: PhotoSlot | null;
  after: PhotoSlot | null;
  shots: Record<SlotStage, PhotoSlot[]>;
};

const SLOT_STAGES: { key: SlotStage; label: string }[] = [
  { key: 'before', label: 'Before' },
  { key: 'during', label: 'During' },
  { key: 'after', label: 'After' },
];

function formatCapturedAt(value: string | undefined): string {
  if (!value) {
    return 'Time not recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function hasGps(location: PhotoSlot['location']): boolean {
  return typeof location?.latitude === 'number' && typeof location?.longitude === 'number';
}

function readText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate();
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  return undefined;
}

function sameNames(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((name, index) => name === right[index]);
}

function readStoredLocationNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function readSlot(value: unknown): PhotoSlot | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Record<string, unknown>;
  const downloadUrl = readText(record.downloadUrl);
  if (!downloadUrl) {
    return null;
  }
  const location = record.location;
  return {
    downloadUrl,
    capturedAt: readText(record.capturedAt),
    location: location && typeof location === 'object' ? (location as GpsPoint) : null,
    note: readText(record.note),
    photoIndex: 1,
  };
}

function uploadErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const message = error instanceof Error ? error.message : '';
  if (
    code.includes('unauthorized') ||
    code.includes('permission-denied') ||
    /permission denied/i.test(message) ||
    message.includes('403')
  ) {
    return 'Firebase blocked this photo. In Storage rules, allow this signed-in user to read and write files under users/{uid}.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Could not upload this photo.';
}

type ProjectMode = 'compliance' | 'quick';

type ProjectStatus = 'active' | 'completed' | 'archived';

function todayUkDate(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const year = parts.find((part) => part.type === 'year')?.value ?? '2026';
  return `${day}/${month}/${year}`;
}

async function readProjectFields(projectId: string): Promise<{
  projectMode: ProjectMode;
  status: ProjectStatus;
  endDate: string;
  jobReference: string;
  jobType: JobTypeId | null;
  jobDetails: Record<string, unknown>;
  awaabsProgress: AwaabsProgress;
}> {
  const [{ doc, getDoc }, { getDb }] = await Promise.all([
    import('@/lib/firestore'),
    import('@/lib/firebase'),
  ]);
  const data = (await getDoc(doc(getDb(), 'projects', projectId))).data();
  const status = data?.status === 'completed' ? 'completed' : data?.status === 'archived' ? 'archived' : 'active';
  const jobDetails = data?.jobDetails && typeof data.jobDetails === 'object' ? (data.jobDetails as Record<string, unknown>) : {};
  return {
    projectMode: data?.projectMode === 'quick' ? 'quick' : 'compliance',
    status,
    endDate: typeof data?.endDate === 'string' ? data.endDate : '',
    jobReference: typeof data?.jobReference === 'string' ? data.jobReference : '',
    jobType: readJobType(data?.jobType),
    jobDetails,
    awaabsProgress: readAwaabsProgress(data?.awaabsProgress),
  };
}

async function readProjectMode(projectId: string): Promise<ProjectMode> {
  return (await readProjectFields(projectId)).projectMode;
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

function filledCount(location: ProjectLocation): number {
  return [location.before, location.during, location.after].filter((slot) => slot != null).length;
}

function stageLabel(stage: SlotStage): string {
  return SLOT_STAGES.find((item) => item.key === stage)?.label ?? stage;
}

async function readPhotoGps(
  compliance: boolean,
): Promise<{ latitude: number; longitude: number; accuracy: number | null } | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    if (compliance) {
      throw new Error('Allow location access so this compliance photo can be tagged. The photo was not saved.');
    }
    return null;
  }
  const recent = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 150 });
  const position =
    recent ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => {
      if (compliance) {
        throw new Error('Could not read GPS. This photo was not saved. Wait for a location fix, then take it again.');
      }
      return null;
    }));
  if (!position) {
    return null;
  }
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy ?? null,
  };
}

function slotLocked(stage: SlotStage, location: ProjectLocation, isQuick: boolean): boolean {
  if (isQuick) {
    return false;
  }
  if (stage === 'during') {
    return location.before == null;
  }
  if (stage === 'after') {
    return location.during == null;
  }
  return false;
}

export default function ProjectDetailsScreen() {
  const theme = useTheme();
  const accent = useAccent();
  const { id: idParam, name: nameParam, locationId: locationIdParam, archived: archivedParam } = useLocalSearchParams<{
    id: string;
    name?: string;
    locationId?: string;
    archived?: string;
  }>();
  const id = firstParam(idParam);
  const name = firstParam(nameParam);
  const focusLocationId = firstParam(locationIdParam);
  const showingArchived = firstParam(archivedParam) === '1';
  const isNewProject = id === 'new';
  const title = isNewProject ? 'Start New Project' : name || 'Project';
  const scrollRef = useRef<{ scrollTo: (options: { y: number; animated?: boolean }) => void } | null>(null);
  const listOffsetRef = useRef(0);
  const pendingFocusId = useRef<string | null>(focusLocationId || null);
  const cardOffsets = useRef<Record<string, number>>({});
  const [highlightId, setHighlightId] = useState<string | null>(focusLocationId || null);
  const [latestAddedId, setLatestAddedId] = useState<string | null>(null);
  const [locations, setLocations] = useState<ProjectLocation[]>([]);
  const [locationsLoaded, setLocationsLoaded] = useState(false);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [projectMode, setProjectMode] = useState<ProjectMode | null>(null);
  const [jobType, setJobType] = useState<JobTypeId | null>(null);
  const [jobDetails, setJobDetails] = useState<Record<string, unknown>>({});
  const [awaabsProgress, setAwaabsProgress] = useState<AwaabsProgress>(EMPTY_AWAABS_PROGRESS);
  const [fieldsLoaded, setFieldsLoaded] = useState(false);
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('active');
  const [endDate, setEndDate] = useState('');
  const [jobReference, setJobReference] = useState('');
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [gapPrompt, setGapPrompt] = useState(false);
  const [gapReason, setGapReason] = useState('');
  const [stampJob, setStampJob] = useState<{
    uri: string;
    lines: string[];
    prepared: PreparedCapture;
    locationId: string;
    stage: SlotStage;
    note: string;
    itemCode: string;
    product: string;
    batch: string;
    correctionOf: string | null;
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<{ locationId: string; stage: SlotStage } | null>(null);
  const [photoHold, setPhotoHold] = useState(false);
  const [isAddingLocation, setIsAddingLocation] = useState(false);
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedPhoto[]>([]);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<SelectedPhoto | null>(null);
  const [photoExpanded, setPhotoExpanded] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [interimNote, setInterimNote] = useState('');
  const [isDictating, setIsDictating] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [stageReminders, setStageReminders] = useState<
    { locationId: string; stage: 'during' | 'after'; triggerAt: number }[]
  >([]);
  const [reminderTarget, setReminderTarget] = useState<{
    locationId: string;
    locationName: string;
    stage: 'during' | 'after';
  } | null>(null);
  const pendingSyncVersion = useRef(0);
  const dictatedBaseRef = useRef('');
  const correctionRef = useRef<string | null>(null);
  const interimNoteRef = useRef('');
  const dictationListeners = useRef<{ remove: () => void }[]>([]);
  const { height: windowHeight } = useWindowDimensions();
  const isQuick = projectMode === 'quick';

  useEffect(() => {
    if (!id || isNewProject) {
      setQueuedPhotos([]);
      return;
    }
    let unsubscribeQueue = () => {};
    let unsubscribeSync = () => {};
    let active = true;
    void import('@/utils/offlineQueue').then(({ subscribeOfflineQueue, subscribeSyncState }) => {
      if (!active) {
        return;
      }
      unsubscribeQueue = subscribeOfflineQueue((items) => {
        setQueuedPhotos(items.filter((item) => item.projectId === id));
      });
      unsubscribeSync = subscribeSyncState(setIsSyncingQueue);
    });
    return () => {
      active = false;
      unsubscribeQueue();
      unsubscribeSync();
    };
  }, [id, isNewProject]);

  useEffect(() => {
    if (!id || isNewProject) {
      setStageReminders([]);
      return;
    }
    let unsubscribe = () => {};
    let active = true;
    void import('@/utils/reminders').then(({ subscribeReminders }) => {
      if (!active) {
        return;
      }
      unsubscribe = subscribeReminders((items) => {
        const now = Date.now();
        setStageReminders(
          items
            .filter((item) => item.projectId === id && item.triggerAt > now)
            .map((item) => ({ locationId: item.locationId, stage: item.stage, triggerAt: item.triggerAt })),
        );
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, isNewProject]);

  const displayLocation = useCallback((location: ProjectLocation): ProjectLocation => {
    const shotsFor = (stage: SlotStage): PhotoSlot[] => {
      const records = evidence.filter((record) => record.locationId === location.id && record.stage === stage);
      const queued = queuedPhotos.filter(
        (item) => item.locationId === location.id && item.stage === stage && !records.some((record) => record.id === item.evidenceId),
      );
      const combined = [
        ...records.map((record) => ({
          kind: 'record' as const,
          id: record.id,
          correctionOf: record.correctionOf,
          sequence: record.sequence,
          deviceCapturedAt: record.deviceCapturedAt,
          serverCapturedAt: record.serverCapturedAt,
          record,
        })),
        ...queued.map((item) => ({
          kind: 'queued' as const,
          id: item.evidenceId,
          correctionOf: item.correctionOf,
          sequence: item.sequence ?? null,
          deviceCapturedAt: item.deviceCapturedAt,
          serverCapturedAt: null,
          queued: item,
        })),
      ];
      const listed = listStagePhotos(combined);
      if (listed.length > 0) {
        return listed.map(({ index, photo }) => {
          if (photo.kind === 'queued') {
            const pending = photo.queued;
            return {
              downloadUrl: pending.stampedUri,
              capturedAt: pending.deviceCapturedAt ?? undefined,
              location:
                pending.latitude != null && pending.longitude != null
                  ? { latitude: pending.latitude, longitude: pending.longitude }
                  : null,
              note: pending.note,
              pending: true,
              queueId: pending.id,
              evidenceId: pending.evidenceId,
              importedUnverified: pending.source === 'imported',
              sha256: pending.originalSha256,
              operativeName: pending.operativeName,
              photoIndex: index,
            };
          }
          const record = photo.record;
          return {
            downloadUrl: record.stampedUrl || record.originalUrl,
            capturedAt: record.deviceCapturedAt ?? undefined,
            serverCapturedAt: record.serverCapturedAt ?? undefined,
            location:
              record.latitude != null && record.longitude != null
                ? { latitude: record.latitude, longitude: record.longitude }
                : null,
            note: record.note,
            evidenceId: record.id,
            importedUnverified: record.importedUnverified,
            sha256: record.originalSha256,
            operativeName: record.operativeName,
            driftFlag: record.clockDriftFlag,
            photoIndex: index,
            record,
          };
        });
      }
      const legacy = location[stage];
      return legacy ? [{ ...legacy, photoIndex: 1 }] : [];
    };
    const shots = {
      before: shotsFor('before'),
      during: shotsFor('during'),
      after: shotsFor('after'),
    };
    return {
      ...location,
      shots,
      before: shots.before[0] ?? null,
      during: shots.during[0] ?? null,
      after: shots.after[0] ?? null,
    };
  }, [evidence, queuedPhotos]);

  const reservedStagePhotos = useRef<Record<string, number>>({});
  const stagePhotoCount = useCallback(
    (location: ProjectLocation, stage: SlotStage) => {
      const shown = displayLocation(location).shots[stage].length;
      const reserved = reservedStagePhotos.current[`${location.id}:${stage}`] ?? 0;
      return Math.max(shown, reserved);
    },
    [displayLocation],
  );

  useEffect(() => {
    locations.forEach((location) => {
      const shown = displayLocation(location);
      (['before', 'during', 'after'] as const).forEach((stage) => {
        const key = `${location.id}:${stage}`;
        const reserved = reservedStagePhotos.current[key];
        if (reserved != null && shown.shots[stage].length >= reserved) {
          delete reservedStagePhotos.current[key];
        }
      });
    });
  }, [displayLocation, evidence, locations, queuedPhotos]);

  useEffect(() => {
    if (!id || isNewProject) {
      setLocations([]);
      setLocationsLoaded(false);
      setLocationsError(null);
      return;
    }

    let unsubscribe = () => {};
    let active = true;
    let syncedNames: string[] | null = null;
    let syncVersion = 0;
    let syncedArchivedCount = -1;

    Promise.all([import('@/lib/firestore'), import('@/lib/firebase')])
      .then(([{ collection, doc, getDoc, onSnapshot, orderBy, query, updateDoc }, { getDb }]) => {
        if (!active) {
          return;
        }

        unsubscribe = onSnapshot(
          query(collection(getDb(), 'projects', id, 'locations'), orderBy('order', 'asc')),
          (snapshot) => {
            setLocationsError(null);
            setLocationsLoaded(true);
            const nextLocations = snapshot.docs.map((locationDoc) => {
              const data = locationDoc.data();
              return {
                id: locationDoc.id,
                name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Location',
                order: typeof data.order === 'number' ? data.order : 0,
                itemCode: typeof data.itemCode === 'string' ? data.itemCode : '',
                product: typeof data.product === 'string' ? data.product : '',
                batch: typeof data.batch === 'string' ? data.batch : '',
                archived: data.archived === true,
                before: readSlot(data.before),
                during: readSlot(data.during),
                after: readSlot(data.after),
                shots: { before: [], during: [], after: [] },
              };
            });
            setLocations(nextLocations);
            const archivedCount = nextLocations.filter((location) => location.archived).length;
            if (archivedCount !== syncedArchivedCount) {
              syncedArchivedCount = archivedCount;
              const projectRef = doc(getDb(), 'projects', id);
              void updateDoc(projectRef, { archivedLocationCount: archivedCount }).catch(() => undefined);
            }
            const names = nextLocations.map((location) => location.name);
            if (syncedNames && sameNames(syncedNames, names)) {
              return;
            }
            const version = ++syncVersion;
            void (async () => {
              try {
                const projectRef = doc(getDb(), 'projects', id);
                const stored = readStoredLocationNames((await getDoc(projectRef)).get('locationNames'));
                if (!active || version !== syncVersion) {
                  return;
                }
                if (sameNames(stored, names)) {
                  syncedNames = names;
                  return;
                }
                await updateDoc(projectRef, { locationNames: names });
                if (active && version === syncVersion) {
                  syncedNames = names;
                }
              } catch {
                // Older projects pick this up the next time their locations load.
              }
            })();
          },
          (error) => {
            void readCachedProjectDetail<{ locations?: ProjectLocation[] }>(id).then((cached) => {
              if (!active) {
                return;
              }
              if (cached?.locations?.length) {
                setLocations(cached.locations);
                setLocationsLoaded(true);
                setLocationsError(null);
                return;
              }
              setLocationsError(error.message);
            });
          },
        );
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setLocationsError(error instanceof Error ? error.message : 'Could not load locations.');
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, isNewProject]);

  useEffect(() => {
    if (!id || isNewProject) {
      setEvidence([]);
      return;
    }
    let unsubscribe = () => {};
    let active = true;
    Promise.all([import('@/lib/firestore'), import('@/lib/firebase')])
      .then(([{ collection, onSnapshot }, { getDb }]) => {
        if (!active) {
          return;
        }
        unsubscribe = onSnapshot(
          collection(getDb(), 'projects', id, 'evidence'),
          (snapshot) => {
            setEvidence(
              snapshot.docs.flatMap((item) => {
                const record = readEvidence(item.id, item.data());
                return record ? [record] : [];
              }),
            );
          },
          () => {
            void readCachedProjectDetail<{ evidence?: EvidenceRecord[] }>(id).then((cached) => {
              if (active && cached?.evidence) {
                setEvidence(cached.evidence);
              }
            });
          },
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, isNewProject]);

  useEffect(() => {
    if (!id || isNewProject || !locationsLoaded) {
      return;
    }
    if (!fieldsLoaded) {
      return;
    }
    void cacheProjectDetail(id, {
      locations,
      evidence,
      projectMode,
      projectStatus,
      endDate,
      jobReference,
      jobType,
      jobDetails,
      awaabsProgress,
    });
  }, [
    awaabsProgress,
    endDate,
    evidence,
    fieldsLoaded,
    id,
    isNewProject,
    jobDetails,
    jobReference,
    jobType,
    locations,
    locationsLoaded,
    projectMode,
    projectStatus,
  ]);

  useEffect(() => {
    if (!id || isNewProject) {
      setProjectMode(null);
      setJobType(null);
      setJobDetails({});
      setAwaabsProgress(EMPTY_AWAABS_PROGRESS);
      setFieldsLoaded(false);
      return;
    }

    let active = true;
    readProjectFields(id)
      .then((fields) => {
        if (active) {
          setProjectMode(fields.projectMode);
          setProjectStatus(fields.status);
          setEndDate(fields.endDate);
          setJobReference(fields.jobReference);
          setJobType(fields.jobType);
          setJobDetails(fields.jobDetails);
          setAwaabsProgress(fields.awaabsProgress);
          setFieldsLoaded(true);
        }
      })
      .catch(() => {
        if (!active) {
          return;
        }
        void readCachedProjectDetail<{
          projectMode?: ProjectMode;
          projectStatus?: ProjectStatus;
          endDate?: string;
          jobReference?: string;
          jobType?: unknown;
          jobDetails?: Record<string, unknown>;
          awaabsProgress?: unknown;
        }>(id).then((cached) => {
          if (!active) {
            return;
          }
          setProjectMode(cached?.projectMode === 'quick' ? 'quick' : 'compliance');
          setProjectStatus(cached?.projectStatus === 'completed' || cached?.projectStatus === 'archived' ? cached.projectStatus : 'active');
          setEndDate(cached?.endDate ?? '');
          setJobReference(cached?.jobReference ?? '');
          setJobType(readJobType(cached?.jobType));
          setJobDetails(cached?.jobDetails ?? {});
          setAwaabsProgress(readAwaabsProgress(cached?.awaabsProgress));
          setFieldsLoaded(true);
        });
      });

    return () => {
      active = false;
    };
  }, [id, isNewProject]);

  useEffect(() => {
    if (!id || isNewProject || projectMode == null || !locationsLoaded) {
      return;
    }
    const next = projectMode === 'compliance' ? buildPendingCompliance(locations.filter((location) => !location.archived).map(displayLocation)) : [];
    const version = ++pendingSyncVersion.current;
    let active = true;
    void (async () => {
      try {
        const [{ doc, getDoc, updateDoc }, { getDb }] = await Promise.all([
          import('@/lib/firestore'),
          import('@/lib/firebase'),
        ]);
        const projectRef = doc(getDb(), 'projects', id);
        const stored = readPendingCompliance((await getDoc(projectRef)).get('pendingCompliance'));
        if (!active || version !== pendingSyncVersion.current) {
          return;
        }
        if (samePendingCompliance(stored, next)) {
          return;
        }
        await updateDoc(projectRef, { pendingCompliance: next });
      } catch {
        // The next location or queue change will try again.
      }
    })();
    return () => {
      active = false;
    };
  }, [displayLocation, evidence, id, isNewProject, locations, locationsLoaded, projectMode, queuedPhotos]);

  const addLocation = async () => {
    if (!id || isNewProject || isAddingLocation) {
      return;
    }
    setIsAddingLocation(true);
    try {
      const [{ addDoc, collection, serverTimestamp }, { getDb }] = await Promise.all([
        import('@/lib/firestore'),
        import('@/lib/firebase'),
      ]);
      const nextOrder = locations.reduce((max, location) => Math.max(max, location.order), 0) + 1;
      const itemCode = `L${locations.length + 1}`;
      const created = await addDoc(collection(getDb(), 'projects', id, 'locations'), {
        name: `Location ${locations.length + 1}`,
        itemCode,
        product: '',
        batch: '',
        archived: false,
        order: nextOrder,
        createdAt: serverTimestamp(),
      });
      const { writeAudit } = await import('@/lib/audit');
      await writeAudit({
        projectId: id,
        action: 'location_added',
        summary: `Item ${itemCode} added.`,
        locationId: created.id,
      });
      pendingFocusId.current = created.id;
      setLatestAddedId(created.id);
    } catch (error) {
      Alert.alert('Could not add location', uploadErrorMessage(error));
    } finally {
      setIsAddingLocation(false);
    }
  };

  const choosePhotoSource = (locationId: string, stage: SlotStage, correctionOf: string | null = null) => {
    if (uploadingSlot || stampJob) {
      return;
    }
    const location = locations.find((item) => item.id === locationId);
    if (location?.archived || projectStatus === 'archived') {
      Alert.alert('This record is archived', 'Archived work keeps its photos and does not take new ones.');
      return;
    }
    if (!correctionOf && location && stagePhotoCount(location, stage) >= MAX_STAGE_PHOTOS) {
      Alert.alert('3 photos already', STAGE_PHOTO_LIMIT_HINT);
      return;
    }
    correctionRef.current = correctionOf;
    if (!isQuick) {
      openCamera(locationId, stage);
      return;
    }
    Alert.alert(
      'Add photo',
      'Gallery photos are marked imported, unverified. Their time and GPS come only from the file, never from the phone clock or the current position.',
      [
        { text: 'Take Photo', onPress: () => openCamera(locationId, stage) },
        { text: 'Import unverified', onPress: () => void captureSlot(locationId, stage, 'gallery') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const openCamera = (locationId: string, stage: SlotStage) => {
    if (!id || isNewProject || uploadingSlot) {
      return;
    }
    if (Platform.OS === 'web') {
      void captureSlot(locationId, stage, 'camera');
      return;
    }
    void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => undefined);
    setCameraTarget({ locationId, stage });
  };

  const captureSlot = async (locationId: string, stage: SlotStage, source: 'camera' | 'gallery') => {
    if (!id || isNewProject || uploadingSlot) {
      return;
    }

    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access needed', 'Allow camera access to capture project evidence.');
        return;
      }
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo access needed', 'Allow photo library access to add project evidence.');
        return;
      }
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, base64: true, exif: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, base64: true, exif: true });

    const asset = result.canceled ? null : result.assets[0];
    const imageBase64 = asset?.base64;
    const imageUri = asset?.uri;
    if (!imageBase64 || !imageUri) {
      return;
    }
    await beginEvidence(locationId, stage, source === 'gallery' ? 'imported' : 'camera', imageBase64, imageUri, asset?.exif);
  };

  const beginEvidence = async (
    locationId: string,
    stage: SlotStage,
    source: 'camera' | 'imported',
    imageBase64: string,
    imageUri: string,
    exif: unknown,
  ) => {
    if (!id || isNewProject || uploadingSlot) {
      return;
    }
    const slotKey = `${locationId}:${stage}`;
    setUploadingSlot(slotKey);
    setCaptureError(null);
    try {
      const mode = projectMode ?? (await readProjectMode(id));
      if (projectMode == null) {
        setProjectMode(mode);
      }
      const compliance = mode !== 'quick';
      if (compliance && source === 'imported') {
        throw new Error('Compliance jobs only accept photos taken in the camera.');
      }
      const place = locations.find((item) => item.id === locationId);
      const [gps, context] = await Promise.all([
        source === 'camera' ? readPhotoGps(compliance) : Promise.resolve(null),
        readCaptureContext(id).catch(async () => {
          const { getProjectAuth, requireUserId } = await import('@/lib/firebase-auth');
          return {
            operativeUid: requireUserId(),
            operativeName: getProjectAuth().currentUser?.email || 'Operative',
            jobReference,
          };
        }),
      ]);
      if (source === 'camera' && !gps) {
        setCaptureError('This Quick Log photo has no GPS fix.');
      }
      setJobReference(context.jobReference);
      const prepared = await prepareCapture({
        base64: imageBase64,
        source,
        exif,
        compliance,
        gps,
        jobReference: context.jobReference,
        itemCode: place?.itemCode || locationId,
        operativeName: context.operativeName,
      });
      const existingNote = place?.[stage]?.note?.trim() ?? '';
      const draftNote = selectedPhoto?.locationId === locationId && selectedPhoto.stage === stage ? noteText.trim() : '';
      setStampJob({
        uri: imageUri,
        lines: prepared.lines,
        prepared,
        locationId,
        stage,
        note: draftNote || existingNote,
        itemCode: place?.itemCode || '',
        product: place?.product || '',
        batch: place?.batch || '',
        correctionOf: correctionRef.current,
      });
    } catch (error) {
      const message = uploadErrorMessage(error);
      setPhotoHold(false);
      setCaptureError(message);
      Alert.alert('Photo not saved', message);
    } finally {
      setUploadingSlot(null);
    }
  };

  const finishStampedPhoto = async (stampedUri: string) => {
    const job = stampJob;
    if (!job || !id) {
      return;
    }
    try {
      const { enqueuePhoto, syncOfflineQueue } = await import('@/utils/offlineQueue');
      const { requireUserId } = await import('@/lib/firebase-auth');
      const userId = requireUserId();
      const evidenceId = createEvidenceId();
      const paths = evidenceObjectPaths(userId, id, job.locationId, evidenceId);
      const place = locations.find((item) => item.id === job.locationId);
      const takenBefore = place ? stagePhotoCount(place, job.stage) : 0;
      const sequence = job.correctionOf ? null : nextPhotoSequence(takenBefore);
      await enqueuePhoto({
        id: evidenceId,
        evidenceId,
        userId,
        projectId: id,
        locationId: job.locationId,
        stage: job.stage,
        originalUri: job.uri,
        stampedUri,
        originalSha256: job.prepared.originalSha256,
        originalPath: paths.originalPath,
        stampedPath: paths.stampedPath,
        deviceCapturedAt: job.prepared.deviceCapturedAt,
        latitude: job.prepared.latitude,
        longitude: job.prepared.longitude,
        accuracy: job.prepared.accuracy,
        note: job.note,
        source: job.prepared.source,
        product: job.product,
        batch: job.batch,
        itemCode: job.itemCode,
        jobReference,
        operativeUid: userId,
        operativeName: job.lines[job.lines.length - 1] || 'Operative',
        correctionOf: job.correctionOf,
        sequence,
        syncError: null,
      });
      void syncOfflineQueue({ force: true });
      const reminderStage = job.stage === 'during' || job.stage === 'after' ? job.stage : null;
      if (reminderStage) {
        void import('@/utils/reminders').then(({ cancelStageReminder }) =>
          cancelStageReminder(id, job.locationId, reminderStage),
        );
      }
      setCaptureError(null);
      if (sequence) {
        reservedStagePhotos.current[`${job.locationId}:${job.stage}`] = sequence;
      }
      const leaveStamp = (takeAnother: boolean) => {
        setStampJob(null);
        setPhotoHold(false);
        if (takeAnother) {
          openCamera(job.locationId, job.stage);
        }
      };
      const prompt = sequence ? addAnotherPrompt(sequence) : null;
      if (prompt) {
        Alert.alert(prompt, 'You can keep up to 3 photos for this stage.', [
          { text: 'Yes', onPress: () => leaveStamp(true) },
          { text: 'No', onPress: () => leaveStamp(false) },
        ]);
        return;
      }
      leaveStamp(false);
    } catch (error) {
      const message = uploadErrorMessage(error);
      setStampJob(null);
      setPhotoHold(false);
      setCaptureError(message);
      Alert.alert('Photo not saved', message);
    }
  };

  const clearDictationListeners = () => {
    dictationListeners.current.forEach((listener) => listener.remove());
    dictationListeners.current = [];
  };

  const stopDictation = async (commitInterim = true) => {
    clearDictationListeners();
    setIsDictating(false);
    const spoken = interimNoteRef.current.trim();
    interimNoteRef.current = '';
    setInterimNote('');
    if (commitInterim && spoken) {
      const next = [dictatedBaseRef.current.trim(), spoken].filter(Boolean).join(' ');
      dictatedBaseRef.current = next;
      setNoteText(next);
    }
    if (Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeechRecognition') == null) {
      return;
    }
    try {
      const { ExpoSpeechRecognitionModule } = await import('expo-speech-recognition');
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // Recognition was not running.
    }
  };

  const startDictation = async () => {
    if (isDictating) {
      await stopDictation();
      return;
    }
    if (Platform.OS !== 'web' && requireOptionalNativeModule('ExpoSpeechRecognition') == null) {
      Alert.alert(
        'Dictation is unavailable',
        'Talk to text needs an installed BuildThread build. It is not available in Expo Go.',
      );
      return;
    }
    try {
      const { ExpoSpeechRecognitionModule } = await import('expo-speech-recognition');
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Microphone access needed', 'Allow the microphone and speech recognition to dictate a note.');
        return;
      }
      dictatedBaseRef.current = noteText.trim();
      interimNoteRef.current = '';
      setInterimNote('');
      clearDictationListeners();
      dictationListeners.current = [
        ExpoSpeechRecognitionModule.addListener('start', () => setIsDictating(true)),
        ExpoSpeechRecognitionModule.addListener('end', () => setIsDictating(false)),
        ExpoSpeechRecognitionModule.addListener('result', (event) => {
          const transcript = event.results[0]?.transcript?.trim() ?? '';
          if (!transcript) {
            return;
          }
          if (event.isFinal) {
            const next = [dictatedBaseRef.current.trim(), transcript].filter(Boolean).join(' ');
            dictatedBaseRef.current = next;
            interimNoteRef.current = '';
            setInterimNote('');
            setNoteText(next);
            return;
          }
          interimNoteRef.current = transcript;
          setInterimNote(transcript);
        }),
        ExpoSpeechRecognitionModule.addListener('error', (event) => {
          setIsDictating(false);
          interimNoteRef.current = '';
          setInterimNote('');
          if (event.error === 'aborted' || event.error === 'no-speech') {
            return;
          }
          Alert.alert('Could not dictate the note', event.message || 'Try again.');
        }),
      ];
      ExpoSpeechRecognitionModule.start({
        lang: 'en-GB',
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        iosTaskHint: 'dictation',
      });
    } catch {
      clearDictationListeners();
      setIsDictating(false);
      Alert.alert(
        'Dictation is unavailable',
        'Talk to text needs an installed BuildThread build. It is not available in Expo Go.',
      );
    }
  };

  const openPhoto = (location: ProjectLocation, stage: SlotStage, index = 0) => {
    const photo = location.shots?.[stage]?.[index] ?? location[stage];
    if (!photo) {
      return;
    }
    setSelectedPhoto({
      locationId: location.id,
      locationName: location.name,
      itemCode: location.itemCode,
      product: location.product,
      batch: location.batch,
      stage,
      photoData: photo,
    });
    setNoteText(photo.note ?? '');
    dictatedBaseRef.current = photo.note ?? '';
    interimNoteRef.current = '';
    setInterimNote('');
    void stopDictation(false);
  };

  const closePhoto = () => {
    void stopDictation(false);
    setPhotoExpanded(false);
    setSelectedPhoto(null);
    setNoteText('');
  };

  const saveNote = async () => {
    if (!selectedPhoto || !id || isSavingNote) {
      return;
    }
    setIsSavingNote(true);
    try {
      await stopDictation();
      const note = dictatedBaseRef.current.trim();
      if (selectedPhoto.photoData.pending && selectedPhoto.photoData.queueId) {
        const { updateQueuedPhotoNote } = await import('@/utils/offlineQueue');
        await updateQueuedPhotoNote(selectedPhoto.photoData.queueId, note);
      } else if (selectedPhoto.photoData.record) {
        await commitNoteCorrection(selectedPhoto.photoData.record, id, note);
      } else {
        throw new Error('This older photo has no locked record yet. Add a correction photo to attach a note.');
      }
      setSelectedPhoto((current) =>
        current ? { ...current, photoData: { ...current.photoData, note: note || undefined } } : current,
      );
    } catch (error) {
      Alert.alert('Could not save note', uploadErrorMessage(error));
    } finally {
      setIsSavingNote(false);
    }
  };

  const deleteLocation = (locationId: string, locationName: string) => {
    if (!id || isNewProject) {
      return;
    }
    if (uploadingSlot?.startsWith(`${locationId}:`)) {
      Alert.alert('Photo still saving', 'Wait for the photo to finish before changing this location.');
      return;
    }
    const archived = locations.find((location) => location.id === locationId)?.archived === true;
    Alert.alert(locationName, undefined, [
      { text: 'Cancel', style: 'cancel' },
      ...(archived
        ? []
        : [
            {
              text: 'Move to archive',
              onPress: () => void confirmArchiveLocation(locationId, locationName),
            },
          ]),
      {
        text: 'Delete all location details',
        style: 'destructive',
        onPress: () => confirmDeleteLocation(locationId, locationName),
      },
    ]);
  };

  const confirmDeleteLocation = (locationId: string, locationName: string) => {
    Alert.alert(
      'Delete this location?',
      'Location details will not be recoverable.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void removeLocation(locationId, locationName),
        },
      ],
    );
  };

  const removeLocation = async (locationId: string, locationName: string) => {
    if (!id) {
      return;
    }
    try {
      await deleteLocationCompletely(id, locationId, locationName);
      if (selectedPhoto?.locationId === locationId) {
        closePhoto();
      }
    } catch (error) {
      Alert.alert('Could not delete location', uploadErrorMessage(error));
    }
  };

  const restoreArchivedLocation = async (locationId: string, locationName: string) => {
    if (!id) {
      return;
    }
    try {
      await restoreLocation(id, locationId, locationName);
    } catch (error) {
      Alert.alert('Could not restore location', uploadErrorMessage(error));
    }
  };

  const confirmArchiveLocation = async (locationId: string, locationName: string) => {
    if (!id) {
      return;
    }
    try {
      await archiveLocation(id, locationId, locationName);
      if (selectedPhoto?.locationId === locationId) {
        closePhoto();
      }
      const projectId = id;
      void import('@/utils/reminders').then(({ cancelStageReminder }) =>
        Promise.all([
          cancelStageReminder(projectId, locationId, 'during'),
          cancelStageReminder(projectId, locationId, 'after'),
        ]),
      );
    } catch (error) {
      Alert.alert('Could not archive item', uploadErrorMessage(error));
    }
  };

  const confirmComplete = async (reason: string | null) => {
    if (!id || isNewProject || isUpdatingStatus) {
      return;
    }
    setIsUpdatingStatus(true);
    try {
      const nextEndDate = endDate.trim() ? undefined : todayUkDate();
      await completeProject(id, { reason, endDate: nextEndDate });
      if (nextEndDate) {
        setEndDate(nextEndDate);
      }
      setProjectStatus('completed');
      setGapPrompt(false);
      setGapReason('');
    } catch (error) {
      Alert.alert(
        'Could not complete project',
        error instanceof Error && error.message ? error.message : 'Could not update this project.',
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const markComplete = async () => {
    if (!id || isNewProject || isUpdatingStatus || projectStatus === 'archived') {
      return;
    }
    const mode = projectMode ?? (await readProjectMode(id));
    const missingEvidence =
      mode === 'compliance' &&
      locations.some((location) => {
        if (location.archived) {
          return false;
        }
        const shown = displayLocation(location);
        return !shown.before || !shown.during || !shown.after;
      });
    if (missingEvidence) {
      setGapReason('');
      setGapPrompt(true);
      return;
    }
    Alert.alert('Mark this job as complete?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Complete', onPress: () => void confirmComplete(null) },
    ]);
  };

  const reopenProject = async () => {
    if (!id || isNewProject || isUpdatingStatus || projectStatus === 'archived') {
      return;
    }
    setIsUpdatingStatus(true);
    try {
      await reopenStoredProject(id);
      setProjectStatus('active');
    } catch (error) {
      Alert.alert(
        'Could not reopen project',
        error instanceof Error && error.message ? error.message : 'Could not update this project.',
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  useEffect(() => {
    if (!focusLocationId) {
      return;
    }
    pendingFocusId.current = focusLocationId;
    setHighlightId(focusLocationId);
    const y = cardOffsets.current[focusLocationId];
    if (typeof y === 'number') {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - Spacing.two), animated: true });
      pendingFocusId.current = null;
    }
  }, [focusLocationId, locations]);

  const visibleLocations = locations.filter((location) =>
    showingArchived ? location.archived : !location.archived || location.id === focusLocationId,
  );

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen
        options={{
          title,
          headerShadowVisible: false,
          headerRight: isNewProject
            ? undefined
            : () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Search locations"
                  hitSlop={8}
                  onPress={() => router.push({ pathname: '/search', params: { projectId: id, name: title } })}
                  style={styles.headerSearch}>
                  <Ionicons name="search" size={22} color={theme.text} />
                </Pressable>
              ),
        }}
      />
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView
          ref={(node) => {
            scrollRef.current = node;
          }}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.body}>
            <View style={styles.metaRow}>
              <ThemedText type="small" themeColor="textSecondary">
                {isNewProject ? 'New project' : isQuick ? 'Quick Log' : jobType ? jobTypeById(jobType).title : 'Compliance Job'}
              </ThemedText>
              {isNewProject ? null : (
                <View style={[styles.statusPill, projectStatus === 'active' ? styles.statusPillActive : styles.statusPillComplete]}>
                  <Text style={styles.statusPillLabel}>
                    {projectStatus === 'archived' ? 'Archived' : projectStatus === 'completed' ? 'Completed' : 'Active'}
                  </Text>
                </View>
              )}
            </View>
            <ThemedText style={styles.title}>{title}</ThemedText>
            {fieldsLoaded && jobType === 'awaabs-law' ? (
              <AwaabsPanel
                projectId={id}
                jobReference={jobReference}
                archived={projectStatus === 'archived'}
                awaabsCase={readAwaabsCase(jobDetails)}
                progress={awaabsProgress}
                evidence={evidence}
                queued={queuedPhotos}
                onProgress={setAwaabsProgress}
              />
            ) : null}
            {captureError ? <Text style={styles.errorText}>{captureError}</Text> : null}
            {queuedPhotos.some((item) => item.syncError) ? (
              <View style={styles.offlineBanner}>
                {queuedPhotos
                  .filter((item) => item.syncError)
                  .map((item) => (
                    <Text key={item.id} style={styles.offlineBannerLabel}>
                      Sync failed for {item.itemCode ? `Item ID ${item.itemCode}` : item.stage}: {item.syncError}
                    </Text>
                  ))}
              </View>
            ) : null}
            {queuedPhotos.length > 0 ? (
              <View style={styles.offlineBanner}>
                <Text style={styles.offlineBannerLabel}>
                  {queuedPhotos.length === 1 ? '1 photo waiting to sync' : `${queuedPhotos.length} photos waiting to sync`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSyncingQueue }}
                  disabled={isSyncingQueue}
                  onPress={() =>
                    void import('@/utils/offlineQueue').then(({ syncOfflineQueue }) => syncOfflineQueue({ force: true }))
                  }
                  style={styles.offlineSync}>
                  {isSyncingQueue ? <ActivityIndicator color="#B54708" /> : <Text style={styles.offlineSyncLabel}>Sync Now</Text>}
                </Pressable>
              </View>
            ) : null}
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: isNewProject }}
                disabled={isNewProject}
                onPress={() =>
                  router.push({ pathname: '/report/[projectId]', params: { projectId: id, name: title } })
                }
                style={[styles.exportButton, { borderColor: theme.backgroundSelected }, isNewProject && styles.buttonDisabled]}>
                <Text style={[styles.exportLabel, { color: theme.text }]}>Job Report</Text>
              </Pressable>
              {isNewProject || projectStatus === 'archived' ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isUpdatingStatus }}
                  disabled={isUpdatingStatus}
                  onPress={() => void (projectStatus === 'completed' ? reopenProject() : markComplete())}
                  style={[
                    styles.statusButton,
                    projectStatus === 'completed' ? styles.reopenButton : styles.completeButton,
                    isUpdatingStatus && styles.buttonDisabled,
                  ]}>
                  {isUpdatingStatus ? <ActivityIndicator color={projectStatus === 'completed' ? theme.text : '#FFFFFF'} /> : null}
                  <Text style={[styles.statusButtonLabel, projectStatus === 'completed' && { color: theme.text }]}>
                    {isUpdatingStatus ? 'Saving' : projectStatus === 'completed' ? 'Reopen Project' : 'Mark Complete'}
                  </Text>
                </Pressable>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isNewProject || locations.length === 0 }}
              disabled={isNewProject || locations.length === 0}
              onPress={() => router.push({ pathname: '/labels/[projectId]', params: { projectId: id, name: title } })}
              style={[styles.exportButton, { borderColor: theme.backgroundSelected }, (isNewProject || locations.length === 0) && styles.buttonDisabled]}>
              <Text style={[styles.exportLabel, { color: theme.text }]}>Print QR Labels</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isNewProject || isAddingLocation || projectStatus === 'archived' }}
              disabled={isNewProject || isAddingLocation || projectStatus === 'archived'}
              onPress={addLocation}
              style={[styles.addButton, { backgroundColor: accent.color }, (isNewProject || isAddingLocation) && styles.buttonDisabled]}>
              {isAddingLocation ? <ActivityIndicator color={accent.ink} /> : <Text style={[styles.addIcon, { color: accent.ink }]}>+</Text>}
              <Text style={[styles.addLabel, { color: accent.ink }]}>{isAddingLocation ? 'Adding' : 'Add Location'}</Text>
            </Pressable>
            {locationsError ? <Text style={styles.errorText}>{locationsError}</Text> : null}
            {highlightId && locationsLoaded && !locations.some((location) => location.id === highlightId) ? (
              <Text style={styles.errorText}>No location on this job matches that label. It may have been removed.</Text>
            ) : null}
            {visibleLocations.length === 0 && !locationsError ? (
              <ThemedText type="small" themeColor="textSecondary">
                {isNewProject
                  ? 'Open a saved project before adding locations.'
                  : showingArchived
                    ? 'No archived locations.'
                    : 'Add a location, then capture Before, During, and After.'}
              </ThemedText>
            ) : null}
          </View>

          <View
            style={styles.list}
            onLayout={(event) => {
              listOffsetRef.current = event.nativeEvent.layout.y;
            }}>
            {visibleLocations.map((location) => {
              const shown = displayLocation(location);
              return (
              <Fragment key={location.id}>
              <View
                onLayout={(event) => {
                  const y = listOffsetRef.current + event.nativeEvent.layout.y;
                  cardOffsets.current[location.id] = y;
                  if (pendingFocusId.current !== location.id) {
                    return;
                  }
                  pendingFocusId.current = null;
                  requestAnimationFrame(() => {
                    scrollRef.current?.scrollTo({ y: Math.max(0, y - Spacing.two), animated: true });
                  });
                }}
                style={highlightId === location.id ? styles.focusedLocation : undefined}>
              <LocationCard
                location={shown}
                isQuick={isQuick}
                uploadingStage={
                  uploadingSlot?.startsWith(`${location.id}:`)
                    ? (uploadingSlot.slice(location.id.length + 1) as SlotStage)
                    : null
                }
                onSaveDetails={(details) =>
                  void saveLocationDetails(id, location.id, details).catch((error) => {
                    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
                    const denied =
                      code.includes('permission-denied') ||
                      code.includes('unauthorized') ||
                      (error instanceof Error && /permission/i.test(error.message));
                    Alert.alert(
                      'Could not save item',
                      denied
                        ? 'This signed-in account is not allowed to update its own project items yet.'
                        : error instanceof Error && error.message
                          ? error.message
                          : 'Could not save this item.',
                    );
                  })
                }
                onDelete={() => deleteLocation(location.id, shown.name)}
                onRestore={location.archived ? () => void restoreArchivedLocation(location.id, shown.name) : undefined}
                onCapture={(stage) => choosePhotoSource(location.id, stage)}
                onOpen={(stage, index) => openPhoto(shown, stage, index)}
                onReminder={(stage) =>
                  setReminderTarget({ locationId: location.id, locationName: shown.name, stage })
                }
                reminderLabel={(stage) => {
                  const reminder = stageReminders.find(
                    (item) => item.locationId === location.id && item.stage === stage,
                  );
                  return reminder ? formatReminderWhen(reminder.triggerAt) : null;
                }}
              />
              </View>
              {location.id === latestAddedId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add another location"
                  accessibilityState={{ disabled: isAddingLocation }}
                  disabled={isAddingLocation}
                  onPress={addLocation}
                  style={[styles.addAnother, { backgroundColor: accent.color }]}>
                  {isAddingLocation ? <ActivityIndicator color={accent.ink} /> : <Text style={[styles.addAnotherIcon, { color: accent.ink }]}>+</Text>}
                </Pressable>
              ) : null}
              </Fragment>
              );
            })}
          </View>
        </ScrollView>
        {cameraTarget ? (
          <PhotoCapture
            visible
            onClose={() => setCameraTarget(null)}
            onKeep={(shot) => {
              const target = cameraTarget;
              setPhotoHold(true);
              setCameraTarget(null);
              void beginEvidence(target.locationId, target.stage, 'camera', shot.base64, shot.uri, null);
            }}
          />
        ) : null}
        {photoHold && !stampJob && !cameraTarget ? (
          <View style={styles.photoHold}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.photoHoldLabel}>Saving photo</Text>
          </View>
        ) : null}
        {stampJob ? (
          <Modal animationType="none" visible onRequestClose={() => {
            setStampJob(null);
            setPhotoHold(false);
          }}>
            <EvidenceStamp
              uri={stampJob.uri}
              lines={stampJob.lines}
              onStamped={(stampedUri) => void finishStampedPhoto(stampedUri)}
              onError={(message) => {
                setStampJob(null);
                setCaptureError(message);
                Alert.alert('Photo not saved', message);
              }}
            />
          </Modal>
        ) : null}
        <Modal animationType="fade" transparent visible={gapPrompt} onRequestClose={() => setGapPrompt(false)}>
          <View style={styles.gapBackdrop}>
            <View style={styles.gapCard}>
              <Text style={styles.gapTitle}>A stage is still missing</Text>
              <Text style={styles.gapCopy}>
                Completing this job with a missing Before, During, or After photo is written to the audit log. Add the reason.
              </Text>
              <TextInput
                value={gapReason}
                onChangeText={setGapReason}
                placeholder="Why is a photo missing?"
                multiline
                style={styles.gapInput}
              />
              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingStatus || gapReason.trim().length < 3}
                onPress={() => void confirmComplete(gapReason.trim())}
                style={[styles.gapSubmit, (isUpdatingStatus || gapReason.trim().length < 3) && styles.buttonDisabled]}>
                <Text style={styles.viewerButtonLabel}>{isUpdatingStatus ? 'Saving' : 'Complete and log the reason'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setGapPrompt(false)} style={styles.gapCancel}>
                <Text style={styles.viewerSecondaryLabel}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
        <StageReminderSheet
          visible={reminderTarget != null}
          stageLabel={reminderTarget ? stageLabel(reminderTarget.stage) : ''}
          locationName={reminderTarget?.locationName ?? ''}
          scheduledLabel={
            reminderTarget
              ? (() => {
                  const reminder = stageReminders.find(
                    (item) => item.locationId === reminderTarget.locationId && item.stage === reminderTarget.stage,
                  );
                  return reminder ? formatReminderWhen(reminder.triggerAt) : null;
                })()
              : null
          }
          onClose={() => setReminderTarget(null)}
          onPick={(date) => {
            if (!reminderTarget || !id) {
              return;
            }
            const target = reminderTarget;
            void import('@/utils/reminders')
              .then(({ scheduleStageReminder }) =>
                scheduleStageReminder({
                  projectId: id,
                  projectName: name || 'Project',
                  locationId: target.locationId,
                  locationName: target.locationName,
                  stage: target.stage,
                  triggerDate: date,
                }),
              )
              .then(() => setReminderTarget(null))
              .catch((error: unknown) => {
                Alert.alert(
                  'Could not set reminder',
                  error instanceof Error && error.message ? error.message : 'Try again.',
                );
              });
          }}
          onCancelReminder={() => {
            if (!reminderTarget || !id) {
              return;
            }
            const target = reminderTarget;
            void import('@/utils/reminders')
              .then(({ cancelStageReminder }) => cancelStageReminder(id, target.locationId, target.stage))
              .then(() => setReminderTarget(null))
              .catch((error: unknown) => {
                Alert.alert(
                  'Could not cancel reminder',
                  error instanceof Error && error.message ? error.message : 'Try again.',
                );
              });
          }}
        />
        <Modal animationType="slide" visible={!!selectedPhoto} onRequestClose={closePhoto}>
          <KeyboardAvoidingView
            style={styles.viewer}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <SafeAreaView style={styles.viewerSafe} edges={['top', 'bottom']}>
              {selectedPhoto ? (
                <>
                  <View style={styles.viewerHeader}>
                    <Text style={styles.viewerHeading}>
                      {selectedPhoto.locationName} • {stageLabel(selectedPhoto.stage)} • {selectedPhoto.photoData.photoIndex}/3
                    </Text>
                    <Pressable accessibilityRole="button" onPress={closePhoto} style={styles.viewerClose}>
                      <Text style={styles.viewerCloseLabel}>Close</Text>
                    </Pressable>
                  </View>
                  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.viewerContent}>
                    <TouchableOpacity
                      accessibilityRole="imagebutton"
                      accessibilityLabel={`Enlarge ${stageLabel(selectedPhoto.stage)} photo`}
                      activeOpacity={0.9}
                      onPress={() => setPhotoExpanded(true)}>
                      <Image
                        source={{ uri: selectedPhoto.photoData.downloadUrl }}
                        style={[styles.viewerImage, { height: Math.max(windowHeight * 0.42, 240) }]}
                        contentFit="contain"
                        accessibilityLabel={`${stageLabel(selectedPhoto.stage)} photo`}
                      />
                    </TouchableOpacity>
                    <Modal
                      animationType="fade"
                      transparent
                      visible={photoExpanded}
                      onRequestClose={() => setPhotoExpanded(false)}>
                      <View style={styles.zoomBackdrop}>
                        <Pressable
                          accessibilityRole="imagebutton"
                          accessibilityLabel="Close full screen photo"
                          onPress={() => setPhotoExpanded(false)}
                          style={styles.zoomImagePress}>
                          <Image
                            source={{ uri: selectedPhoto.photoData.downloadUrl }}
                            style={styles.zoomImage}
                            contentFit="contain"
                            accessibilityLabel={`${stageLabel(selectedPhoto.stage)} photo full screen`}
                          />
                        </Pressable>
                        <SafeAreaView style={styles.zoomCloseBar} edges={['top']} pointerEvents="box-none">
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setPhotoExpanded(false)}
                            style={styles.viewerClose}>
                            <Text style={styles.viewerCloseLabel}>Close</Text>
                          </Pressable>
                        </SafeAreaView>
                      </View>
                    </Modal>
                    <View style={styles.viewerFacts}>
                      <ViewerFact label="Item ID" value={selectedPhoto.itemCode} />
                      <ViewerFact label="Product" value={selectedPhoto.product} />
                      <ViewerFact label="Batch" value={selectedPhoto.batch} />
                    </View>
                    <View style={styles.viewerMeta}>
                      {selectedPhoto.photoData.importedUnverified ? (
                        <Text style={styles.viewerMetaText}>Imported, unverified</Text>
                      ) : null}
                      <Text style={styles.viewerMetaText}>
                        Device {formatCapturedAt(selectedPhoto.photoData.capturedAt)}
                      </Text>
                      <Text style={styles.viewerMetaText}>
                        Server {formatCapturedAt(selectedPhoto.photoData.serverCapturedAt)}
                      </Text>
                      {selectedPhoto.photoData.driftFlag ? (
                        <Text style={styles.viewerMetaText}>Device clock differs from the server by more than 5 minutes.</Text>
                      ) : null}
                      {hasGps(selectedPhoto.photoData.location) ? (
                        <Text style={styles.viewerMetaText}>
                          GPS {selectedPhoto.photoData.location?.latitude?.toFixed(5)},{' '}
                          {selectedPhoto.photoData.location?.longitude?.toFixed(5)}
                        </Text>
                      ) : (
                        <Text style={styles.viewerMetaText}>GPS missing</Text>
                      )}
                      {selectedPhoto.photoData.operativeName ? (
                        <Text style={styles.viewerMetaText}>{selectedPhoto.photoData.operativeName}</Text>
                      ) : null}
                      {selectedPhoto.photoData.sha256 ? (
                        <Text style={styles.viewerMetaText}>SHA-256 {selectedPhoto.photoData.sha256}</Text>
                      ) : null}
                    </View>
                    <View style={styles.noteField}>
                      <TextInput
                        value={interimNote ? `${noteText}${noteText ? ' ' : ''}${interimNote}` : noteText}
                        onChangeText={(value) => {
                          if (isDictating) {
                            void stopDictation(false);
                          }
                          dictatedBaseRef.current = value;
                          interimNoteRef.current = '';
                          setInterimNote('');
                          setNoteText(value);
                        }}
                        placeholder="Add a note for the report..."
                        placeholderTextColor="#A1A1AA"
                        multiline
                        style={styles.noteInput}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={isDictating ? 'Stop dictating' : 'Dictate note'}
                        onPress={() => void startDictation()}
                        style={[styles.noteMic, { backgroundColor: accent.color }, isDictating && styles.noteMicListening]}>
                        <Ionicons name={isDictating ? 'stop' : 'mic-outline'} size={18} color="#FFFFFF" />
                      </Pressable>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: isSavingNote }}
                      disabled={isSavingNote}
                      onPress={saveNote}
                      style={[styles.viewerButton, { backgroundColor: accent.color }, isSavingNote && styles.buttonDisabled]}>
                      {isSavingNote ? <ActivityIndicator color="#FFFFFF" /> : null}
                      <Text style={[styles.viewerButtonLabel, { color: accent.ink }]}>{isSavingNote ? 'Saving' : 'Save Note'}</Text>
                    </Pressable>
                    {(() => {
                      const openLocation = locations.find((item) => item.id === selectedPhoto.locationId);
                      const stageCount = openLocation ? stagePhotoCount(openLocation, selectedPhoto.stage) : selectedPhoto.photoData.photoIndex;
                      const full = stageCount >= MAX_STAGE_PHOTOS;
                      return (
                        <>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: full }}
                            disabled={full}
                            onPress={() => {
                              const target = selectedPhoto;
                              closePhoto();
                              choosePhotoSource(target.locationId, target.stage);
                            }}
                            style={[styles.viewerSecondary, full && styles.buttonDisabled]}>
                            <Text style={styles.viewerSecondaryLabel}>Add another photo</Text>
                          </Pressable>
                          {full ? <Text style={styles.viewerHint}>{STAGE_PHOTO_LIMIT_HINT}</Text> : null}
                        </>
                      );
                    })()}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        choosePhotoSource(
                          selectedPhoto.locationId,
                          selectedPhoto.stage,
                          selectedPhoto.photoData.evidenceId ?? null,
                        )
                      }
                      style={styles.viewerSecondary}>
                      <Text style={styles.viewerSecondaryLabel}>Add correction photo</Text>
                    </Pressable>
                  </ScrollView>
                </>
              ) : null}
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    </ThemedView>
  );
}

function LocationCard({
  location,
  isQuick,
  uploadingStage,
  onSaveDetails,
  onDelete,
  onRestore,
  onCapture,
  onOpen,
  onReminder,
  reminderLabel,
}: {
  location: ProjectLocation;
  isQuick: boolean;
  uploadingStage: SlotStage | null;
  onSaveDetails: (details: { name: string; itemCode: string; product: string; batch: string }) => void;
  onDelete: () => void;
  onRestore?: () => void;
  onCapture: (stage: SlotStage) => void;
  onOpen: (stage: SlotStage, index: number) => void;
  onReminder: (stage: 'during' | 'after') => void;
  reminderLabel: (stage: 'during' | 'after') => string | null;
}) {
  const theme = useTheme();
  const accent = useAccent();
  const { width, fontScale } = useWindowDimensions();
  const stackDetails = width < 390 || fontScale >= 1.25;
  const [name, setName] = useState(location.name);
  const [itemCode, setItemCode] = useState(location.itemCode);
  const [product, setProduct] = useState(location.product);
  const [batch, setBatch] = useState(location.batch);
  const [isFocused, setIsFocused] = useState(false);
  const progress = filledCount(location);
  const saveDetails = (next?: { name?: string; itemCode?: string; product?: string; batch?: string }) => {
    const details = {
      name: (next?.name ?? name).trim() || location.name,
      itemCode: (next?.itemCode ?? itemCode).trim(),
      product: (next?.product ?? product).trim(),
      batch: (next?.batch ?? batch).trim(),
    };
    if (
      details.name === location.name &&
      details.itemCode === location.itemCode &&
      details.product === location.product &&
      details.batch === location.batch
    ) {
      return;
    }
    onSaveDetails(details);
  };

  useEffect(() => {
    if (!isFocused) {
      setName(location.name);
    }
  }, [isFocused, location.name]);

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.cardHeader}>
        <TextInput
          value={name}
          onChangeText={setName}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            saveDetails({ name });
          }}
          onSubmitEditing={() => saveDetails({ name })}
          returnKeyType="done"
          blurOnSubmit
          style={[styles.cardTitle, { color: theme.text, borderColor: theme.backgroundSelected }]}
        />
        {location.archived ? (
          <View style={styles.progressBadge}>
            <Text style={styles.progressLabel}>Archived</Text>
          </View>
        ) : isQuick ? (
          progress > 0 ? (
            <View style={[styles.progressBadge, styles.progressComplete]}>
              <Text style={[styles.progressLabel, styles.progressCompleteLabel]}>Complete</Text>
            </View>
          ) : null
        ) : progress === 3 ? (
          <View style={[styles.progressBadge, styles.progressComplete]}>
            <Text style={[styles.progressLabel, styles.progressCompleteLabel]}>Complete</Text>
          </View>
        ) : (
          <View style={styles.progressBadge}>
            <Text style={styles.progressLabel}>{progress}/3</Text>
          </View>
        )}
        {onRestore ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Restore ${location.name}`} hitSlop={8} onPress={onRestore}>
            <Text style={[styles.restoreLabel, { color: accent.color }]}>Restore</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Location options for ${location.name}`}
          hitSlop={8}
          onPress={onDelete}
          style={styles.deleteLocation}>
          <Ionicons name="trash-outline" size={18} color="#B42318" />
        </Pressable>
      </View>
      <View style={[styles.detailRow, stackDetails && styles.detailRowStacked]}>
        <DetailField
          label="Item ID"
          value={itemCode}
          onChangeText={setItemCode}
          onEndEditing={() => saveDetails()}
          placeholder="e.g. FS-001"
          stacked={stackDetails}
        />
        <DetailField
          label="Product"
          value={product}
          onChangeText={setProduct}
          onEndEditing={() => saveDetails()}
          placeholder="e.g. Hilti CFS-S"
          stacked={stackDetails}
        />
        <DetailField
          label="Batch"
          value={batch}
          onChangeText={setBatch}
          onEndEditing={() => saveDetails()}
          placeholder="e.g. B2041"
          stacked={stackDetails}
        />
      </View>
      <View style={styles.slots}>
        {SLOT_STAGES.map((stage) => {
          const photos = location.shots?.[stage.key] ?? [];
          const locked = location.archived || slotLocked(stage.key, location, isQuick);
          const isUploading = uploadingStage === stage.key;
          if (photos.length === 0) {
            return (
              <PhotoSlotView
                key={stage.key}
                label={stage.label}
                photo={null}
                locked={locked}
                isUploading={isUploading}
                showGps={!isQuick}
                onPress={() => onCapture(stage.key)}
                onOpen={() => onOpen(stage.key, 0)}
              />
            );
          }
          return (
            <View key={stage.key} style={styles.slot}>
              <Text style={[styles.slotLabel, { color: theme.textSecondary }]}>{stage.label}</Text>
              {photos.map((photo, index) => (
                <TouchableOpacity
                  key={photo.evidenceId ?? photo.queueId ?? `${stage.key}-${index}`}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={`${stage.label} photo ${photo.photoIndex} of 3`}
                  onPress={() => onOpen(stage.key, index)}
                  style={styles.shot}>
                  <Image source={{ uri: photo.downloadUrl }} style={styles.shotImage} contentFit="cover" />
                  <Text style={styles.shotIndex}>{photo.photoIndex}/3</Text>
                </TouchableOpacity>
              ))}
            </View>
          );
        })}
      </View>
      {isQuick
        ? null
        : (['during', 'after'] as const).map((stage) => {
            if (location.archived || location[stage] || slotLocked(stage, location, false) || uploadingStage === stage) {
              return null;
            }
            const scheduled = reminderLabel(stage);
            return (
              <Pressable
                key={stage}
                accessibilityRole="button"
                accessibilityLabel={scheduled ? `Reminder ${scheduled}` : `Set Reminder for next photo, ${stageLabel(stage)}`}
                onPress={() => onReminder(stage)}
                style={styles.reminderButton}>
                {scheduled ? null : <Ionicons name="alarm-outline" size={16} color="#B54708" />}
                <Text style={styles.reminderLabel}>{scheduled ? `⏰ ${scheduled}` : 'Set Reminder for next photo'}</Text>
              </Pressable>
            );
          })}
    </View>
  );
}

function DetailField({
  label,
  value,
  onChangeText,
  onEndEditing,
  placeholder,
  stacked,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  onEndEditing: () => void;
  placeholder: string;
  stacked: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.detailField, stacked && styles.detailFieldStacked]}>
      <Text style={[styles.detailLabel, { color: theme.textSecondary }]} maxFontSizeMultiplier={2}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onEndEditing={onEndEditing}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        maxFontSizeMultiplier={2}
        style={[styles.detailInput, { color: theme.text, borderColor: theme.backgroundSelected }]}
      />
    </View>
  );
}

function ViewerFact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.viewerFact}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.viewerFactValue}>{value.trim() || '—'}</Text>
    </View>
  );
}

function PhotoSlotView({
  label,
  photo,
  locked,
  isUploading,
  showGps,
  onPress,
  onOpen,
}: {
  label: string;
  photo: PhotoSlot | null;
  locked: boolean;
  isUploading: boolean;
  showGps: boolean;
  onPress: () => void;
  onOpen: () => void;
}) {
  const theme = useTheme();

  if (photo && !isUploading) {
    return (
      <TouchableOpacity
        accessibilityRole="imagebutton"
        accessibilityLabel={`View larger ${label} photo`}
        activeOpacity={0.85}
        onPress={onOpen}
        style={styles.slot}>
        <Image
          source={{ uri: photo.downloadUrl }}
          style={styles.thumbnail}
          contentFit="cover"
          accessibilityLabel={`${label} photo`}
        />
        <Text style={[styles.timestamp, { color: theme.text }]} numberOfLines={2}>
          {formatCapturedAt(photo.capturedAt)}
        </Text>
        {photo.note ? (
          <View style={styles.noteRow}>
            <SymbolView
              name={{ ios: 'note.text', android: 'sticky_note_2', web: 'sticky_note_2' }}
              size={12}
              tintColor={theme.textSecondary}
            />
            <Text style={[styles.notePreview, { color: theme.textSecondary }]} numberOfLines={1}>
              {photo.note}
            </Text>
          </View>
        ) : null}
        {photo.pending ? (
          <View style={styles.pendingBadge}>
            <Text style={styles.pendingBadgeLabel}>Pending Sync</Text>
          </View>
        ) : null}
        {photo.importedUnverified ? (
          <View style={styles.importedBadge}>
            <Text style={styles.pendingBadgeLabel}>Imported</Text>
          </View>
        ) : null}
        {showGps && hasGps(photo.location) ? (
          <View style={styles.gpsBadge}>
            <Text style={styles.gpsBadgeLabel}>GPS</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: locked || isUploading }}
      disabled={locked || isUploading}
      onPress={onPress}
      style={[
        styles.slot,
        styles.emptySlot,
        { borderColor: theme.textSecondary },
        locked && styles.slotLocked,
      ]}>
      {isUploading ? (
        <ActivityIndicator color="#208AEF" />
      ) : locked ? (
        <SymbolView name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }} size={18} tintColor={theme.textSecondary} />
      ) : (
        <View style={styles.emptyIcons}>
          <Text style={styles.plus}>+</Text>
          <SymbolView
            name={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }}
            size={16}
            tintColor={theme.textSecondary}
          />
        </View>
      )}
      <Text style={[styles.slotLabel, { color: theme.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  photoHold: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  photoHoldLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  safeArea: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.five,
  },
  body: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    gap: Spacing.three,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  statusPillActive: {
    backgroundColor: '#208AEF',
  },
  statusPillComplete: {
    backgroundColor: '#067647',
  },
  statusPillLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  title: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  exportButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  statusButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  completeButton: {
    backgroundColor: '#067647',
  },
  reopenButton: {
    borderWidth: 1,
    borderColor: '#D0D5DD',
  },
  statusButtonLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  exportLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  addButton: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  addIcon: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '500',
  },
  addLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  addAnother: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addAnotherIcon: {
    color: '#FFFFFF',
    fontSize: 32,
    lineHeight: 34,
    fontWeight: '500',
    textAlign: 'center',
    includeFontPadding: false,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  gapBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  gapCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  gapTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
  },
  gapCopy: {
    color: '#475467',
    fontSize: 14,
    lineHeight: 20,
  },
  gapInput: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  gapSubmit: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#067647',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gapCancel: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    color: '#B42318',
    fontSize: 14,
    lineHeight: 20,
  },
  focusedLocation: {
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#208AEF',
  },
  list: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  card: {
    borderRadius: 22,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  detailRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  detailRowStacked: {
    flexDirection: 'column',
  },
  detailField: {
    flexGrow: 1,
    flexBasis: '28%',
    minWidth: 96,
    gap: 4,
  },
  detailFieldStacked: {
    flexBasis: '100%',
    width: '100%',
  },
  detailLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  detailInput: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    fontSize: 16,
  },
  shot: {
    gap: 4,
  },
  shotImage: {
    width: '100%',
    height: 72,
    borderRadius: 12,
  },
  shotIndex: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: '#208AEF',
  },
  importedBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: '#7A2E0E',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  deleteLocation: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  headerSearch: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    flex: 1,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    borderBottomWidth: 1,
    paddingBottom: 4,
    paddingHorizontal: 0,
  },
  progressBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'rgba(32, 138, 239, 0.16)',
  },
  progressComplete: {
    backgroundColor: 'rgba(18, 183, 106, 0.16)',
  },
  progressLabel: {
    color: '#208AEF',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  progressCompleteLabel: {
    color: '#067647',
  },
  slots: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  reminderButton: {
    minHeight: 36,
    borderRadius: 12,
    backgroundColor: '#FFFAEB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: Spacing.two,
  },
  reminderLabel: {
    color: '#B54708',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  slot: {
    flex: 1,
    minHeight: 132,
    gap: 6,
  },
  emptySlot: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.two,
  },
  slotLocked: {
    opacity: 0.45,
  },
  emptyIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  plus: {
    color: '#60646C',
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '600',
  },
  slotLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  thumbnail: {
    width: '100%',
    height: 96,
    borderRadius: 14,
  },
  timestamp: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  pendingBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#FEF0C7',
  },
  pendingBadgeLabel: {
    color: '#B54708',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFAEB',
  },
  offlineBannerLabel: {
    flex: 1,
    color: '#B54708',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  offlineSync: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  offlineSyncLabel: {
    color: '#B54708',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  gpsBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: 'rgba(32, 138, 239, 0.16)',
  },
  gpsBadgeLabel: {
    color: '#208AEF',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  notePreview: {
    flex: 1,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  viewer: {
    flex: 1,
    backgroundColor: '#111111',
  },
  viewerSafe: {
    flex: 1,
  },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  viewerHeading: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  viewerClose: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  viewerCloseLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  viewerContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  viewerImage: {
    width: '100%',
    borderRadius: 18,
    backgroundColor: '#000000',
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: '#000000',
  },
  zoomImagePress: {
    flex: 1,
  },
  zoomImage: {
    width: '100%',
    height: '100%',
  },
  zoomCloseBar: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  viewerFacts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  viewerFact: {
    minWidth: 96,
    flexGrow: 1,
    gap: 2,
  },
  viewerFactValue: {
    color: '#11181C',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  viewerHint: {
    color: '#667085',
    fontSize: 13,
    lineHeight: 18,
  },
  viewerMeta: {
    gap: Spacing.one,
  },
  viewerMetaText: {
    color: '#E4E4E7',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
  noteField: {
    position: 'relative',
  },
  noteInput: {
    minHeight: 96,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#3F3F46',
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingRight: 52,
    paddingBottom: Spacing.three,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  noteMic: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteMicListening: {
    backgroundColor: '#B42318',
  },
  viewerButton: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  viewerButtonLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  viewerSecondary: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerSecondaryLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  viewerDanger: {
    minHeight: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerDangerLabel: {
    color: '#F97066',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
});
