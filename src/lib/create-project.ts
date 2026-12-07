import { collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';

import { getDb } from '@/lib/firebase';
import { newProjectRecord, type ProjectWrite } from '@/lib/job-types';

/**
 * New projects are compliance jobs: GPS and a timestamp on each photo.
 * Quick Log stays available for projects that were already saved that way.
 * The Compliance / Quick Log choice is no longer on the create screen.
 *
 * The caller supplies the id. A second press writes this same document
 * instead of inserting another project.
 */
export function newProjectId(): string {
  return doc(collection(getDb(), 'projects')).id;
}

export function saveNewProject(project: ProjectWrite, userId: string, projectId = newProjectId()) {
  const projectRef = doc(getDb(), 'projects', projectId);
  return setDoc(projectRef, {
    ...newProjectRecord(project, userId),
    createdAt: serverTimestamp(),
  }).then(() => projectRef);
}
