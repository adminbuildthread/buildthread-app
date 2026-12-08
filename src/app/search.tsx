import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useProjects } from '@/hooks/use-projects';
import { useTheme } from '@/hooks/use-theme';
import { searchJobs, type SearchHit, type SearchLocation } from '@/lib/job-search';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function SearchScreen() {
  const theme = useTheme();
  const { projectId: projectIdParam, name: nameParam } = useLocalSearchParams<{ projectId?: string; name?: string }>();
  const projectId = firstParam(projectIdParam);
  const projectName = firstParam(nameParam);
  const { projects, source } = useProjects();
  const [query, setQuery] = useState('');
  const [locations, setLocations] = useState<SearchLocation[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);

  useEffect(() => {
    let active = true;
    const scoped = projectId ? projects.filter((project) => project.id === projectId) : projects;
    if (source === 'loading' || scoped.length === 0) {
      setLocations([]);
      setLoadingLocations(source === 'loading');
      return () => {
        active = false;
      };
    }
    setLoadingLocations(true);
    void Promise.all([import('@/lib/firestore'), import('@/lib/firebase')])
      .then(async ([{ collection, getDocs }, { getDb }]) => {
        const lists = await Promise.all(
          scoped.map(async (project) => {
            const snapshot = await getDocs(collection(getDb(), 'projects', project.id, 'locations'));
            return snapshot.docs.map((location) => ({
              id: location.id,
              projectId: project.id,
              name: typeof location.get('name') === 'string' && location.get('name').trim() ? location.get('name').trim() : 'Location',
              itemCode: typeof location.get('itemCode') === 'string' ? location.get('itemCode') : '',
              product: typeof location.get('product') === 'string' ? location.get('product') : '',
              batch: typeof location.get('batch') === 'string' ? location.get('batch') : '',
              archived: location.get('archived') === true,
            }));
          }),
        );
        if (active) {
          setLocations(lists.flat());
          setLoadingLocations(false);
        }
      })
      .catch(() => {
        if (active) {
          setLoadingLocations(false);
        }
      });
    return () => {
      active = false;
    };
  }, [projectId, projects, source]);

  const hits = searchJobs(query, projects, locations, projectId || undefined);

  const openHit = (hit: SearchHit) => {
    const project = projects.find((item) => item.id === hit.projectId);
    router.push({
      pathname: '/project/[id]',
      params: {
        id: hit.projectId,
        name: project?.name || hit.title,
        ...(hit.locationId ? { locationId: hit.locationId } : {}),
        ...(hit.archived ? { archived: '1' } : {}),
      },
    });
  };

  return (
    <ThemedView style={styles.screen}>
      <Stack.Screen options={{ title: projectId ? 'Search locations' : 'Search', headerShown: true }} />
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <View style={styles.inputWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={projectId ? `Search ${projectName || 'this project'}` : 'Postcode, reference, location…'}
            placeholderTextColor={theme.textSecondary}
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected }]}
          />
        </View>
        {loadingLocations ? (
          <ActivityIndicator color={theme.text} style={styles.spinner} />
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.results}>
            {query.trim() && hits.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                No matches.
              </ThemedText>
            ) : null}
            {hits.map((hit) => (
              <Pressable
                key={`${hit.kind}-${hit.projectId}-${hit.locationId ?? 'project'}`}
                accessibilityRole="button"
                onPress={() => openHit(hit)}
                style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
                <Text style={[styles.title, { color: theme.text }]}>{hit.title}</Text>
                <Text style={[styles.detail, { color: theme.textSecondary }]}>{hit.detail}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  inputWrap: { padding: Spacing.four, paddingBottom: Spacing.two },
  input: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  spinner: { marginTop: Spacing.four },
  results: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  row: { minHeight: 64, borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, justifyContent: 'center' },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  detail: { fontSize: 14, lineHeight: 20, marginTop: 2 },
});
