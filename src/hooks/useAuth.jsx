import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, signInWithCustomToken, signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [claims, setClaims] = useState(null);
  const [isBandAuthenticated, setIsBandAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [expiredReason, setExpiredReason] = useState(null);
  const expiryTimerRef = useRef(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const evaluateUser = useCallback(async (firebaseUser) => {
    clearExpiryTimer();

    if (!firebaseUser) {
      setUser(null);
      setClaims(null);
      setIsBandAuthenticated(false);
      setIsLoading(false);
      return;
    }

    try {
      const tokenResult = await firebaseUser.getIdTokenResult(false);
      const tokenClaims = tokenResult.claims || {};
      const expiresAt = typeof tokenClaims.accessExpiresAt === 'number'
        ? tokenClaims.accessExpiresAt
        : null;
      const now = Date.now();

      // If this session has a hard expiry claim and it already passed, sign out.
      if (expiresAt !== null && expiresAt <= now) {
        const wasBand = Boolean(tokenClaims.bandAccess);
        await signOut(auth);
        setUser(null);
        setClaims(null);
        setIsBandAuthenticated(false);
        if (wasBand) {
          setExpiredReason('Your 3-day device access has expired. Please enter the band token again.');
        }
        setIsLoading(false);
        return;
      }

      setUser(firebaseUser);
      setClaims(tokenClaims);
      setIsBandAuthenticated(
        tokenClaims.bandAccess === true && (expiresAt === null || expiresAt > now)
      );
      setIsLoading(false);

      // Schedule auto-lock when the session hits its expiry timestamp.
      if (expiresAt !== null) {
        const remainingMs = expiresAt - now;
        const MAX_TIMEOUT_MS = 2147483647; // ~24.8 days
        if (remainingMs > 0 && remainingMs <= MAX_TIMEOUT_MS) {
          expiryTimerRef.current = setTimeout(async () => {
            const wasBand = Boolean(tokenClaims.bandAccess);
            await signOut(auth);
            setIsBandAuthenticated(false);
            if (wasBand) {
              setExpiredReason('Your 3-day device access has expired. Please enter the band token again.');
            }
          }, remainingMs);
        }
      }
    } catch (err) {
      console.error('Failed to verify auth token claims:', err);
      setUser(null);
      setClaims(null);
      setIsBandAuthenticated(false);
      setIsLoading(false);
    }
  }, [clearExpiryTimer]);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, (firebaseUser) => {
      evaluateUser(firebaseUser);
    });
    return () => {
      clearExpiryTimer();
      unsubscribe();
    };
  }, [evaluateUser, clearExpiryTimer]);

  // Re-check expiration when device wakes up or tab regains focus.
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && auth.currentUser) {
        evaluateUser(auth.currentUser);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [evaluateUser]);

  const signInWithToken = useCallback(async (token) => {
    const trimmed = (token || '').trim();
    if (!trimmed) {
      throw new Error('Please enter the access token.');
    }

    const response = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: trimmed }),
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await response.json().catch(() => ({})) : {};

    if (!response.ok) {
      if (data.error) {
        throw new Error(data.error);
      }
      if (response.status === 404) {
        throw new Error('Auth API (/api/auth/verify) not found. Use "vercel dev" locally or check your Vercel deployment.');
      }
      throw new Error(`Authentication server error (HTTP ${response.status}).`);
    }

    if (!isJson || !data.customToken) {
      throw new Error('Auth API did not return a valid session token. Use "vercel dev" locally instead of "npm run dev".');
    }

    setExpiredReason(null);
    const credential = await signInWithCustomToken(auth, data.customToken);
    // Ensure fresh claims are loaded right away.
    const tokenResult = await credential.user.getIdTokenResult(true);
    const tokenClaims = tokenResult.claims || {};
    setUser(credential.user);
    setClaims(tokenClaims);
    setIsBandAuthenticated(
      tokenClaims.bandAccess === true &&
      typeof tokenClaims.accessExpiresAt === 'number' &&
      tokenClaims.accessExpiresAt > Date.now()
    );
    return data;
  }, []);

  const signOutUser = useCallback(async () => {
    clearExpiryTimer();
    setExpiredReason(null);
    setIsBandAuthenticated(false);
    await signOut(auth);
  }, [clearExpiryTimer]);

  const isCrewAuthenticatedFor = useCallback((crewToken) => {
    return Boolean(
      user &&
      claims?.crewAccess === true &&
      claims?.crewToken === crewToken &&
      typeof claims?.accessExpiresAt === 'number' &&
      claims.accessExpiresAt > Date.now()
    );
  }, [user, claims]);

  const expiresAt = isBandAuthenticated ? claims?.accessExpiresAt ?? null : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        claims,
        isLoading,
        isBandAuthenticated,
        isCrewAuthenticatedFor,
        expiresAt,
        expiredReason,
        signInWithToken,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
