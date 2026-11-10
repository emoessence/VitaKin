//src/context/AvatarColorContext.tsx
import { buildAvatarColorMap } from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { getFamilyMembers } from "@/services/familyService";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

interface Value {
  colors: Record<string, string>;
  refresh: () => Promise<void>;
}

const AvatarColorContext = createContext<Value>({ colors: {}, refresh: async () => {} });

/** Caregivers only: dependents cannot list the family, and they only ever see themselves. */
export function AvatarColorProvider({ children }: { children: ReactNode }) {
  const { familyContext } = useAuth();
  const familyId = familyContext?.family.familyId;
  const isCaregiver = familyContext?.access.accessRole === "caregiver";
  const [colors, setColors] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    if (!familyId || !isCaregiver) return setColors({});
    try {
      setColors(buildAvatarColorMap(await getFamilyMembers(familyId)));
    } catch {
      // Keep the old colours; Avatar falls back to the hash for anyone missing.
    }
  }, [familyId, isCaregiver]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ colors, refresh }), [colors, refresh]);
  return <AvatarColorContext.Provider value={value}>{children}</AvatarColorContext.Provider>;
}

export const useAvatarColors = () => useContext(AvatarColorContext);