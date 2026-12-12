import React, { createContext, useContext, useEffect, useState } from 'react';
import { UserAccount } from '../types/models';
import {
  apiRequest,
  getAuthToken,
  notifyStudioChanged,
  setAuthToken,
  setUnauthorizedHandler,
} from '../utils/apiClient';
import { isValidUsername, normalizeUsername } from '../utils/cryptoHelpers';

export interface BootstrapAdminInput {
  fullName: string;
  username: string;
  phone: string;
  password: string;
}

interface AuthContextValue {
  profile: UserAccount | null;
  authReady: boolean;
  needsSetup: boolean;
  setupError: string | null;
  authError: string | null;
  suspendedAccount: boolean;
  bootstrapAdmin: (input: BootstrapAdminInput) => Promise<void>;
  signInWithCredentials: (identifier: string, password: string) => Promise<void>;
  updateMyProfile: (fullName: string, phone: string) => Promise<void>;
  changeMyPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  retrySetupCheck: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [suspendedAccount, setSuspendedAccount] = useState(false);

  const checkBootstrapStatus = async () => {
    try {
      const status = await apiRequest<{ needsSetup: boolean; hasAdmins: boolean }>(
        '/api/auth/bootstrap-status',
        { method: 'GET', skipAuth: true }
      );
      setNeedsSetup(Boolean(status.needsSetup));
      setSetupError(null);
    } catch (err) {
      setNeedsSetup(false);
      setSetupError(err instanceof Error ? err.message : 'تعذر الاتصال بخادم النظام.');
    } finally {
      setAuthReady(true);
    }
  };

  useEffect(() => {
    setUnauthorizedHandler((suspended) => {
      setAuthToken(null);
      setProfile(null);
      if (suspended) {
        setSuspendedAccount(true);
      }
    });
    void checkBootstrapStatus();
    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  const bootstrapAdmin = async (input: BootstrapAdminInput) => {
    setAuthError(null);
    setSuspendedAccount(false);
    const cleanedUsername = normalizeUsername(input.username);
    if (!isValidUsername(cleanedUsername)) {
      const msg =
        'يجب أن يتكون اسم المستخدم من أحرف إنجليزية وأرقام أو (_) أو (-) فقط (3 أحرف على الأقل بدون مسافات).';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>(
        '/api/auth/bootstrap-admin',
        {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            fullName: input.fullName,
            username: cleanedUsername,
            phone: input.phone,
            password: input.password,
          }),
        }
      );
      setAuthToken(res.token);
      setProfile(res.user);
      setNeedsSetup(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إعداد حساب المدير الأول.';
      setAuthError(msg);
      await checkBootstrapStatus();
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const signInWithCredentials = async (identifierInput: string, password: string) => {
    setAuthError(null);
    setSuspendedAccount(false);
    const cleaned = normalizeUsername(identifierInput);
    if (!cleaned || !password) {
      const msg = 'يرجى إدخال اسم المستخدم وكلمة المرور.';
      setAuthError(msg);
      throw new Error(msg);
    }
    if (!cleaned.includes('@') && !isValidUsername(cleaned)) {
      const msg =
        'اسم المستخدم غير صالح. يرجى إدخال اسم المستخدم بالإنجليزية (3 أحرف على الأقل) بدون مسافات.';
      setAuthError(msg);
      throw new Error(msg);
    }

    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          username: cleaned,
          password,
        }),
      });
      setAuthToken(res.token);
      setProfile(res.user);
      setNeedsSetup(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل تسجيل الدخول.';
      if (msg.includes('إيقاف هذا الحساب')) {
        setSuspendedAccount(true);
      }
      setAuthError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const updateMyProfile = async (fullName: string, phone: string) => {
    const res = await apiRequest<{ user: UserAccount }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, phone }),
    });
    setProfile(res.user);
    notifyStudioChanged();
  };

  const changeMyPassword = async (currentPassword: string, newPassword: string) => {
    if (!getAuthToken()) {
      throw new Error('يجب تسجيل الدخول أولاً.');
    }
    if (!currentPassword) {
      throw new Error('يرجى إدخال كلمة المرور الحالية.');
    }
    if (newPassword.length < 6) {
      throw new Error('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.');
    }
    const res = await apiRequest<{ ok: boolean; token: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.token) {
      setAuthToken(res.token);
    }
  };

  const logout = async () => {
    setAuthToken(null);
    setProfile(null);
    setAuthError(null);
    setSuspendedAccount(false);
    await checkBootstrapStatus();
  };

  const refreshProfile = async () => {
    if (!getAuthToken()) return;
    const res = await apiRequest<{ user: UserAccount }>('/api/auth/me', { method: 'GET' });
    setProfile(res.user);
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        authReady,
        needsSetup,
        setupError,
        authError,
        suspendedAccount,
        bootstrapAdmin,
        signInWithCredentials,
        updateMyProfile,
        changeMyPassword,
        logout,
        refreshProfile,
        retrySetupCheck: checkBootstrapStatus,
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
