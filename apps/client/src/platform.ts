/** ¿Corre dentro de la app nativa (Capacitor) y no en el navegador? */
export function isNative(): boolean {
  return !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}
