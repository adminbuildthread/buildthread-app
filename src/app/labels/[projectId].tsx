import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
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

import { LabelPreview } from '@/components/label-preview';
import { ChoiceChips, LocationChecklist, Stepper, ToggleRow } from '@/components/print-controls';
import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { createLabelPdf } from '@/lib/create-label-pdf';
import { labelTextLines } from '@/lib/label-document';
import { CUSTOM_LABEL_PRESET_ID, LABEL_PRESETS, clampStartPosition, pageCountForLabels, slotsPerPage } from '@/lib/label-layout';
import { defaultLabelSettings, resolveLabelPreset, type LabelSettings } from '@/lib/label-settings';
import { loadLabelSettings, saveLabelSettings } from '@/lib/label-settings-store';
import { JobAccessError, loadJob, type LoadedJob } from '@/lib/load-job';
import { locationLinkConfig, locationRecordUrl } from '@/lib/location-links';
import { printWasCancelled } from '@/lib/print-document';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

const STAGE_LABEL = { before: 'Before', during: 'During', after: 'After' } as const;

function stagesWithPhotos(photos: LoadedJob['photos'], locationId: string): string {
  const present = new Set(photos.filter((photo) => photo.locationId === locationId).map((photo) => photo.stage));
  return (['before', 'during', 'after'] as const)
    .filter((stage) => present.has(stage))
    .map((stage) => STAGE_LABEL[stage])
    .join(' · ');
}

