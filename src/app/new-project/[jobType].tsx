import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { JobDetailsForm } from '@/components/job-details-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { isJobTypeId, jobTypeById } from '@/lib/job-types';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function NewJobTypeScreen() {
  const accent = useAccent();
  const { jobType: jobTypeParam } = useLocalSearchParams<{ jobType: string }>();
  const jobType = firstParam(jobTypeParam);

  if (!isJobTypeId(jobType)) {
    return (
      <ThemedView style={styles.screen}>
        <Stack.Screen options={{ title: 'New project', headerShown: true }} />
        <SafeAreaView style={styles.missing}>
          <ThemedText>This job type is not available.</ThemedText>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.back, { backgroundColor: accent.color }]}>
            <Text style={[styles.backLabel, { color: accent.ink }]}>Go back</Text>
          </Pressable>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ title: jobTypeById(jobType).title, headerShown: true }} />
      <JobDetailsForm jobType={jobType} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  back: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#208AEF',
  },
  backLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
});
