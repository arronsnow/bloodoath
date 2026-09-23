import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  onAuthStateChanged,
  signOut as fbSignOut,
  signInWithPopup,
  signInWithCustomToken,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  type User,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { firebaseAuth, functions, firebaseEnabled } from "./firebase";
import { redirectUri, type Provider } from "./oauth";

export type Role = "member" | "officer" | "admin";

interface AuthValue {
  user: User | null;
  role: Role | null;
  loading: boolean;
  isOfficer: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string) => Promise<void>;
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

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onAuthStateChanged(firebaseAuth(), async (u) => {
      setUser(u);
      if (u) {
        const res = await u.getIdTokenResult();
        setRole((res.claims.role as Role) ?? null);
      } else {
        setRole(null);
      }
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

      registerWithEmail: async (email, password) => {
        await createUserWithEmailAndPassword(firebaseAuth(), email, password);
        await refreshRole();
      },

      completeOAuthSignIn: async (provider, code) => {
        const fn = httpsCallable<{ code: string; redirectUri: string }, { token: string }>(
          functions(),
          provider === "discord" ? "discordSignIn" : "battlenetSignIn",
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
