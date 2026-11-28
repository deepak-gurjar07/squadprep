import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import {
  DEFAULT_LOCAL_USER_ID,
  getLocalProfile,
  saveLocalProfile,
  type LocalProfile,
} from '@/lib/offline/db';
import type { ExamType } from '@/types/exam';

export interface LocalAuthUser {
  id: string;
  email: string;
  user_metadata: {
    full_name: string;
  };
  created_at: string;
}

export interface LocalSession {
  user: LocalAuthUser;
}

interface AuthContextType {
  session: LocalSession | null;
  user: LocalAuthUser | null;
  profile: LocalProfile | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName?: string, referredBy?: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (password: string) => Promise<{ error: Error | null }>;
  updateLocalProfile: (patch: Partial<Pick<LocalProfile, 'full_name' | 'target_exam'>>) => Promise<LocalProfile>;
  isAdmin: boolean;
  targetExam: string | null | undefined;
  setTargetExamPreference: (exam: string | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function toLocalUser(profile: LocalProfile): LocalAuthUser {
  return {
    id: profile.id || DEFAULT_LOCAL_USER_ID,
    email: 'local@offline.squadprep',
    user_metadata: {
      full_name: profile.full_name || 'Aspirant',
    },
    created_at: profile.created_at,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    try {
      const p = await getLocalProfile();
      setProfile(p);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    const onRestored = () => {
      void loadProfile();
    };
    window.addEventListener('squadprep:data-restored', onRestored);
    return () => window.removeEventListener('squadprep:data-restored', onRestored);
  }, [loadProfile]);

  const updateLocalProfile = useCallback(
    async (patch: Partial<Pick<LocalProfile, 'full_name' | 'target_exam'>>) => {
      const updated = await saveLocalProfile(patch);
      setProfile(updated);
      return updated;
    },
    [],
  );

  const setTargetExamPreference = useCallback(
    (exam: string | null) => {
      const validExam =
        exam === 'CDS' || exam === 'NDA' || exam === 'AFCAT' || exam === 'CAPF'
          ? (exam as ExamType)
          : null;
      void updateLocalProfile({ target_exam: validExam });
    },
    [updateLocalProfile],
  );

  const user = profile ? toLocalUser(profile) : null;
  const session = user ? { user } : null;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        loading,
        signUp: async () => ({ error: null }),
        signIn: async () => ({ error: null }),
        signOut: async () => {},
        resetPassword: async () => ({ error: null }),
        updatePassword: async () => ({ error: null }),
        updateLocalProfile,
        isAdmin: false,
        targetExam: profile ? profile.target_exam : undefined,
        setTargetExamPreference,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
