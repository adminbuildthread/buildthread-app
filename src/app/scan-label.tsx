import { CameraView, useCameraPermissions } from 'expo-camera';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { parseLocationLink } from '@/lib/location-links';

export default function ScanLabelScreen() {
  const router = useRouter();
  const accent = useAccent();
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);
  const [foreign, setForeign] = useState('');

  const onScan = ({ data }: { data: string }) => {
    if (locked) {
      return;
    }
    const target = parseLocationLink(data);
    if (!target) {
      setLocked(true);
      setForeign(data.trim().slice(0, 180) || 'This code has no link.');
      return;
    }
    setLocked(true);
    router.replace({
      pathname: '/l/[projectId]/[locationId]',
      params: { projectId: target.projectId, locationId: target.locationId },
    });
  };

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.close}>
            <Text style={styles.closeLabel}>Close</Text>
          </Pressable>
          <ThemedText type="smallBold">Scan a location label</ThemedText>
        </View>
        {!permission ? (
          <ThemedText style={styles.message}>Checking the camera…</ThemedText>
        ) : !permission.granted ? (
          <View style={styles.messageBlock}>
            <ThemedText>Allow the camera to scan a BuildThread location label.</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => void requestPermission()} style={[styles.primary, { backgroundColor: accent.color }]}>
              <Text style={[styles.primaryLabel, { color: accent.ink }]}>Allow camera</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={locked ? undefined : onScan}
            />
            {foreign ? (
              <View style={styles.foreign}>
                <Text style={styles.foreignTitle}>This is not a BuildThread location label</Text>
                <Text style={styles.foreignBody}>{foreign}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setForeign('');
                    setLocked(false);
                  }}
                  style={[styles.primary, { backgroundColor: accent.color }]}>
                  <Text style={[styles.primaryLabel, { color: accent.ink }]}>Scan again</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.hint}>Point the camera at the QR code on site.</Text>
            )}
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  close: { minHeight: 44, justifyContent: 'center' },
  closeLabel: { color: '#208AEF', fontSize: 16, fontWeight: '700' },
  message: { padding: Spacing.four },
  messageBlock: { padding: Spacing.four, gap: Spacing.three },
  cameraWrap: { flex: 1, margin: Spacing.four, borderRadius: 20, overflow: 'hidden', backgroundColor: '#111111' },
  camera: { flex: 1 },
  hint: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three, color: '#FFFFFF', fontWeight: '700', textAlign: 'center' },
  foreign: { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three, backgroundColor: '#FFFFFF', borderRadius: 16, padding: Spacing.three, gap: Spacing.two },
  foreignTitle: { fontSize: 16, fontWeight: '700', color: '#11181C' },
  foreignBody: { color: '#475467', fontSize: 14 },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
