import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getProjectAuth, onAuthStateChanged } from '@/lib/firebase-auth';
import type { JobTypeDefinition, JobTypeId } from '@/lib/job-types';
import {
  EMPTY_JOB_TYPE_VISIBILITY,
  jobTypesForPicker,
  sameJobTypeVisibility,
  withJobTypeShown,
  type JobTypeVisibilityPreference,
} from '@/lib/job-type-visibility';
import { loadJobTypeVisibility, saveJobTypeVisibility } from '@/lib/job-type-visibility-store';

export function useJobTypeVisibility(): {
  preference: JobTypeVisibilityPreference;
  jobTypes: JobTypeDefinition[];
  setJobTypeShown: (id: JobTypeId, shown: boolean) => void;
  reload: () => void;
} {
  const [preference, setPreference] = useState<JobTypeVisibilityPreference>(EMPTY_JOB_TYPE_VISIBILITY);
  const preferenceRef = useRef(preference);
  preferenceRef.current = preference;
  const request = useRef(0);
  const uidRef = useRef<string | null | undefined>(undefined);

  const applyLoaded = useCallback((next: JobTypeVisibilityPreference, token: number) => {
    if (token !== request.current) {
      return;
    }
    setPreference((current) => {
      if (current.updatedAt > next.updatedAt || sameJobTypeVisibility(current, next)) {
        return current;
      }
      return next;
    });
  }, []);

  const reload = useCallback(() => {
    const token = ++request.current;
    void loadJobTypeVisibility()
      .then((next) => applyLoaded(next, token))
      .catch(() => {
        // The picker keeps the copy already on screen.
      });
  }, [applyLoaded]);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    try {
      unsubscribe = onAuthStateChanged(getProjectAuth(), (user) => {
        if (!active) {
          return;
        }
        const uid = user?.uid ?? null;
        const switched = uidRef.current !== undefined && uidRef.current !== uid;
        uidRef.current = uid;
        if (switched) {
          preferenceRef.current = EMPTY_JOB_TYPE_VISIBILITY;
          setPreference(EMPTY_JOB_TYPE_VISIBILITY);
        }
        const token = ++request.current;
        void loadJobTypeVisibility()
          .then((next) => {
            if (active) {
              applyLoaded(next, token);
            }
          })
          .catch(() => {
            // Stay on the phone copy, or every job type when nothing is stored.
          });
      });
    } catch {
      // Firebase is not configured. Every job type stays on the list.
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyLoaded]);

  const setJobTypeShown = useCallback((id: JobTypeId, shown: boolean) => {
    const next = withJobTypeShown(preferenceRef.current, id, shown, Date.now());
    if (next === preferenceRef.current) {
      return;
    }
    preferenceRef.current = next;
    setPreference(next);
    void saveJobTypeVisibility(next)
      .then((stored) => {
        if (stored.updatedAt <= preferenceRef.current.updatedAt) {
          return;
        }
        preferenceRef.current = stored;
        setPreference(stored);
      })
      .catch(() => {
        // The phone copy already changed. The next load tries the account again.
      });
  }, []);

  const jobTypes = useMemo(() => jobTypesForPicker(preference), [preference]);

  return { preference, jobTypes, setJobTypeShown, reload };
}
