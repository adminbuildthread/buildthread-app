import AsyncStorage from '@react-native-async-storage/async-storage';

import { accentProfile, DEFAULT_ACCENT_ID, type AccentId } from '@/lib/accent';

const KEY = '@buildthread_colour_profile';

export async function loadAccentId(): Promise<AccentId> {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    return accentProfile(stored).id;
  } catch {
    return DEFAULT_ACCENT_ID;
  }
}

export async function saveAccentId(id: AccentId): Promise<void> {
  await AsyncStorage.setItem(KEY, accentProfile(id).id);
}
