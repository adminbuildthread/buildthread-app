import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { resolveLocationLinkTarget } from '@/lib/load-job';
import { rememberPendingLocationLink } from '@/lib/pending-location-link';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

const COPY = {
  denied: {
    title: 'This label is for another account',
    detail: 'Sign in with the BuildThread account that owns the job to see the photos.',
  },
  missing: {
    title: 'No location matches this label',
    detail: 'It may have been removed, or the code was not printed by BuildThread.',
  },
  offline: {
    title: 'This location is not on this phone',
    detail: 'Connect once so the job can be saved here, then scan the label again.',
  },
  invalid: {
    title: 'This link is not a location label',
    detail: 'BuildThread labels use a buildthread.uk address for one location.',
  },
} as const;

export default function LocationLinkScreen() {
  const accent = useAccent();
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ projectId: string; locationId: string }>();
  const projectId = firstParam(params.projectId);
  const locationId = firstParam(params.locationId);
  const [problem, setProblem] = useState<keyof typeof COPY | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { getProjectAuth } = await import('@/lib/firebase-auth');
        if (!getProjectAuth().currentUser) {
          rememberPendingLocationLink({ projectId, locationId });
          router.replace('/login');
          return;
        }
      } catch {
        rememberPendingLocationLink({ projectId, locationId });
        router.replace('/login');
        return;
      }
      const result = await resolveLocationLinkTarget(projectId, locationId);
      if (!active) {
        return;
      }
      if (result.status === 'ready') {
        router.replace({
          pathname: '/project/[id]',
          params: { id: projectId, locationId, name: result.projectName },
        });
        return;
      }
      setProblem(result.status);
    })();
    return () => {
      active = false;
    };
  }, [locationId, projectId, router]);

  const copy = problem ? COPY[problem] : null;
  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ title: 'Location', headerShadowVisible: false }} />
      <View style={styles.body}>
        {copy ? (
          <>
            <ThemedText style={styles.title}>{copy.title}</ThemedText>
            <ThemedText themeColor="textSecondary">{copy.detail}</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={[styles.button, { backgroundColor: accent.color }]}>
              <Text style={[styles.buttonLabel, { color: accent.ink }]}>Back to jobs</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={theme.text} />
            <ThemedText themeColor="textSecondary">Opening the location…</ThemedText>
          </>
        )}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  button: { minHeight: 52, borderRadius: 16, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
