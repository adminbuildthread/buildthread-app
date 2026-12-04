import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LocationLinkTarget } from '@/lib/location-links';

const KEY = '@buildthread_pending_location_link';

let memory: LocationLinkTarget | null = null;

export function rememberPendingLocationLink(target: LocationLinkTarget): void {
  memory = target;
  void AsyncStorage.setItem(KEY, JSON.stringify(target));
}

export async function consumePendingLocationLink(): Promise<LocationLinkTarget | null> {
  const current = memory;
  memory = null;
  if (current) {
    void AsyncStorage.removeItem(KEY);
    return current;
  }
  const raw = await AsyncStorage.getItem(KEY);
  await AsyncStorage.removeItem(KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocationLinkTarget>;
    if (typeof parsed.projectId === 'string' && typeof parsed.locationId === 'string' && parsed.projectId && parsed.locationId) {
      return { projectId: parsed.projectId, locationId: parsed.locationId };
    }
  } catch {
    return null;
  }
  return null;
}
