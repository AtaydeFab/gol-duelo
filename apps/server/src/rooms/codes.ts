/** Códigos de sala para partidos amistosos (proceso único). */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codes = new Map<string, string>();

export function generateCode(random: () => number = Math.random): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let c = "";
    for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(random() * ALPHABET.length)];
    if (!codes.has(c)) return c;
  }
  throw new Error("No se pudo generar un código libre");
}

export function registerCode(code: string, roomId: string): void {
  codes.set(code, roomId);
}

export function releaseCode(code: string): void {
  codes.delete(code);
}

export function lookupCode(code: string): string | undefined {
  return codes.get(normalizeCode(code));
}

export function normalizeCode(code: string): string {
  return String(code).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}
