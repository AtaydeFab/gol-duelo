import { effectiveEquipped, type Side } from "@gol/shared";
import type { ServerConfig } from "./config";
import type { TokenVerifier } from "./auth";
import type { Store } from "./data/types";

export interface PlayerIdentity {
  /** Id del usuario autenticado. Null para invitados sin cuenta o bots. */
  userId: string | null;
  name: string;
  trophies: number;
  /** Nivel del personaje elegido (leído de la base de datos, nunca del cliente). */
  characterLevel: number;
  country: string | null;
  /** Cosméticos equipados (validados contra el inventario). */
  cosmetics?: Record<string, string>;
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
  /** Estadísticas de cada lado (para misiones). */
  stats?: [SideStats, SideStats];
}

export interface SideStats {
  headers: number;
  abilities: number;
}

/** Registra el resultado y entrega recompensas. Devuelve las recompensas de cada lado. Solo el servidor otorga. */
export interface ResultReporter {
  report(result: MatchResult): Promise<unknown>;
}

export interface Services {
  config: ServerConfig;
  tokens: TokenVerifier;
  store: Store;
  results: ResultReporter;
}

export function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "Jugador";
  const clean = name.replace(/[^\p{L}\p{N} _.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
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

/**
 * Resuelve quién es el cliente a partir de su token. El personaje se acepta solo
 * si el jugador lo tiene desbloqueado; si no, se usa el que tenga seleccionado.
 */
export async function resolveIdentity(token: string | undefined, requested: { name?: string; character?: string }): Promise<{ identity: PlayerIdentity; character: string }> {
  const s = services();
  const userId = await s.tokens.verify(token);
  if (!userId) {
    return {
      identity: { userId: null, name: sanitizeName(requested.name), trophies: 0, characterLevel: 1, country: null },
      character: requested.character ?? "rayo",
    };
  }
  let player = await s.store.getPlayer(userId);
  if (!player) {
    await s.store.ensureUser(userId);
    player = await s.store.getPlayer(userId);
  }
  if (!player) throw new Error("No se pudo cargar el perfil");
  const owned = requested.character && player.characters[requested.character] ? requested.character : player.selectedCharacter in player.characters ? player.selectedCharacter : "rayo";
  return {
    identity: {
      userId,
      name: player.displayName,
      trophies: player.trophies,
      characterLevel: player.characters[owned]?.level ?? 1,
      country: player.country,
      cosmetics: effectiveEquipped(player.equipped, player.inventory),
    },
    character: owned,
  };
}
