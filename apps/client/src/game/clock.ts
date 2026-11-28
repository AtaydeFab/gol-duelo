/** Diferencia entre la hora del servidor y la local (los temporizadores usan la del servidor). */
let offsetMs = 0;

export function syncServerTime(serverIso: string | undefined): void {
  if (!serverIso) return;
  const t = Date.parse(serverIso);
  if (Number.isFinite(t)) offsetMs = t - Date.now();
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}

export function secondsUntil(iso: string | null): number {
  if (!iso) return Infinity;
  return (Date.parse(iso) - serverNow()) / 1000;
}
