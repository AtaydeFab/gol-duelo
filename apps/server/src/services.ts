import type { Side } from "@gol/shared";
import type { ServerConfig } from "./config";

export interface PlayerIdentity {
  /** Id del usuario autenticado (Supabase). Vacío para invitados o bots. */
  userId: string | null;
  name: string;
  trophies: number;
  /** Nivel del personaje elegido (lo valida el servidor contra la base de datos). */
  characterLevel: number;
  country: string | null;
}

export interface MatchResult {
  roomId: string;
  ranked: boolean;
  vsBot: boolean;
  winner: Side | null;
  score: [number, number];
  reason: "finished" | "forfeit" | "abandoned";
  players: [PlayerIdentity & { character: string; isBot: boolean }, PlayerIdentity & { character: string; isBot: boolean }];
  durationTicks: number;
}

/** Verifica el token del cliente y devuelve su identidad (F6 lo implementa con Supabase). */
export interface AuthService {
  verify(token: string | undefined, fallback: { name?: string; character?: string }): Promise<PlayerIdentity>;
}

/** Registra el resultado y entrega recompensas. Solo el servidor otorga. */
export interface ResultReporter {
  report(result: MatchResult): Promise<unknown>;
}

export interface Services {
  config: ServerConfig;
  auth: AuthService;
  results: ResultReporter;
}

export const guestAuth: AuthService = {
  async verify(_token, fallback) {
    return { userId: null, name: sanitizeName(fallback.name), trophies: 0, characterLevel: 1, country: null };
  },
};

export const noopResults: ResultReporter = {
  async report() {
    return null;
  },
};

export function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "Jugador";
  const clean = name.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16);
  return clean || "Jugador";
}

let current: Services | null = null;

export function setServices(s: Services): void {
  current = s;
}

export function services(): Services {
  if (!current) throw new Error("Servicios no inicializados");
  return current;
}
