import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceChips, LocationChecklist, ToggleRow } from '@/components/print-controls';
import { ReportPreview } from '@/components/report-preview';
import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { createReportPdf } from '@/lib/create-report-pdf';
import { JobAccessError, loadJob, type LoadedJob } from '@/lib/load-job';
import { printWasCancelled } from '@/lib/print-document';
import { selectReportPhotos, resolveSelectedLocations } from '@/lib/report-document';
import {
  ACCENT_COLORS,
  IMAGE_QUALITY,
  REPORT_PAGE_SIZES,
  defaultReportSettings,
  isIsoDate,
  reportHasPrintableSection,
  type ImageQualityId,
  type PhotosPerPage,
  type ReportOrientation,
  type ReportPageSizeId,
  type ReportSettings,
  type ReportStage,
} from '@/lib/report-settings';
import { loadReportSettings, saveReportSettings } from '@/lib/report-settings-store';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

const STAGES: { id: ReportStage; label: string }[] = [
  { id: 'before', label: 'Before' },
  { id: 'during', label: 'During' },
  { id: 'after', label: 'After' },
];

export default function ReportSetupScreen() {
  const theme = useTheme();
  const accent = useAccent();
  const params = useLocalSearchParams<{ projectId: string; name?: string }>();
  const projectId = firstParam(params.projectId);
  const fallbackName = firstParam(params.name);
  const [job, setJob] = useState<LoadedJob | null>(null);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<ReportSettings>(defaultReportSettings);
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);
  const [progress, setProgress] = useState('');
  const cancelRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadReportSettings(projectId).then((stored) => {
      if (active) {
        setSettings(stored);
      }
    });
    void loadJob(projectId, fallbackName)
      .then((loaded) => {
        if (active) {
          setJob(loaded);
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setLoadError(
          error instanceof JobAccessError && error.reason === 'denied'
            ? 'This job belongs to another account.'
            : 'Could not load this job. Open it once while online, then try again.',
        );
      });
    return () => {
      active = false;
      cancelRef.current = true;
    };
  }, [fallbackName, projectId]);

  const update = (patch: Partial<ReportSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      void saveReportSettings(projectId, next);
      return next;
    });
  };

  const selected = job ? resolveSelectedLocations(job.locations, settings.locationIds) : [];
  const photos = job ? selectReportPhotos(job.photos, selected, settings) : [];
  const canPrint = Boolean(job) && reportHasPrintableSection(settings) && (settings.locationIds === 'all' || selected.length > 0);

  const run = async (mode: 'print' | 'share') => {
    if (!job || !canPrint || busy) {
      return;
    }
    cancelRef.current = false;
    setBusy(mode);
    setProgress('Preparing the report');
    try {
      await createReportPdf({
        job,
        settings,
        mode,
        onProgress: setProgress,
        isCancelled: () => cancelRef.current,
      });
    } catch (error) {
      if (!printWasCancelled(error)) {
        Alert.alert(
          mode === 'print' ? 'Could not print' : 'Could not share the PDF',
          error instanceof Error && error.message ? error.message : 'Try again.',
        );
      }
    } finally {
      setBusy(null);
      setProgress('');
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ title: 'Job Report', headerShadowVisible: false }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {job ? (
            <View style={styles.preview}>
              <ReportPreview job={job} settings={settings} />
            </View>
          ) : null}
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
            {!job && !loadError ? <ActivityIndicator color={theme.text} /> : null}
            {job ? (
              <>
                {job.offline ? <ThemedText type="small" themeColor="textSecondary">Using the copy saved on this phone. Photos that are not on the device are left out.</ThemedText> : null}
                <ThemedText type="smallBold">Page</ThemedText>
                <ChoiceChips
                  value={settings.pageSize}
                  onChange={(pageSize) => update({ pageSize })}
                  options={(Object.keys(REPORT_PAGE_SIZES) as ReportPageSizeId[]).map((id) => ({
                    id,
                    label: REPORT_PAGE_SIZES[id].label,
                  }))}
                />
                <ChoiceChips
                  value={settings.orientation}
                  onChange={(orientation) => update({ orientation })}
                  options={[
                    { id: 'portrait' as ReportOrientation, label: 'Portrait' },
                    { id: 'landscape' as ReportOrientation, label: 'Landscape' },
                  ]}
                />
                <ToggleRow label="Cover page" value={settings.coverPage} onChange={(coverPage) => update({ coverPage })} />
                <ToggleRow label="Company name" value={settings.showCompanyName} onChange={(showCompanyName) => update({ showCompanyName })} />
                <ToggleRow label="Company logo" value={settings.showLogo} onChange={(showLogo) => update({ showLogo })} />
                <ToggleRow label="Project, site and client" value={settings.showProjectDetails} onChange={(showProjectDetails) => update({ showProjectDetails })} />
                <ToggleRow label="Summary" value={settings.showSummary} onChange={(showSummary) => update({ showSummary })} />
                <ToggleRow label="Location list" value={settings.showLocationList} onChange={(showLocationList) => update({ showLocationList })} />
                <ToggleRow label="Photos" value={settings.showPhotos} onChange={(showPhotos) => update({ showPhotos })} />
                <ToggleRow label="GPS and timestamps" value={settings.showGpsTimestamps} onChange={(showGpsTimestamps) => update({ showGpsTimestamps })} />
                <ToggleRow label="Notes" value={settings.showNotes} onChange={(showNotes) => update({ showNotes })} />
                <ToggleRow label="Sign-off" value={settings.showSignOff} onChange={(showSignOff) => update({ showSignOff })} />
                <ToggleRow label="Location QR codes" value={settings.showLocationQr} onChange={(showLocationQr) => update({ showLocationQr })} />
                {settings.showSignOff ? (
                  <Field label="Signatory name" value={settings.signatoryName} onChange={(signatoryName) => update({ signatoryName })} />
                ) : null}
                <ThemedText type="smallBold">Photos per page</ThemedText>
                <ChoiceChips
                  value={String(settings.photosPerPage) as `${PhotosPerPage}`}
                  onChange={(value) => update({ photosPerPage: Number(value) as PhotosPerPage })}
                  options={[1, 2, 4, 6].map((count) => ({ id: String(count) as `${PhotosPerPage}`, label: String(count) }))}
                />
                <ThemedText type="smallBold">Image quality</ThemedText>
                <ChoiceChips
                  value={settings.imageQuality}
                  onChange={(imageQuality) => update({ imageQuality })}
                  options={(Object.keys(IMAGE_QUALITY) as ImageQualityId[]).map((id) => ({
                    id,
                    label: IMAGE_QUALITY[id].label,
                  }))}
                />
                {photos.length > 30 && settings.imageQuality === 'high' ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    This job has {photos.length} photos. Standard or Small file keeps the PDF smaller and is less likely to run out of memory.
                  </ThemedText>
                ) : null}
                <ThemedText type="smallBold">Stages</ThemedText>
                {STAGES.map((stage) => (
                  <ToggleRow
                    key={stage.id}
                    label={stage.label}
                    value={settings.stages[stage.id]}
                    onChange={(value) => update({ stages: { ...settings.stages, [stage.id]: value } })}
                  />
                ))}
                <Field
                  label="From date"
                  value={settings.dateFrom}
                  placeholder="YYYY-MM-DD"
                  onChange={(dateFrom) => update({ dateFrom })}
                />
                <Field label="To date" value={settings.dateTo} placeholder="YYYY-MM-DD" onChange={(dateTo) => update({ dateTo })} />
                {settings.dateFrom && !isIsoDate(settings.dateFrom) ? <Text style={styles.error}>From date should look like 2026-03-15.</Text> : null}
                {settings.dateTo && !isIsoDate(settings.dateTo) ? <Text style={styles.error}>To date should look like 2026-03-15.</Text> : null}
                <ThemedText type="small" themeColor="textSecondary">
                  {photos.length} photo{photos.length === 1 ? '' : 's'} match these filters. Each stage can include up to 3, labelled 1/3, 2/3 and 3/3.
                </ThemedText>
                <ThemedText type="smallBold">Accent</ThemedText>
                <View style={styles.swatches}>
                  {ACCENT_COLORS.map((color) => (
                    <Pressable
                      key={color}
                      accessibilityRole="button"
                      accessibilityLabel={`Accent ${color}`}
                      onPress={() => update({ accentColor: color })}
                      style={[styles.swatch, { backgroundColor: color }, settings.accentColor === color && styles.swatchOn]}
                    />
                  ))}
                </View>
                <Field label="Footer" value={settings.footerText} onChange={(footerText) => update({ footerText })} />
                <ThemedText type="smallBold">Locations</ThemedText>
                <LocationChecklist
                  locations={job.locations.filter((location) => !location.archived)}
                  selected={settings.locationIds}
                  onChange={(locationIds) => update({ locationIds })}
                />
              </>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              disabled={!canPrint || busy !== null}
              onPress={() => void run('print')}
              style={[styles.primary, { backgroundColor: accent.color }, (!canPrint || busy !== null) && styles.disabled]}>
              {busy === 'print' ? <ActivityIndicator color={accent.ink} /> : <Text style={[styles.primaryLabel, { color: accent.ink }]}>Print</Text>}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canPrint || busy !== null}
              onPress={() => void run('share')}
              style={[styles.secondary, { borderColor: theme.backgroundSelected }, (!canPrint || busy !== null) && styles.disabled]}>
              {busy === 'share' ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.secondaryLabel, { color: theme.text }]}>Share PDF</Text>}
            </Pressable>
          </View>
          {busy ? (
            <View style={styles.progress} pointerEvents="none">
              <ActivityIndicator color="#FFFFFF" />
              <Text style={styles.progressLabel}>{progress || 'Working'}</Text>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  preview: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.two, paddingBottom: Spacing.five },
  field: { gap: Spacing.one },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 14, paddingHorizontal: Spacing.three, fontSize: 16 },
  swatches: { flexDirection: 'row', gap: Spacing.two },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  swatchOn: { borderWidth: 3, borderColor: '#111111' },
  footer: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three },
  primary: { flex: 1, minHeight: 52, borderRadius: 16, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondary: { flex: 1, minHeight: 52, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  error: { color: '#B42318', fontSize: 14, lineHeight: 20 },
  progress: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    bottom: 88,
    borderRadius: 16,
    backgroundColor: 'rgba(17, 24, 28, 0.92)',
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  progressLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', flex: 1 },
});
