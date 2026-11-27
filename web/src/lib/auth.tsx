import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { initializeApp, type FirebaseApp } from "firebase/app";
import { GoogleAuthProvider, connectAuthEmulator, getAuth, onIdTokenChanged, signInWithCredential, signInWithPopup, signOut, type Auth, type User } from "firebase/auth";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY, authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID, appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const DEV_LOGIN = import.meta.env.VITE_DEV_LOGIN === "1" || !cfg.apiKey;
let app: FirebaseApp | null = null;
let auth: Auth | null = null;
if (!DEV_LOGIN) {
  app = initializeApp(cfg); auth = getAuth(app);
  if (import.meta.env.VITE_USE_EMULATOR === "1") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    // local emulator test hook: sign in as any Google account without a popup
    (window as any).__emuLogin = (email: string) => signInWithCredential(auth!, GoogleAuthProvider.credential(JSON.stringify({ sub: email.replace(/\W/g, "_"), email, email_verified: true, name: email.split("@")[0] })));
  }
}
/** Free (Spark) plan: the API runs in the browser against Firestore (see src/serverless). */
export const SERVERLESS = import.meta.env.VITE_SERVERLESS === "1" && !DEV_LOGIN;
export const firebaseApp = () => app;

/** drive.file: only files the user opens with Picker or that the app creates (reports). */
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive.file"];
const TOKEN_KEY = "g_access_token";

export function getGoogleToken(): string | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { token, exp } = JSON.parse(raw);
    return Date.now() < exp ? token : null;
  } catch { return null; }
}
function saveGoogleToken(token?: string | null) {
  if (!token) return;
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + 55 * 60 * 1000 })); } catch { /* ignore */ }
}

export async function connectGoogle(): Promise<string | null> {
  if (!auth) return null;
  const p = new GoogleAuthProvider();
  GOOGLE_SCOPES.forEach((s) => p.addScope(s));
  p.setCustomParameters({ prompt: "consent" });
  const res = await signInWithPopup(auth, p);
  const token = GoogleAuthProvider.credentialFromResult(res)?.accessToken ?? null;
  saveGoogleToken(token);
  return token;
}

export async function getIdToken(): Promise<string | null> {
  return auth?.currentUser ? auth.currentUser.getIdToken() : null;
}
export function getDevUser(): string | null { try { return localStorage.getItem("devUser"); } catch { return null; } }

type AuthCtx = { ready: boolean; signedIn: boolean; user: User | null; devUser: string | null; login: (devEmail?: string) => Promise<void>; logout: () => Promise<void> };
const A = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [devUser, setDevUser] = useState<string | null>(getDevUser());
  const [ready, setReady] = useState(DEV_LOGIN);
  useEffect(() => { if (auth) return onIdTokenChanged(auth, (u) => { setUser(u); setReady(true); }); }, []);
  const login = async (devEmail?: string) => {
    if (DEV_LOGIN) { if (devEmail) { localStorage.setItem("devUser", devEmail); setDevUser(devEmail); } return; }
    await connectGoogle();
  };
  const logout = async () => {
    sessionStorage.removeItem(TOKEN_KEY);
    if (DEV_LOGIN) { localStorage.removeItem("devUser"); setDevUser(null); return; }
    if (auth) await signOut(auth);
  };
  return <A.Provider value={{ ready, signedIn: DEV_LOGIN ? Boolean(devUser) : Boolean(user), user, devUser, login, logout }}>{children}</A.Provider>;
}
export const useAuth = () => useContext(A);
