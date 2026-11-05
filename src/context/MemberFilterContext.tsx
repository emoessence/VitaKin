//src/context/MemberFilterContext.tsx
import type { FamilyMember } from "@/types/FamilyMember";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

interface MemberFilterValue {
  /** null = everyone. */
  selectedId: string | null;
  setSelectedId: (memberId: string | null) => void;
}

const MemberFilterContext = createContext<MemberFilterValue | null>(null);

/**
 * One "who am I looking at" choice shared by Home, Medication, Appointment and Health.
 * Mounted in the signed-in layout, so it resets when the user logs out.
 */
export function MemberFilterProvider({ children }: { children: ReactNode }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const value = useMemo(() => ({ selectedId, setSelectedId }), [selectedId]);
  return <MemberFilterContext.Provider value={value}>{children}</MemberFilterContext.Provider>;
}

/**
 * Pass the screen's loaded member list so a selection that no longer exists
 * (member deleted or access removed) is cleared instead of hiding everything.
 * `toggle` is for MemberSelector's onSelect: tapping the selected person again shows everyone.
 */
export function useMemberFilter(members?: FamilyMember[]) {
  const ctx = useContext(MemberFilterContext);
  if (!ctx) throw new Error("useMemberFilter must be used inside <MemberFilterProvider>");
  const { selectedId, setSelectedId } = ctx;

  useEffect(() => {
    if (selectedId && members && members.length > 0 && !members.some((m) => m.memberId === selectedId)) {
      setSelectedId(null);
    }
  }, [selectedId, members, setSelectedId]);

  const toggle = useCallback(
    (memberId: string | null) => setSelectedId(memberId === selectedId ? null : memberId),
    [selectedId, setSelectedId]
  );

  return { selectedId, toggle };
}
