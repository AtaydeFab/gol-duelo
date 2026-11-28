import { isNative } from "../platform";
import { shouldShowInterstitial } from "./pacing";

/**
 * AdMob con consentimiento de Google UMP.
 * Por defecto usa los IDs de PRUEBA de Google; los reales se inyectan en la compilación
 * con VITE_ADMOB_REWARDED_ID y VITE_ADMOB_INTERSTITIAL_ID (y ADMOB_APP_ID en Gradle).
 */
export const TEST_IDS = {
  rewarded: "ca-app-pub-3940256099942544/5224354917",
  interstitial: "ca-app-pub-3940256099942544/1033173712",
};

const env = import.meta.env as Record<string, string | undefined>;
const REWARDED_ID = env.VITE_ADMOB_REWARDED_ID || TEST_IDS.rewarded;
const INTERSTITIAL_ID = env.VITE_ADMOB_INTERSTITIAL_ID || TEST_IDS.interstitial;
const usingTestIds = REWARDED_ID === TEST_IDS.rewarded;

type AdMobModule = typeof import("@capacitor-community/admob");
let mod: AdMobModule | null = null;
let ready = false;
let canRequest = false;
let privacyRequired = false;
let matchesSinceAd = 0;
let inMatch = false;
let noAds = false;

/** Inicializa AdMob y pide consentimiento (UMP) si la ley lo exige. Solo en la app nativa. */
export async function initAds(): Promise<void> {
  if (!isNative() || ready) return;
  try {
    mod = await import("@capacitor-community/admob");
    const { AdMob, AdmobConsentStatus } = mod;
    // Juego para mayores de 13: no está dirigido a niños.
    await AdMob.initialize({ initializeForTesting: usingTestIds, tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
    let info = await AdMob.requestConsentInfo();
    if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm();
    canRequest = info.canRequestAds;
    privacyRequired = String(info.privacyOptionsRequirementStatus) === "REQUIRED";
    ready = true;
  } catch (e) {
    console.warn("AdMob no disponible", e);
  }
}

export function adsAvailable(): boolean {
  return ready && canRequest;
}

/** Hay que ofrecer el botón "Opciones de privacidad" (requisito de UMP en la UE). */
export function privacyOptionsRequired(): boolean {
  return privacyRequired;
}

export async function showPrivacyOptions(): Promise<void> {
  await mod?.AdMob.showPrivacyOptionsForm();
}

export function setNoAds(v: boolean): void {
  noAds = v;
}

export function setInMatch(v: boolean): void {
  inMatch = v;
}

/** Muestra un anuncio con recompensa. Resuelve true si el jugador lo vio completo. */
export async function showRewarded(): Promise<boolean> {
  if (!adsAvailable() || !mod) return false;
  try {
    await mod.AdMob.prepareRewardVideoAd({ adId: REWARDED_ID, isTesting: usingTestIds });
    const reward = await mod.AdMob.showRewardVideoAd();
    return !!reward && reward.amount >= 0;
  } catch (e) {
    console.warn("Anuncio no disponible", e);
    return false;
  }
}

/** Llamar al terminar cada partido. Muestra un intersticial como mucho cada 3 partidos. */
export async function afterMatch(): Promise<void> {
  matchesSinceAd++;
  if (!adsAvailable() || !mod || !shouldShowInterstitial(matchesSinceAd, noAds, inMatch)) return;
  try {
    await mod.AdMob.prepareInterstitial({ adId: INTERSTITIAL_ID, isTesting: usingTestIds });
    await mod.AdMob.showInterstitial();
    matchesSinceAd = 0;
  } catch (e) {
    console.warn("Intersticial no disponible", e);
  }
}
