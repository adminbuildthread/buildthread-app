import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { EvidenceStamp } from '@/components/evidence-stamp';
import { PhotoCapture } from '@/components/photo-capture';
import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  AWAABS_INVESTIGATION_LOCATION,
  AWAABS_MAKE_SAFE_LOCATION,
  awaabsClocks,
  readAwaabsProgress,
  type AwaabsCase,
  type AwaabsProgress,
  type StageClock,
} from '@/lib/awaabs';
import { commitEvidence, readCaptureContext } from '@/lib/commit-evidence';
import {
  createEvidenceId,
  evidenceObjectPaths,
  listStagePhotos,
  MAX_STAGE_PHOTOS,
  nextPhotoSequence,
  STAGE_PHOTO_LIMIT_HINT,
  type EvidenceRecord,
} from '@/lib/evidence-record';
import { prepareCapture, type PreparedCapture } from '@/lib/prepare-capture';
import { decodeBase64 } from '@/lib/upload-jpeg';
import type { QueuedPhoto } from '@/utils/offlineQueue';
import type { DeadlineTone } from '@/lib/working-days';

type StageKey = 'investigation' | 'make-safe';

const STAGES: { key: StageKey; locationId: string; itemCode: string; title: string; photoLabel: string }[] = [
  {
    key: 'investigation',
    locationId: AWAABS_INVESTIGATION_LOCATION,
    itemCode: 'Investigation',
    title: 'Investigation',
    photoLabel: 'Add an investigation photo',
  },
  {
    key: 'make-safe',
    locationId: AWAABS_MAKE_SAFE_LOCATION,
    itemCode: 'Make safe',
    title: 'Make safe',
    photoLabel: 'Add a make-safe photo',
  },
];

const TONE_COLOR: Record<DeadlineTone, string | null> = {
  'on-track': null,
  waiting: null,
  'due-soon': '#B54708',
  'due-today': '#B54708',
  overdue: '#B42318',
  missed: '#B42318',
  met: '#067647',
};

type StagePhoto = {
  id: string;
  uri: string;
  capturedAt: string | null;
  pending: boolean;
};

type StampDraft = {
  uri: string;
  lines: string[];
  prepared: PreparedCapture;
  stage: StageKey;
  note: string;
  sequence: number;
};

