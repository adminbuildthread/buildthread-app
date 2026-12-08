import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export async function pickCoverPhoto(): Promise<{ uri: string; base64: string } | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Photo access needed', 'Allow photo library access to add a cover photo.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    allowsEditing: true,
    aspect: [4, 3],
    base64: true,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset?.base64 || !asset.uri) {
    return null;
  }
  return { uri: asset.uri, base64: asset.base64 };
}

export async function uploadCoverPhoto(projectId: string, imageBase64: string): Promise<void> {
  const { decodeBase64, uploadJpeg } = await import('@/lib/upload-jpeg');
  const bytes = decodeBase64(imageBase64);
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error('The selected photo could not be read as an image.');
  }
  const [{ deleteObject, ref, getDownloadURL, getProjectStorage }, { requireIdToken, requireUserId }, { doc, updateDoc }, { getDb }] =
    await Promise.all([
      import('@/lib/firebase-storage'),
      import('@/lib/firebase-auth'),
      import('@/lib/firestore'),
      import('@/lib/firebase'),
    ]);
  const objectPath = `users/${requireUserId()}/projects/${projectId}/cover.jpg`;
  const storageRef = ref(getProjectStorage(), objectPath);
  try {
    await deleteObject(storageRef);
  } catch {
    // The first cover has nothing to replace.
  }
  await uploadJpeg(storageRef.bucket, objectPath, bytes, await requireIdToken());
  const coverPhotoUrl = await getDownloadURL(storageRef);
  await updateDoc(doc(getDb(), 'projects', projectId), { coverPhotoUrl, coverPhotoPath: objectPath });
}
