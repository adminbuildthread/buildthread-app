import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccent } from '@/components/accent-provider';
import { DeleteAccountButton } from '@/components/delete-account';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { privacyPolicyUrl } from '@/constants/legal';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openExternalUrl } from '@/lib/open-url';

export default function SettingsScreen() {
  const theme = useTheme();
  const accent = useAccent();
  const { height } = useWindowDimensions();
  const translateY = useRef(new Animated.Value(-height)).current;
  const closing = useRef(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    translateY.setValue(-height);
    Animated.timing(translateY, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [height, translateY]);

  const close = () => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    Animated.timing(translateY, {
      toValue: -height,
      duration: 220,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        router.back();
      }
    });
  };

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => subscription.remove();
    }, [height]),
  );

  const signOutAccount = async () => {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      const { getProjectAuth, signOut } = await import('@/lib/firebase-auth');
      await signOut(getProjectAuth());
    } catch (error) {
      Alert.alert('Could not sign out', error instanceof Error && error.message ? error.message : 'Could not sign out.');
      setIsSigningOut(false);
    }
  };

  return (
    <Animated.View style={[styles.screen, { transform: [{ translateY }] }]}>
      <ThemedView style={styles.screen}>
        <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close settings" onPress={close} hitSlop={8} style={styles.close}>
              <Ionicons name="chevron-up" size={22} color={accent.color} />
              <Text style={[styles.closeLabel, { color: accent.color }]}>Close</Text>
            </Pressable>
            <ThemedText style={styles.title}>Settings</ThemedText>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Company Profile"
              onPress={() => router.push('/company-profile')}
              style={[styles.companyButton, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="business-outline" size={18} color={theme.text} />
              <Text style={[styles.companyButtonLabel, { color: theme.text }]}>Company Profile</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Colour Profile"
              onPress={() => router.push('/colour-profile')}
              style={[styles.companyButton, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="color-palette-outline" size={18} color={theme.text} />
              <Text style={[styles.companyButtonLabel, { color: theme.text }]}>Colour Profile</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </Pressable>
            <ThemedText type="smallBold" style={styles.section}>
              Account
            </ThemedText>
            <Pressable accessibilityRole="link" onPress={() => void openExternalUrl(privacyPolicyUrl())} style={styles.row}>
              <Text style={[styles.privacy, { color: accent.color }]}>Privacy policy</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isSigningOut }}
              disabled={isSigningOut}
              onPress={() => void signOutAccount()}
              style={styles.row}>
              {isSigningOut ? <ActivityIndicator color="#B42318" /> : null}
              <Text style={styles.signOut}>{isSigningOut ? 'Signing out' : 'Sign out'}</Text>
            </Pressable>
            <DeleteAccountButton />
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    gap: Spacing.two,
  },
  close: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
  },
  closeLabel: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  content: {
    padding: Spacing.four,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  companyButton: {
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  companyButtonLabel: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
  },
  section: { marginTop: Spacing.three },
  row: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  privacy: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  signOut: { color: '#B42318', fontSize: 16, lineHeight: 22, fontWeight: '700' },
});
