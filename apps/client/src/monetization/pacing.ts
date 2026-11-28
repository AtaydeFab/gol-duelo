/** Máximo un intersticial cada 3 partidos, nunca durante un partido y nunca con "Quitar anuncios". */
export const MATCHES_PER_INTERSTITIAL = 3;

export function shouldShowInterstitial(matchesSinceLastAd: number, noAds: boolean, inMatch: boolean): boolean {
  return !noAds && !inMatch && matchesSinceLastAd >= MATCHES_PER_INTERSTITIAL;
}
