import { addDoc, collection, serverTimestamp } from 'firebase/firestore';

import { getDb } from '@/lib/firebase';
import { newProjectRecord, type ProjectWrite } from '@/lib/job-types';

/**
 * New projects are compliance jobs: GPS and a timestamp on each photo.
 * Quick Log stays available for projects that were already saved that way.
 * The Compliance / Quick Log choice is no longer on the create screen.
 */
export function saveNewProject(project: ProjectWrite, userId: string) {
  return addDoc(collection(getDb(), 'projects'), {
    ...newProjectRecord(project, userId),
    createdAt: serverTimestamp(),
  });
}
