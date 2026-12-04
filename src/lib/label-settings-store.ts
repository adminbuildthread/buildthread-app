import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeLabelSettings, type LabelSettings } from '@/lib/label-settings';

const KEY = '@buildthread_label_settings';

export async function loadLabelSettings(): Promise<LabelSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return normalizeLabelSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeLabelSettings(null);
  }
}

export async function saveLabelSettings(settings: LabelSettings): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(normalizeLabelSettings(settings)));
}
