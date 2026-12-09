import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, testConnection } from '../firebase';
import { UserAccount } from '../types/models';
import { resolveOrClaimUserProfile } from '../services/artMomentService';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserAccount | null;
  authReady: boolean;
  authError: string | null;
  unauthorizedEmail: string | null;
  suspendedAccount: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  reloadVerificationStatus: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);
  const [suspendedAccount, setSuspendedAccount] = useState(false);

  const loadProfile = async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setUnauthorizedEmail(null);
      setSuspendedAccount(false);
      return;
    }

    const resolved = await resolveOrClaimUserProfile();
    if (!resolved) {
      setProfile(null);
      setUnauthorizedEmail(user.email || 'غير معروف');
      setSuspendedAccount(false);
      return;
    }

    if (resolved.status === 'suspended') {
      setProfile(null);
      setUnauthorizedEmail(null);
      setSuspendedAccount(true);
      return;
    }

    setUnauthorizedEmail(null);
    setSuspendedAccount(false);
    setProfile(resolved);
  };

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      setFirebaseUser(user);
      try {
        await loadProfile(user);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'تعذر تحميل ملف المستخدم.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.';
      setAuthError(msg);
      throw err;
    }
  };

  const signInWithEmail = async (emailInput: string, password: string) => {
    setAuthError(null);
    const cleaned = emailInput.trim().toLowerCase();
    if (!cleaned.includes('@')) {
      const msg = 'يرجى إدخال البريد الإلكتروني المسجل بالكامل لتسجيل الدخول.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      await signInWithEmailAndPassword(auth, cleaned, password);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      let msg = 'فشل تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.';
      if (code === 'auth/operation-not-allowed') {
        msg =
          'مزود الدخول بالبريد وكلمة المرور غير مفعل بعد في Firebase Console. يمكنك الدخول عبر Google أو تفعيل Email/Password من لوحة Firebase.';
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        msg = 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
      } else if (code === 'auth/too-many-requests') {
        msg = 'تم تجاوز عدد المحاولات المسموح. يرجى الانتظار قليلاً ثم المحاولة.';
      }
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const resetPassword = async (emailInput: string) => {
    setAuthError(null);
    const cleaned = emailInput.trim().toLowerCase();
    if (!cleaned.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح لاستعادة كلمة المرور.');
    }
    await sendPasswordResetEmail(auth, cleaned);
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const reloadVerificationStatus = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser({ ...auth.currentUser } as User);
      await loadProfile(auth.currentUser);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setUnauthorizedEmail(null);
    setSuspendedAccount(false);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await loadProfile(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        authError,
        unauthorizedEmail,
        suspendedAccount,
        signInWithGoogle,
        signInWithEmail,
        resetPassword,
        resendVerification,
        reloadVerificationStatus,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
