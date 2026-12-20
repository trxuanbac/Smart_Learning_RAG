import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { authApi } from "../api/authApi";
import { demoAuthApi } from "../api/demoAuthApi";
import { ApiError } from "../api/http";
import type { AccessToken, User, UserRole } from "../types/domain";
import { tokenStore } from "../utils/tokenStore";
interface AuthState {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  loginGoogle: (
    credential: string,
    nonce: string,
    password?: string,
  ) => Promise<User>;
  loginDemo?: (role: UserRole) => Promise<User>;
  logout: () => Promise<void>;
  logoutAfterPasswordChange: () => void;
  /** Revoke every session of this account (all devices), then sign out here. */
  logoutEverywhere: () => Promise<void>;
  sessionNotice: SessionNotice;
  refreshUser: () => Promise<User>;
}
export type SessionNotice = "password-changed" | "signed-out-everywhere" | null;
const AuthContext = createContext<AuthState | null>(null);
interface LoginAttempt {
  generation: number;
  token: string | null;
}
function canceledLogin() {
  return new DOMException("Yêu cầu đăng nhập đã bị hủy.", "AbortError");
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<SessionNotice>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const pendingLogin = useRef<LoginAttempt | null>(null);
  function ownsGeneration(requestedGeneration: number) {
    return mounted.current && generation.current === requestedGeneration;
  }
  function invalidateAttempts() {
    pendingLogin.current = null;
    return ++generation.current;
  }
  useEffect(() => {
    mounted.current = true;
    let active = true;
    const startupGeneration = generation.current;
    const startupToken = tokenStore.get();
    if (startupToken)
      void authApi
        .me()
        .then((user) => {
          if (
            active &&
            ownsGeneration(startupGeneration) &&
            tokenStore.get() === startupToken
          )
            setCurrentUser(user);
        })
        .catch(() => {
          if (
            active &&
            ownsGeneration(startupGeneration) &&
            tokenStore.get() === startupToken
          )
            tokenStore.clear();
        })
        .finally(() => {
          if (active && ownsGeneration(startupGeneration)) setLoading(false);
        });
    else setLoading(false);
    const expire = () => {
      // A 401 for the previous session can arrive while new credentials are
      // pending. Only an attempt that has issued its own JWT can expire here.
      if (!pendingLogin.current || pendingLogin.current.token !== null)
        invalidateAttempts();
      tokenStore.clear();
      setCurrentUser(null);
      setLoading(false);
      setSessionNotice(null);
    };
    window.addEventListener("auth:expired", expire);
    return () => {
      active = false;
      mounted.current = false;
      invalidateAttempts();
      window.removeEventListener("auth:expired", expire);
    };
  }, []);
  function login(email: string, password: string): Promise<User> {
    return signIn(() => authApi.login(email, password));
  }
  function loginGoogle(
    credential: string,
    nonce: string,
    password?: string,
  ): Promise<User> {
    return signIn(() => authApi.googleLogin(credential, nonce, password));
  }
  function loginDemo(role: UserRole): Promise<User> {
    return signIn(() => demoAuthApi.login(role));
  }
  async function signIn(
    requestToken: () => Promise<AccessToken>,
  ): Promise<User> {
    if (!mounted.current) throw canceledLogin();
    const attempt: LoginAttempt = {
      generation: invalidateAttempts(),
      token: null,
    };
    pendingLogin.current = attempt;
    setLoading(false);
    try {
      const result = await requestToken();
      if (!ownsGeneration(attempt.generation)) throw canceledLogin();
      attempt.token = result.access_token;
      tokenStore.set(attempt.token);
      const user = await authApi.me();
      if (
        !ownsGeneration(attempt.generation) ||
        tokenStore.get() !== attempt.token
      )
        throw canceledLogin();
      setCurrentUser(user);
      setSessionNotice(null);
      return user;
    } catch (error) {
      if (!ownsGeneration(attempt.generation)) throw canceledLogin();
      if (attempt.token !== null && tokenStore.get() === attempt.token)
        clearSession();
      throw error;
    } finally {
      if (pendingLogin.current === attempt) pendingLogin.current = null;
    }
  }
  async function refreshUser(): Promise<User> {
    const requestedGeneration = generation.current;
    const requestedToken = tokenStore.get();
    const user = await authApi.me();
    if (
      ownsGeneration(requestedGeneration) &&
      requestedToken &&
      tokenStore.get() === requestedToken
    ) {
      setCurrentUser(user);
    }
    return user;
  }
  function clearSession() {
    window.google?.accounts.id.disableAutoSelect();
    tokenStore.clear();
    setCurrentUser(null);
    setSessionNotice(null);
  }
  async function logout() {
    const requestedGeneration = invalidateAttempts();
    setLoading(false);
    const requestedToken = tokenStore.get();
    if (requestedToken) {
      try {
        await authApi.logout();
      } catch (failure) {
        if (!(failure instanceof ApiError && failure.status === 401))
          throw failure;
      }
    }
    // The generation also protects a newer login still awaiting its JWT.
    if (
      ownsGeneration(requestedGeneration) &&
      (tokenStore.get() === requestedToken || !tokenStore.get())
    )
      clearSession();
  }
  function logoutAfterPasswordChange() {
    invalidateAttempts();
    setLoading(false);
    clearSession();
    setSessionNotice("password-changed");
  }
  async function logoutEverywhere() {
    const requestedToken = tokenStore.get();
    await authApi.logoutAll();
    // A newer login in the meantime owns its own, still valid session.
    if (tokenStore.get() !== requestedToken) return;
    invalidateAttempts();
    setLoading(false);
    clearSession();
    setSessionNotice("signed-out-everywhere");
  }
  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated: currentUser !== null,
        isLoading,
        login,
        loginGoogle,
        loginDemo,
        logout,
        refreshUser,
        sessionNotice,
        logoutAfterPasswordChange,
        logoutEverywhere,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth requires AuthProvider");
  return auth;
}

/** Viewer primitives may render outside an authenticated application shell. */
export function useOptionalAuth(): AuthState | null {
  return useContext(AuthContext);
}
