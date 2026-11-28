import { httpUrl } from "./client";

/**
 * Sesión del jugador.
 * - Con Supabase configurado (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY): inicio anónimo
 *   automático y opción de vincular la cuenta con Google para no perder el progreso.
 * - Sin Supabase (desarrollo): el servidor de juego emite un token de invitado.
 */
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const DEV_TOKEN_KEY = "gol.devToken";

type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;
let supabase: SupabaseClient | null = null;

export const supabaseEnabled = (): boolean => !!(SUPA_URL && SUPA_KEY && !SUPA_URL.includes("TU-PROYECTO"));

async function getSupabase(): Promise<SupabaseClient> {
  if (!supabase) {
    const { createClient } = await import("@supabase/supabase-js");
    supabase = createClient(SUPA_URL!, SUPA_KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: !isNative(), flowType: "pkce" } });
    if (isNative()) void listenDeepLinks(supabase);
  }
  return supabase;
}

const NATIVE_REDIRECT = "com.ataydefab.golduelo://login";

function isNative(): boolean {
  return !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}

/** En Android el inicio con Google vuelve por el enlace com.ataydefab.golduelo://login?code=… */
async function listenDeepLinks(sb: SupabaseClient): Promise<void> {
  const { App } = await import("@capacitor/app");
  await App.addListener("appUrlOpen", async ({ url }) => {
    if (!url.startsWith(NATIVE_REDIRECT)) return;
    const code = new URL(url.replace("com.ataydefab.golduelo://", "https://x/")).searchParams.get("code");
    if (code) await sb.auth.exchangeCodeForSession(code);
    const { Browser } = await import("@capacitor/browser");
    await Browser.close().catch(() => undefined);
    window.dispatchEvent(new Event("gol:session"));
  });
}

let pending: Promise<string | null> | null = null;

/** Devuelve un token válido, creando la sesión si hace falta. Null si no hay conexión. */
export function getToken(): Promise<string | null> {
  pending ??= obtainToken().finally(() => {
    pending = null;
  });
  return pending;
}

async function obtainToken(): Promise<string | null> {
  try {
    if (supabaseEnabled()) {
      const sb = await getSupabase();
      const { data } = await sb.auth.getSession();
      if (data.session) return data.session.access_token;
      const { data: anon, error } = await sb.auth.signInAnonymously();
      if (error) throw error;
      return anon.session?.access_token ?? null;
    }
    const saved = localStorage.getItem(DEV_TOKEN_KEY);
    if (saved) return saved;
    const res = await fetch(`${httpUrl()}/api/auth/guest`, { method: "POST" });
    if (!res.ok) return null;
    const { token } = (await res.json()) as { token: string };
    localStorage.setItem(DEV_TOKEN_KEY, token);
    return token;
  } catch (e) {
    console.warn("Sin sesión", e);
    return null;
  }
}

/** Si el servidor rechaza el token (p. ej. se reinició en desarrollo), se descarta y se pide otro. */
export async function resetToken(): Promise<void> {
  if (supabaseEnabled()) {
    const sb = await getSupabase();
    await sb.auth.refreshSession().catch(() => undefined);
  } else {
    localStorage.removeItem(DEV_TOKEN_KEY);
  }
}

export async function isAnonymous(): Promise<boolean> {
  if (!supabaseEnabled()) return true;
  const sb = await getSupabase();
  const { data } = await sb.auth.getUser();
  return data.user?.is_anonymous ?? true;
}

/** Vincula la cuenta anónima con Google (o inicia sesión con Google). */
export async function linkGoogle(): Promise<void> {
  if (!supabaseEnabled()) throw new Error("supabase_disabled");
  const sb = await getSupabase();
  const native = isNative();
  const redirectTo = native ? NATIVE_REDIRECT : ((import.meta.env.VITE_AUTH_REDIRECT as string | undefined) || window.location.origin);
  const { data } = await sb.auth.getUser();
  const options = { redirectTo, skipBrowserRedirect: native };
  const res = data.user?.is_anonymous
    ? await sb.auth.linkIdentity({ provider: "google", options })
    : await sb.auth.signInWithOAuth({ provider: "google", options });
  if (res.error) throw res.error;
  if (native && res.data.url) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: res.data.url });
  }
}

export async function signOut(): Promise<void> {
  if (supabaseEnabled()) await (await getSupabase()).auth.signOut();
  localStorage.removeItem(DEV_TOKEN_KEY);
}
