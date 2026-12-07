import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { accentInk, accentProfile, DEFAULT_ACCENT_ID, type AccentId } from '@/lib/accent';
import { loadAccentId, saveAccentId } from '@/lib/accent-store';

type AccentState = {
  id: AccentId;
  color: string;
  ink: string;
  setAccent: (id: AccentId) => void;
};

const AccentContext = createContext<AccentState>({
  id: DEFAULT_ACCENT_ID,
  color: accentProfile(DEFAULT_ACCENT_ID).color,
  ink: accentInk(accentProfile(DEFAULT_ACCENT_ID).color),
  setAccent: () => {},
});

export function AccentProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<AccentId>(DEFAULT_ACCENT_ID);

  useEffect(() => {
    let active = true;
    void loadAccentId().then((stored) => {
      if (active) {
        setId(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setAccent = useCallback((next: AccentId) => {
    const profile = accentProfile(next);
    setId(profile.id);
    void saveAccentId(profile.id);
  }, []);

  const value = useMemo(() => {
    const profile = accentProfile(id);
    return { id: profile.id, color: profile.color, ink: accentInk(profile.color), setAccent };
  }, [id, setAccent]);

  return <AccentContext.Provider value={value}>{children}</AccentContext.Provider>;
}

export function useAccent(): AccentState {
  return useContext(AccentContext);
}
