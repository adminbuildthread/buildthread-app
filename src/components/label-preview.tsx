import { Image } from 'expo-image';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { labelTextLines, type LabelRecord } from '@/lib/label-document';
import { labelShowsLogo, layoutLabelContent, type LabelPreset } from '@/lib/label-layout';
import type { LabelSettings } from '@/lib/label-settings';
import { shortLocationId } from '@/lib/location-links';
import { qrSvgDataUri } from '@/lib/qr-svg';

export function LabelPreview({
  preset,
  settings,
  label,
  jobName,
  companyName,
  printedOn,
  logoUrl,
}: {
  preset: LabelPreset;
  settings: LabelSettings;
  label: LabelRecord | null;
  jobName: string;
  companyName: string;
  printedOn: string;
  logoUrl?: string;
}) {
  const { width } = useWindowDimensions();
  if (!label) {
    return <ThemedText themeColor="textSecondary">Select a location to preview its label.</ThemedText>;
  }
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
    },
    settings,
  );
  const box = layoutLabelContent(preset, settings.qrScale, settings.fontScale, lines.length + (idText ? 1 : 0));
  const previewWidth = Math.min(width - Spacing.four * 2, 420);
  const scale = previewWidth / preset.labelWidthMm;
  const previewHeight = preset.labelHeightMm * scale;
  const showLogo = labelShowsLogo(preset, settings.showLogo) && Boolean(logoUrl);

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.label,
          {
            width: previewWidth,
            height: Math.max(previewHeight, 72),
            padding: box.paddingMm * scale,
            borderWidth: settings.border ? 1 : 0,
          },
        ]}>
        <View style={{ width: box.qrMm * scale }}>
          <Image
            source={{ uri: qrSvgDataUri(label.url) }}
            style={{ width: box.qrMm * scale, height: box.qrMm * scale }}
            contentFit="contain"
            accessibilityLabel="QR code preview"
          />
          {idText ? <Text style={[styles.id, { fontSize: Math.max(8, box.fontMm * scale * 0.8) }]}>{idText}</Text> : null}
        </View>
        <View style={styles.copy}>
          {showLogo ? (
            <Image source={{ uri: logoUrl }} style={styles.logo} contentFit="contain" accessibilityLabel="Company logo" />
          ) : null}
          {lines.map((line, index) => (
            <Text
              key={`${line}-${index}`}
              numberOfLines={1}
              style={{
                color: index === 0 ? '#111111' : '#3F3F46',
                fontSize: Math.max(10, box.fontMm * scale),
                lineHeight: Math.max(12, box.lineMm * scale),
                fontWeight: index === 0 ? '700' : '500',
              }}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {preset.detail}. Printed size {preset.labelWidthMm} × {preset.labelHeightMm} mm.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.two,
  },
  label: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderColor: '#111111',
    overflow: 'hidden',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  logo: {
    width: 64,
    height: 18,
    marginBottom: 2,
  },
  id: {
    textAlign: 'center',
    color: '#111111',
    fontWeight: '600',
  },
});
