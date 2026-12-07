import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ACCENT_PROFILES, type AccentId } from '@/lib/accent';

export default function ColourProfileScreen() {
  const theme = useTheme();
  const accent = useAccent();

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="small" themeColor="textSecondary">
            Buttons use the colour you pick. Text, backgrounds, and status colours stay as they are.
          </ThemedText>
          <View style={styles.profiles}>
            {ACCENT_PROFILES.map((profile) => {
              const selected = accent.id === profile.id;
              return (
                <Pressable
                  key={profile.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={profile.label}
                  onPress={() => accent.setAccent(profile.id as AccentId)}
                  style={[
                    styles.profile,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: selected ? profile.color : theme.backgroundSelected,
                    },
                  ]}>
                  <View style={[styles.swatch, { backgroundColor: profile.color }]} />
                  <Text style={[styles.profileLabel, { color: theme.text }]}>{profile.label}</Text>
                  {selected ? <Ionicons name="checkmark" size={20} color={profile.color} /> : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  profiles: { gap: Spacing.two },
  profile: {
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  swatch: { width: 28, height: 28, borderRadius: 14 },
  profileLabel: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '700' },
});