export default function LabelPrintScreen() {
  const accent = useAccent();
  const theme = useTheme();
  const params = useLocalSearchParams<{ projectId: string; locationId?: string; name?: string }>();
  const projectId = firstParam(params.projectId);
  const initialLocationId = firstParam(params.locationId);
  const fallbackName = firstParam(params.name);
  const [job, setJob] = useState<LoadedJob | null>(null);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<LabelSettings>(defaultLabelSettings);
  const [selectedIds, setSelectedIds] = useState<string[] | 'all'>('all');
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);
  const printedOn = useMemo(
    () => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    [],
  );

  useEffect(() => {
    let active = true;
    void loadLabelSettings().then((stored) => {
      if (active) {
        setSettings(stored);
      }
    });
    void loadJob(projectId, fallbackName)
      .then((loaded) => {
        if (!active) {
          return;
        }
        setJob(loaded);
        if (initialLocationId && loaded.locations.some((location) => location.id === initialLocationId)) {
          setSelectedIds([initialLocationId]);
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setLoadError(
          error instanceof JobAccessError && error.reason === 'denied'
            ? 'This job belongs to another account.'
            : 'Could not load locations. Open the job once while online, then try again.',
        );
      });
    return () => {
      active = false;
    };
  }, [fallbackName, initialLocationId, projectId]);

  const update = (patch: Partial<LabelSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      void saveLabelSettings(next);
      return next;
    });
  };

  const preset = resolveLabelPreset(settings);
  const selectedLocations = (job?.locations ?? []).filter((location) =>
    selectedIds === 'all' ? true : selectedIds.includes(location.id),
  );
  const labels = selectedLocations.map((location) => ({
    id: location.id,
    name: location.name,
    itemCode: location.itemCode,
    url: locationRecordUrl(projectId, location.id),
    stages: job?.projectMode === 'quick' ? stagesWithPhotos(job.photos, location.id) : '',
  }));
  const jobName = [job?.projectName, job?.siteAddress].filter(Boolean).join(' · ');
  const physicalCount = labels.length * (preset ? settings.copies : 1);
  const sheets = preset ? pageCountForLabels(preset, physicalCount, settings.startPosition) : 0;
  const startMax = preset ? slotsPerPage(preset) : 1;

  const run = async (mode: 'print' | 'share') => {
    if (!preset || labels.length === 0 || busy) {
      return;
    }
    setBusy(mode);
    try {
      await createLabelPdf({
        preset,
        settings,
        labels,
        jobName,
        companyName: job?.companyName ?? '',
        printedOn,
        logoUrl: job?.logoUrl,
        mode,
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
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ title: 'QR Labels', headerShadowVisible: false }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {job && preset ? (
            <View style={styles.preview}>
              <LabelPreview
                preset={preset}
                settings={settings}
                label={labels[0] ?? null}
                jobName={jobName}
                companyName={job.companyName}
                printedOn={printedOn}
                logoUrl={job.logoUrl}
              />
              <ThemedText type="small" themeColor="textSecondary">
                {physicalCount === 0
                  ? 'Nothing selected'
                  : `${physicalCount} label${physicalCount === 1 ? '' : 's'} · ${sheets} page${sheets === 1 ? '' : 's'}`}
                {job.offline ? ' · saved on this phone' : ''}
              </ThemedText>
            </View>
          ) : null}
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
            {!job && !loadError ? <ActivityIndicator color={theme.text} /> : null}
            {job ? (
              <>
                <ThemedText type="small" themeColor="textSecondary">
                  Each code is {locationLinkConfig.webOrigin}
                  {locationLinkConfig.path}/… The in-app scanner opens the location. A phone without the app opens that web address.
                </ThemedText>
                <ThemedText type="smallBold">Layout</ThemedText>
                <ChoiceChips
                  value={settings.presetId}
                  onChange={(presetId) => update({ presetId })}
                  options={[
                    ...LABEL_PRESETS.map((item) => ({ id: item.id, label: item.name, detail: item.detail })),
                    { id: CUSTOM_LABEL_PRESET_ID, label: 'Custom', detail: 'Size in millimetres' },
                  ]}
                />
                {settings.presetId === CUSTOM_LABEL_PRESET_ID ? (
                  <View style={styles.customRow}>
                    <Field label="Width mm" value={String(settings.customWidthMm)} onChange={(value) => update({ customWidthMm: Number(value) || 0 })} />
                    <Field label="Height mm" value={String(settings.customHeightMm)} onChange={(value) => update({ customHeightMm: Number(value) || 0 })} />
                  </View>
                ) : null}
                {!preset ? <Text style={styles.error}>Use a custom size between 15 mm and the page limits.</Text> : null}
                <ThemedText type="smallBold">On the label</ThemedText>
                <ToggleRow label="Location name and item ID" value={settings.showLocationName} onChange={(showLocationName) => update({ showLocationName })} />
                <ToggleRow label="Job or site name" value={settings.showJobName} onChange={(showJobName) => update({ showJobName })} />
                <ToggleRow label="Company name" value={settings.showCompanyName} onChange={(showCompanyName) => update({ showCompanyName })} />
                <ToggleRow label="Company logo" value={settings.showLogo} onChange={(showLogo) => update({ showLogo })} />
                <ToggleRow label="Date" value={settings.showDate} onChange={(showDate) => update({ showDate })} />
                <ToggleRow label="Instruction" value={settings.showInstruction} onChange={(showInstruction) => update({ showInstruction })} />
                <Field label="Instruction text" value={settings.instruction} onChange={(instruction) => update({ instruction })} />
                <ToggleRow label="ID under the QR" value={settings.showIdText} onChange={(showIdText) => update({ showIdText })} />
                <ToggleRow label="Border" value={settings.border} onChange={(border) => update({ border })} />
                <Stepper label="QR size" value={settings.qrScale} min={0.35} max={0.92} step={0.05} format={(value) => `${Math.round(value * 100)}%`} onChange={(qrScale) => update({ qrScale })} />
                <Stepper label="Text size" value={settings.fontScale} min={0.7} max={1.6} step={0.1} format={(value) => `${Math.round(value * 100)}%`} onChange={(fontScale) => update({ fontScale })} />
                <Stepper label="Copies of each" value={settings.copies} min={1} max={30} onChange={(copies) => update({ copies })} />
                {preset?.kind === 'sheet' ? (
                  <Stepper
                    label="Start position on the sheet"
                    value={clampStartPosition(preset, settings.startPosition)}
                    min={1}
                    max={startMax}
                    onChange={(startPosition) => update({ startPosition })}
                  />
                ) : null}
                <ThemedText type="smallBold">Locations</ThemedText>
                <LocationChecklist
                  locations={job.locations}
                  selected={selectedIds}
                  onChange={setSelectedIds}
                />
                {labels[0] ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {labelTextLines(
                      {
                        locationName: labels[0].name,
                        itemCode: labels[0].itemCode,
                        jobName,
                        companyName: job.companyName,
                        printedOn,
                        instruction: settings.instruction,
                        idText: '',
                      },
                      settings,
                    ).length === 0
                      ? 'Turn a line on to print more than the QR code.'
                      : ''}
                  </ThemedText>
                ) : null}
              </>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              disabled={!preset || labels.length === 0 || busy !== null}
              onPress={() => void run('print')}
              style={[styles.primary, { backgroundColor: accent.color }, (!preset || labels.length === 0 || busy !== null) && styles.disabled]}>
              {busy === 'print' ? <ActivityIndicator color={accent.ink} /> : <Text style={[styles.primaryLabel, { color: accent.ink }]}>Print</Text>}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!preset || labels.length === 0 || busy !== null}
              onPress={() => void run('share')}
              style={[styles.secondary, { borderColor: theme.backgroundSelected }, (!preset || labels.length === 0 || busy !== null) && styles.disabled]}>
              {busy === 'share' ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.secondaryLabel, { color: theme.text }]}>Share PDF</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={label.includes('mm') ? 'decimal-pad' : 'default'}
        placeholderTextColor={theme.textSecondary}
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  preview: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: Spacing.five,
  },
  customRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  field: {
    flex: 1,
    gap: Spacing.one,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  footer: {
    flexDirection: 'row',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  primary: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondary: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  disabled: { opacity: 0.5 },
  error: { color: '#B42318', fontSize: 14, lineHeight: 20 },
});
