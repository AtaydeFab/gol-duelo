import { prefs } from "../storage";

/** Vibración háptica (si el dispositivo la permite y el jugador no la desactivó). */
export function vibrate(pattern: number | number[]): void {
  if (!prefs.vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sin soporte */
  }
}
