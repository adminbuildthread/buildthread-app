import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeReportSettings, userDefaultReportSettings, type ReportSettings } from '@/lib/report-settings';

const USER_KEY = '@buildthread_report_settings';

function projectKey(projectId: string): string {
  return `@buildthread_report_settings_${projectId}`;
}

export async function loadReportSettings(projectId: string): Promise<ReportSettings> {
  try {
    const projectRaw = await AsyncStorage.getItem(projectKey(projectId));
    if (projectRaw) {
      return normalizeReportSettings(JSON.parse(projectRaw));
    }
    const userRaw = await AsyncStorage.getItem(USER_KEY);
    if (userRaw) {
      return normalizeReportSettings(JSON.parse(userRaw));
    }
  } catch {
    // Use the built-in defaults when storage is unavailable.
  }
  return normalizeReportSettings(null);
}

export async function saveReportSettings(projectId: string, settings: ReportSettings): Promise<void> {
  const normalized = normalizeReportSettings(settings);
  await AsyncStorage.setItem(projectKey(projectId), JSON.stringify(normalized));
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(userDefaultReportSettings(normalized)));
}
