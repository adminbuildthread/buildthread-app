import { collection, deleteDoc, deleteField, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';

import { writeAudit } from '@/lib/audit';
import type { AwaabsProgress } from '@/lib/awaabs';
import { getDb } from '@/lib/firebase';

export async function archiveProject(projectId: string): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId), {
    status: 'archived',
    archivedAt: serverTimestamp(),
  });
  await writeAudit({
    projectId,
    action: 'project_archived',
    summary: 'Project archived. Photos and the audit log were kept.',
  });
}

export async function completeProject(
  projectId: string,
  input: { reason: string | null; endDate?: string },
): Promise<void> {
  const reason = input.reason?.trim() || null;
  await updateDoc(doc(getDb(), 'projects', projectId), {
    status: 'completed',
    completedAt: serverTimestamp(),
    ...(input.endDate ? { endDate: input.endDate } : {}),
    ...(reason ? { completionGapReason: reason } : {}),
  });
  await writeAudit({
    projectId,
    action: reason ? 'project_completed_with_gaps' : 'project_completed',
    summary: reason ? `Completed with photos missing. Reason: ${reason}` : 'Project marked complete.',
    reason,
  });
}

export async function reopenProject(projectId: string): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId), { status: 'active' });
  await writeAudit({
    projectId,
    action: 'project_reopened',
    summary: 'Project reopened. Existing evidence was kept.',
  });
}

export async function saveLocationDetails(
  projectId: string,
  locationId: string,
  input: { name: string; itemCode: string; product: string; batch: string },
): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId, 'locations', locationId), {
    name: input.name,
    itemCode: input.itemCode,
    product: input.product,
    batch: input.batch,
  });
  try {
    await writeAudit({
      projectId,
      action: 'location_updated',
      summary: `Item ${input.itemCode || locationId} updated (${input.name}). Product ${input.product || '—'}, batch ${input.batch || '—'}.`,
      locationId,
    });
  } catch {
    // The item fields are already saved. A rejected audit entry should not undo that.
  }
}

export async function saveAwaabsProgress(projectId: string, progress: AwaabsProgress, summary: string): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId), { awaabsProgress: progress });
  try {
    await writeAudit({
      projectId,
      action: 'awaabs_progress',
      summary,
    });
  } catch {
    // The deadline record is already saved. A missing audit line should not undo it.
  }
}

export async function archiveLocation(projectId: string, locationId: string, name: string): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId, 'locations', locationId), {
    archived: true,
    archivedAt: serverTimestamp(),
  });
  await writeAudit({
    projectId,
    action: 'location_archived',
    summary: `${name} archived. Its photos were kept.`,
    locationId,
  });
}

export async function restoreLocation(projectId: string, locationId: string, name: string): Promise<void> {
  await updateDoc(doc(getDb(), 'projects', projectId, 'locations', locationId), {
    archived: false,
    archivedAt: deleteField(),
  });
  await writeAudit({
    projectId,
    action: 'location_restored',
    summary: `${name} restored.`,
    locationId,
  });
}

async function deleteStoredLocationFiles(path: string): Promise<void> {
  const { deleteObject } = await import('firebase/storage');
  const { getProjectStorage, listAll, ref } = await import('@/lib/firebase-storage');
  const listed = await listAll(ref(getProjectStorage(), path));
  await Promise.all(listed.items.map((item) => deleteObject(item)));
  await Promise.all(listed.prefixes.map((prefix) => deleteStoredLocationFiles(prefix.fullPath)));
}

export async function deleteLocationCompletely(projectId: string, locationId: string, name: string): Promise<void> {
  const { requireUserId } = await import('@/lib/firebase-auth');
  const userId = requireUserId();
  const database = getDb();
  const evidence = await getDocs(
    query(collection(database, 'projects', projectId, 'evidence'), where('locationId', '==', locationId)),
  );
  await Promise.all(evidence.docs.map((item) => deleteDoc(item.ref)));
  await deleteDoc(doc(database, 'projects', projectId, 'locations', locationId));
  try {
    await deleteStoredLocationFiles(`users/${userId}/projects/${projectId}/locations/${locationId}`);
  } catch {
    // The Firestore record is already gone. A storage rule can be deployed after this build.
  }
  await writeAudit({
    projectId,
    action: 'location_deleted',
    summary: `${name} deleted. Its details cannot be recovered.`,
    locationId,
  });
  const { getQueuedPhotos, removeQueuedPhoto } = await import('@/utils/offlineQueue');
  const queued = await getQueuedPhotos(projectId);
  await Promise.all(queued.filter((item) => item.locationId === locationId).map((item) => removeQueuedPhoto(item.id)));
  const { cancelStageReminder } = await import('@/utils/reminders');
  await Promise.all(
    (['during', 'after'] as const).map((stage) => cancelStageReminder(projectId, locationId, stage)),
  );
}