function formatWhen(value: string | null): string {
  if (!value) {
    return 'Time not recorded';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AwaabsPanel({
  projectId,
  jobReference,
  archived,
  awaabsCase,
  progress,
  evidence,
  queued,
  onProgress,
}: {
  projectId: string;
  jobReference: string;
  archived: boolean;
  awaabsCase: AwaabsCase;
  progress: AwaabsProgress;
  evidence: EvidenceRecord[];
  queued: QueuedPhoto[];
  onProgress: (progress: AwaabsProgress) => void;
}) {
  const theme = useTheme();
  const accent = useAccent();
  const [saved, setSaved] = useState(progress);
  const [notes, setNotes] = useState({
    investigation: progress.investigationNote,
    'make-safe': progress.makeSafeNote,
  });
  const [now, setNow] = useState(() => new Date());
  const [cameraStage, setCameraStage] = useState<StageKey | null>(null);
  const [stamp, setStamp] = useState<StampDraft | null>(null);
  const [busyStage, setBusyStage] = useState<StageKey | null>(null);
  const [savingStage, setSavingStage] = useState<StageKey | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const clocks = awaabsClocks(awaabsCase, saved, now);
  const photos = useMemo(() => {
    const forStage = (locationId: string): StagePhoto[] => {
      const records = evidence.filter((record) => record.locationId === locationId && record.stage === 'before');
      const waiting = queued.filter(
        (item) => item.locationId === locationId && item.stage === 'before' && !records.some((record) => record.id === item.evidenceId),
      );
      const combined = [
        ...records.map((record) => ({
          id: record.id,
          correctionOf: record.correctionOf,
          sequence: record.sequence,
          deviceCapturedAt: record.deviceCapturedAt,
          serverCapturedAt: record.serverCapturedAt,
          photo: {
            id: record.id,
            uri: record.stampedUrl || record.originalUrl,
            capturedAt: record.deviceCapturedAt,
            pending: false,
          },
        })),
        ...waiting.map((item) => ({
          id: item.evidenceId,
          correctionOf: item.correctionOf,
          sequence: item.sequence,
          deviceCapturedAt: item.deviceCapturedAt,
          serverCapturedAt: null,
          photo: {
            id: item.evidenceId,
            uri: item.stampedUri,
            capturedAt: item.deviceCapturedAt,
            pending: true,
          },
        })),
      ];
      return listStagePhotos(combined).map(({ photo }) => photo.photo);
    };
    return {
      investigation: forStage(AWAABS_INVESTIGATION_LOCATION),
      'make-safe': forStage(AWAABS_MAKE_SAFE_LOCATION),
    };
  }, [evidence, queued]);

  const completedAt = (stage: StageKey) =>
    stage === 'investigation' ? saved.investigationCompletedAt : saved.makeSafeCompletedAt;

  const takePhoto = (stage: StageKey) => {
    if (archived || busyStage || stamp) {
      return;
    }
    if (completedAt(stage)) {
      return;
    }
    if (photos[stage].length >= MAX_STAGE_PHOTOS) {
      Alert.alert('3 photos already', STAGE_PHOTO_LIMIT_HINT);
      return;
    }
    if (Platform.OS === 'web') {
      void captureFromLibrary(stage);
      return;
    }
    setCameraStage(stage);
  };

  const captureFromLibrary = async (stage: StageKey) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera access needed', 'Allow camera access to capture this evidence.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, base64: true });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.base64 || !asset.uri) {
      return;
    }
    await beginEvidence(stage, asset.base64, asset.uri);
  };

  const beginEvidence = async (stage: StageKey, imageBase64: string, imageUri: string) => {
    if (busyStage) {
      return;
    }
    setBusyStage(stage);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Allow location access so this compliance photo can be tagged. The photo was not saved.');
      }
      let gps: { latitude: number; longitude: number; accuracy: number | null } | null = null;
      try {
        const position = await Location.getCurrentPositionAsync({});
        gps = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy ?? null,
        };
      } catch {
        throw new Error('Could not read GPS. This photo was not saved.');
      }
      let context = { operativeName: 'Operative', jobReference };
      try {
        context = await readCaptureContext(projectId);
      } catch {
        const { getProjectAuth, requireUserId } = await import('@/lib/firebase-auth');
        requireUserId();
        context = {
          operativeName: getProjectAuth().currentUser?.email || 'Operative',
          jobReference,
        };
      }
      const stageMeta = STAGES.find((item) => item.key === stage);
      const prepared = await prepareCapture({
        base64: imageBase64,
        source: 'camera',
        compliance: true,
        gps,
        jobReference: context.jobReference,
        itemCode: stageMeta?.itemCode ?? stage,
        operativeName: context.operativeName,
      });
      setStamp({
        uri: imageUri,
        lines: prepared.lines,
        prepared,
        stage,
        note: notes[stage].trim(),
        sequence: nextPhotoSequence(photos[stage].length),
      });
    } catch (error) {
      Alert.alert('Photo not saved', error instanceof Error && error.message ? error.message : 'Could not save this photo.');
    } finally {
      setBusyStage(null);
    }
  };

  const finishStampedPhoto = async (stampedUri: string) => {
    const draft = stamp;
    if (!draft) {
      return;
    }
    setStamp(null);
    setBusyStage(draft.stage);
    try {
      const { enqueuePhoto } = await import('@/utils/offlineQueue');
      const { requireUserId } = await import('@/lib/firebase-auth');
      const userId = requireUserId();
      const evidenceId = createEvidenceId();
      const stageMeta = STAGES.find((item) => item.key === draft.stage);
      const paths = evidenceObjectPaths(userId, projectId, stageMeta?.locationId ?? draft.stage, evidenceId);
      const stampedBytes = decodeBase64(await new File(stampedUri).base64());
      const NetInfo = await import('@react-native-community/netinfo');
      const connection = await NetInfo.fetch();
      const offline = !connection.isConnected || connection.isInternetReachable === false;
      const queueItem: QueuedPhoto = {
        id: evidenceId,
        evidenceId,
        userId,
        projectId,
        locationId: stageMeta?.locationId ?? draft.stage,
        stage: 'before',
        originalUri: draft.uri,
        stampedUri,
        originalSha256: draft.prepared.originalSha256,
        originalPath: paths.originalPath,
        stampedPath: paths.stampedPath,
        deviceCapturedAt: draft.prepared.deviceCapturedAt,
        latitude: draft.prepared.latitude,
        longitude: draft.prepared.longitude,
        accuracy: draft.prepared.accuracy,
        note: draft.note,
        source: 'camera',
        product: '',
        batch: '',
        itemCode: stageMeta?.itemCode ?? '',
        jobReference,
        operativeUid: userId,
        operativeName: draft.lines[draft.lines.length - 1] || 'Operative',
        correctionOf: null,
        sequence: draft.sequence,
        syncError: null,
      };
      if (offline) {
        await enqueuePhoto(queueItem);
        Alert.alert('Saved on this phone', 'The photo will sync when you are back online.');
        return;
      }
      try {
        await commitEvidence({
          projectId,
          locationId: queueItem.locationId,
          evidenceId,
          stage: 'before',
          source: 'camera',
          originalBytes: draft.prepared.originalBytes,
          stampedBytes,
          originalSha256: draft.prepared.originalSha256,
          originalPath: paths.originalPath,
          stampedPath: paths.stampedPath,
          deviceCapturedAt: draft.prepared.deviceCapturedAt,
          latitude: draft.prepared.latitude,
          longitude: draft.prepared.longitude,
          accuracy: draft.prepared.accuracy,
          note: draft.note,
          product: '',
          batch: '',
          itemCode: queueItem.itemCode,
          jobReference,
          operativeUid: userId,
          operativeName: queueItem.operativeName,
          correctionOf: null,
          sequence: draft.sequence,
          driftMs: null,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (!/network|offline|internet|failed to fetch/i.test(message)) {
          throw error;
        }
        await enqueuePhoto(queueItem);
        Alert.alert('Saved on this phone', 'The photo will sync when you are back online.');
      }
    } catch (error) {
      Alert.alert('Photo not saved', error instanceof Error && error.message ? error.message : 'Could not save this photo.');
    } finally {
      setBusyStage(null);
    }
  };

  const markComplete = async (stage: StageKey) => {
    if (archived || savingStage || completedAt(stage) || photos[stage].length === 0) {
      return;
    }
    const note = notes[stage].trim();
    const completed = new Date().toISOString();
    const next = readAwaabsProgress({
      ...saved,
      ...(stage === 'investigation'
        ? { investigationCompletedAt: completed, investigationNote: note }
        : { makeSafeCompletedAt: completed, makeSafeNote: note }),
    });
    setSavingStage(stage);
    try {
      const { saveAwaabsProgress } = await import('@/lib/project-actions');
      const label = stage === 'investigation' ? 'Investigation' : 'Make safe';
      await saveAwaabsProgress(
        projectId,
        next,
        note ? `${label} marked complete. Note: ${note.slice(0, 180)}` : `${label} marked complete.`,
      );
      setSaved(next);
      onProgress(next);
      setNow(new Date());
    } catch (error) {
      Alert.alert(
        'Could not save this stage',
        error instanceof Error && error.message ? error.message : 'Connect and try again. Photos already taken are kept.',
      );
    } finally {
      setSavingStage(null);
    }
  };

  return (
    <View style={[styles.panel, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold">{"Awaab's Law"}</ThemedText>
      <View style={styles.chips}>
        {awaabsCase.hazardLabels.map((label) => (
          <View key={label} style={[styles.chip, { borderColor: theme.backgroundSelected }]}>
            <Text style={[styles.chipLabel, { color: theme.text }]}>{label}</Text>
          </View>
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {awaabsCase.severity === 'emergency' ? 'Emergency hazard' : 'Significant hazard'}
        {awaabsCase.legacyHazards ? '. Saved before categories, so this is treated as damp and mould.' : '.'}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Working days skip weekends and England and Wales bank holidays. Day 1 is the next working day. An emergency
        hazard is 24 hours from the time of awareness. The tenant is also due a written summary within 3 working days of
        the investigation.
      </ThemedText>
      {STAGES.map((stage) => {
        const clock = stage.key === 'investigation' ? clocks.investigate : clocks.makeSafe;
        const done = Boolean(completedAt(stage.key));
        const stagePhotos = photos[stage.key];
        const locked = archived || done;
        return (
          <View key={stage.key} style={[styles.stage, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
            <ClockSummary clock={clock} textColor={theme.text} />
            {stagePhotos.length > 0 ? (
              <View style={styles.thumbs}>
                {stagePhotos.map((photo) => (
                  <View key={photo.id} style={styles.thumbWrap}>
                    <Image source={{ uri: photo.uri }} style={styles.thumb} contentFit="cover" />
                    <Text style={[styles.thumbTime, { color: theme.textSecondary }]}>
                      {photo.pending ? 'Waiting to sync' : formatWhen(photo.capturedAt)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                No photos yet. Add at least one before marking this complete. Up to 3.
              </ThemedText>
            )}
            <TextInput
              value={done ? (stage.key === 'investigation' ? saved.investigationNote : saved.makeSafeNote) : notes[stage.key]}
              onChangeText={(value) => setNotes((current) => ({ ...current, [stage.key]: value }))}
              editable={!locked}
              placeholder="Optional note"
              placeholderTextColor={theme.textSecondary}
              multiline
              style={[
                styles.note,
                {
                  color: theme.text,
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.backgroundSelected,
                },
              ]}
            />
            {locked ? null : (
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={stage.photoLabel}
                  disabled={busyStage != null}
                  onPress={() => takePhoto(stage.key)}
                  style={[styles.secondary, { borderColor: theme.backgroundSelected }, busyStage != null && styles.disabled]}>
                  {busyStage === stage.key ? <ActivityIndicator color={theme.text} /> : null}
                  <Text style={[styles.secondaryLabel, { color: theme.text }]}>
                    {busyStage === stage.key ? 'Saving photo' : 'Add photo'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Mark ${stage.title.toLowerCase()} complete`}
                  disabled={savingStage != null || stagePhotos.length === 0}
                  onPress={() => void markComplete(stage.key)}
                  style={[styles.primary, { backgroundColor: accent.color }, (savingStage != null || stagePhotos.length === 0) && styles.disabled]}>
                  {savingStage === stage.key ? <ActivityIndicator color={accent.ink} /> : null}
                  <Text style={[styles.primaryLabel, { color: accent.ink }]}>{savingStage === stage.key ? 'Saving' : `Mark ${stage.title.toLowerCase()} complete`}</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
      {archived ? (
        <ThemedText type="small" themeColor="textSecondary">
          This job is archived. The evidence already filed is kept.
        </ThemedText>
      ) : null}
      {cameraStage ? (
        <PhotoCapture
          visible
          onClose={() => setCameraStage(null)}
          onKeep={(shot) => {
            const stage = cameraStage;
            setCameraStage(null);
            if (stage) {
              void beginEvidence(stage, shot.base64, shot.uri);
            }
          }}
        />
      ) : null}
      {stamp ? (
        <Modal animationType="fade" visible onRequestClose={() => setStamp(null)}>
          <EvidenceStamp
            uri={stamp.uri}
            lines={stamp.lines}
            onStamped={(stampedUri) => void finishStampedPhoto(stampedUri)}
            onError={(message) => {
              setStamp(null);
              Alert.alert('Photo not saved', message);
            }}
          />
        </Modal>
      ) : null}
    </View>
  );
}

function ClockSummary({ clock, textColor }: { clock: StageClock; textColor: string }) {
  const tone = TONE_COLOR[clock.tone];
  return (
    <View style={styles.clock}>
      <Text style={[styles.clockTitle, { color: textColor }]}>
        {clock.title} {clock.when}
      </Text>
      <Text style={[styles.clockStatus, { color: tone ?? textColor }]}>
        {clock.status}
        {clock.detail && clock.detail !== clock.status ? ` · ${clock.detail}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#208AEF',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  chipLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  stage: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  clock: {
    gap: 2,
  },
  clockTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  clockStatus: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  thumbs: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  thumbWrap: {
    flex: 1,
    gap: Spacing.one,
  },
  thumb: {
    height: 88,
    borderRadius: 12,
    backgroundColor: '#E4E4E7',
  },
  thumbTime: {
    fontSize: 11,
    lineHeight: 14,
  },
  note: {
    minHeight: 72,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  actions: {
    gap: Spacing.two,
  },
  secondary: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  secondaryLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  primary: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.55,
  },
});
