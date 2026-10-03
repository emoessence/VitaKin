import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getUserProfile, logoutUser, subscribeToAuthState } from "@/services/authService";
import { FamilyContext as FamilyContextData, getFamilyContext } from "@/services/familyService";
import type { User } from "@/types/User";

export type { FamilyContextData };

type Status = "loading" | "signedOut" | "signedIn" | "error";

interface AuthContextValue {
  status: Status;
  user: User | null;
  /** null = no family yet. ownMember null = setup was interrupted. */
  familyContext: FamilyContextData | null;
  /** True when the user must finish family / own-profile setup. */
  needsSetup: boolean;
  loadError: string | null;
  /** Name typed on Sign Up. User documents have no name field, so it is carried to profile setup in memory. */
  pendingName: string | null;
  setPendingName: (name: string | null) => void;
  refreshUser: () => Promise<void>;
  refreshFamily: () => Promise<void>;
  retry: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * registerUser creates the Firebase account first, so the auth listener can fire
 * before the profile document exists. Retry briefly instead of failing.
 */
async function fetchProfileWithRetry(userId: string): Promise<User | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const profile = await getUserProfile(userId);
    if (profile) return profile;
    await wait(400);
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [familyContext, setFamilyContext] = useState<FamilyContextData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);

  const currentUserId = useRef<string | null>(null);
  const loadToken = useRef(0); // ignores results from superseded loads

  const load = useCallback(async (userId: string) => {
    const token = ++loadToken.current;
    setStatus("loading");
    try {
      const profile = await fetchProfileWithRetry(userId);
      if (!profile) throw new Error("profile-missing");
      const ctx = await getFamilyContext(userId);
      if (token !== loadToken.current) return;
      setUser(profile);
      setFamilyContext(ctx);
      setLoadError(null);
      setStatus("signedIn");
    } catch {
      if (token !== loadToken.current) return;
      setLoadError("We could not load your account. Check your connection and try again.");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((firebaseUser) => {
      if (!firebaseUser) {
        loadToken.current++;
        currentUserId.current = null;
        setUser(null);
        setFamilyContext(null);
        setLoadError(null);
        setPendingName(null);
        setStatus("signedOut");
        return;
      }
      currentUserId.current = firebaseUser.uid;
      void load(firebaseUser.uid);
    });
    return unsubscribe;
  }, [load]);

  const refreshUser = useCallback(async () => {
    if (!currentUserId.current) return;
    setUser(await getUserProfile(currentUserId.current));
  }, []);

  const refreshFamily = useCallback(async () => {
    if (!currentUserId.current) return;
    setFamilyContext(await getFamilyContext(currentUserId.current));
  }, []);

  const retry = useCallback(async () => {
    if (currentUserId.current) await load(currentUserId.current);
  }, [load]);

  const signOut = useCallback(async () => {
    await logoutUser();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      familyContext,
      needsSetup: status === "signedIn" && (!familyContext || !familyContext.ownMember),
      loadError,
      pendingName,
      setPendingName,
      refreshUser,
      refreshFamily,
      retry,
      signOut,
    }),
    [status, user, familyContext, loadError, pendingName, refreshUser, refreshFamily, retry, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
