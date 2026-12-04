import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { pagePoints, type MillimetreSize } from '@/lib/page-size';

export async function printHtmlDocument(html: string, page: MillimetreSize): Promise<void> {
  const points = pagePoints(page);
  await Print.printAsync({
    html,
    width: points.width,
    height: points.height,
    margins: { top: 0, left: 0, right: 0, bottom: 0 },
  });
}

export async function shareHtmlDocument(html: string, page: MillimetreSize, filename: string): Promise<void> {
  const points = pagePoints(page);
  const file = await Print.printToFileAsync({
    html,
    width: points.width,
    height: points.height,
    margins: { top: 0, left: 0, right: 0, bottom: 0 },
    base64: Platform.OS === 'android',
  });
  let uri = file.uri;
  if (Platform.OS === 'android') {
    if (!file.base64) {
      throw new Error('Could not prepare the PDF for sharing.');
    }
    const shareable = new File(Paths.cache, filename);
    if (shareable.exists) {
      shareable.delete();
    }
    await shareable.write(file.base64, { encoding: 'base64' });
    uri = shareable.uri;
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: 'Save PDF',
    UTI: 'com.adobe.pdf',
  });
}

export function printWasCancelled(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /cancel/i.test(message);
}
