import { Image } from 'expo-image';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { LoadedJob } from '@/lib/load-job';
import { locationRecordUrl } from '@/lib/location-links';
import { planReportPages } from '@/lib/report-document';
import { orientedPage, REPORT_PAGE_SIZES, type ReportSettings } from '@/lib/report-settings';
import { qrSvgDataUri } from '@/lib/qr-svg';

export function ReportPreview({ job, settings }: { job: LoadedJob; settings: ReportSettings }) {
  const { width } = useWindowDimensions();
  const page = orientedPage(settings);
  const previewWidth = Math.min(width - Spacing.four * 2, 360);
  const previewHeight = previewWidth * (page.heightMm / page.widthMm);
  const plan = planReportPages(
    {
      ...job,
      logoDataUri: '',
      generatedOn: 'Preview',
    },
    settings,
  );
  const firstLocation = job.locations[0];
  const photoCount = plan.filter((item) => item.kind === 'photos').reduce((sum, item) => sum + (item.kind === 'photos' ? item.photos.length : 0), 0);

  return (
    <View style={styles.wrap}>
      <View style={[styles.page, { width: previewWidth, height: Math.min(previewHeight, 280), borderTopColor: settings.accentColor }]}>
        <View style={styles.head}>
          <Text numberOfLines={1} style={styles.headText}>
            {settings.showCompanyName && job.companyName ? job.companyName : 'BuildThread'}
          </Text>
          <Text numberOfLines={1} style={styles.headText}>
            1 / {plan.length}
          </Text>
        </View>
        {settings.coverPage && job.coverPhotoUrl ? (
          <Image source={{ uri: job.coverPhotoUrl }} style={styles.cover} contentFit="cover" accessibilityLabel="Cover photo" />
        ) : null}
        <Text numberOfLines={2} style={styles.title}>
          {job.projectName || 'Project'}
        </Text>
        {settings.showProjectDetails ? (
          <Text numberOfLines={2} style={styles.muted}>
            {[job.clientName, job.siteAddress, job.jobReference].filter(Boolean).join(' · ') || 'Project details'}
          </Text>
        ) : null}
        <View style={styles.row}>
          {settings.showLocationQr && firstLocation ? (
            <Image
              source={{ uri: qrSvgDataUri(locationRecordUrl(job.projectId, firstLocation.id)) }}
              style={styles.qr}
              contentFit="contain"
              accessibilityLabel="Location QR preview"
            />
          ) : null}
          {settings.showLogo && job.logoUrl ? (
            <Image source={{ uri: job.logoUrl }} style={styles.logo} contentFit="contain" accessibilityLabel="Company logo" />
          ) : null}
          <Text style={[styles.muted, styles.flex]}>
            {settings.showPhotos ? `${photoCount} photos in this PDF` : 'Photos hidden'}
            {settings.coverPage ? ' · cover' : ''}
            {settings.showSignOff ? ' · sign-off' : ''}
          </Text>
        </View>
        {settings.footerText ? (
          <Text numberOfLines={2} style={styles.muted}>
            {settings.footerText}
          </Text>
        ) : null}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {REPORT_PAGE_SIZES[settings.pageSize].label} {settings.orientation} · {plan.length} page{plan.length === 1 ? '' : 's'}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.two,
  },
  page: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderTopWidth: 6,
    borderRadius: 8,
    padding: Spacing.three,
    gap: Spacing.two,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  headText: {
    flex: 1,
    color: '#52525B',
    fontSize: 11,
  },
  muted: {
    color: '#52525B',
    fontSize: 12,
    lineHeight: 16,
  },
  cover: {
    width: '100%',
    height: 72,
    borderRadius: 8,
  },
  title: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    color: '#111111',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  qr: {
    width: 56,
    height: 56,
  },
  logo: {
    width: 56,
    height: 28,
  },
  flex: {
    flex: 1,
  },
});
