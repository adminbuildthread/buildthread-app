import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type EmbedImageOptions = {
  maxEdge: number;
  compress: number;
  format?: 'jpeg' | 'png';
};

function cacheDirectory(): Directory {
  const directory = new Directory(Paths.cache, 'buildthread-print');
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

function removeQuietly(uri: string | undefined): void {
  if (!uri) {
    return;
  }
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Leaving a cache file behind is safer than failing the PDF.
  }
}

/** Downscale a photo before it is embedded in a PDF so large jobs stay in memory. */
export async function embedImage(uri: string, options: EmbedImageOptions): Promise<string | null> {
  const source = uri.trim();
  if (!source) {
    return null;
  }
  if (source.startsWith('data:image/')) {
    return source;
  }

  let downloaded: string | undefined;
  let savedUri: string | undefined;
  try {
    let localUri = source;
    if (/^https?:\/\//i.test(source)) {
      const destination = new File(cacheDirectory(), `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const file = await File.downloadFileAsync(source, destination);
      downloaded = file.uri;
      localUri = file.uri;
    }
    const format = options.format === 'png' ? SaveFormat.PNG : SaveFormat.JPEG;
    const context = ImageManipulator.manipulate(localUri, {
      maxWidth: options.maxEdge,
      maxHeight: options.maxEdge,
    });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: options.format === 'png' ? 1 : options.compress,
      format,
      base64: true,
    });
    savedUri = saved.uri;
    if (!saved.base64) {
      return null;
    }
    const mime = format === SaveFormat.PNG ? 'image/png' : 'image/jpeg';
    return `data:${mime};base64,${saved.base64}`;
  } catch {
    return null;
  } finally {
    removeQuietly(downloaded);
    removeQuietly(savedUri);
  }
}
