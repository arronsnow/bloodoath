import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  onAuthStateChanged,
  signOut as fbSignOut,
  signInWithPopup,
  signInWithCustomToken,
  updateProfile,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  type User,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { firebaseAuth, functions, firebaseEnabled } from "./firebase";
import { announceAuthChange } from "./authPresence";
import { redirectUri, type Provider } from "./oauth";

export type Role = "applicant" | "member" | "officer" | "admin";

interface AuthValue {
  user: User | null;
  role: Role | null;
  loading: boolean;
  isOfficer: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  /** Completes a Discord/Battle.net round trip using the code from the callback. */
  completeOAuthSignIn: (provider: Provider, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(firebaseEnabled);
  // Only ever provision a given uid once per session.
  const provisioned = useRef<string | null>(null);

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onAuthStateChanged(firebaseAuth(), async (u) => {
      setUser(u);
      // The header works off a peek at IndexedDB rather than the SDK, so it
      // has no way of noticing this on its own.
      announceAuthChange();
      if (!u) {
        setRole(null);
        provisioned.current = null;
        setLoading(false);
        return;
      }

      let claims = (await u.getIdTokenResult()).claims;

      // Google and email/password never pass through a Cloud Function, so the
      // first time we see one they have no role claim and no member doc.
      if (!claims.role && provisioned.current !== u.uid) {
        provisioned.current = u.uid;
        try {
          await httpsCallable(functions(), "ensureMember")({});
          claims = (await u.getIdTokenResult(true)).claims;
        } catch (e) {
          console.error("ensureMember failed", e);
        }
      }

      setRole((claims.role as Role) ?? null);
      setLoading(false);
    });
  }, []);

  const value = useMemo<AuthValue>(() => {
    const refreshRole = async () => {
      const u = firebaseAuth().currentUser;
      if (!u) return;
      const res = await u.getIdTokenResult(true);
      setRole((res.claims.role as Role) ?? null);
    };

    return {
      user,
      role,
      loading,
      isOfficer: role === "officer" || role === "admin",
      isAdmin: role === "admin",

      signInWithGoogle: async () => {
        await signInWithPopup(firebaseAuth(), new GoogleAuthProvider());
        await refreshRole();
      },

      signInWithEmail: async (email, password) => {
        await signInWithEmailAndPassword(firebaseAuth(), email, password);
        await refreshRole();
      },

      registerWithEmail: async (email, password, displayName) => {
        const cred = await createUserWithEmailAndPassword(firebaseAuth(), email, password);
        // Set before ensureMember runs, so the member doc is created with the
        // chosen name rather than the email address.
        await updateProfile(cred.user, { displayName });
        await refreshRole();
      },

      completeOAuthSignIn: async (provider, code) => {
        const fn = httpsCallable<{ code: string; redirectUri: string }, { token: string }>(
          functions(),
          { discord: "discordSignIn", battlenet: "battlenetSignIn", twitch: "twitchSignIn" }[provider],
        );
        const { data } = await fn({ code, redirectUri: redirectUri() });
        await signInWithCustomToken(firebaseAuth(), data.token);
        await refreshRole();
      },

      signOut: async () => {
        await fbSignOut(firebaseAuth());
      },

      refreshRole,
    };
  }, [user, role, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
