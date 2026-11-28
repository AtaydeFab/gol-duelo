import { matchMaker, Room, type Client } from "@colyseus/core";
import { CHARACTERS } from "@gol/shared";
import { resolveIdentity, services, type PlayerIdentity } from "../services";
import type { DuelCreateOptions, DuelJoinOptions } from "./DuelRoom";

interface Waiting {
  client: Client;
  identity: PlayerIdentity;
  options: DuelJoinOptions;
  joinedAt: number;
  matched: boolean;
}

/** Ventana de trofeos permitida según el tiempo de espera. */
export function trophyWindow(waitedMs: number): number {
  return 100 + Math.floor(waitedMs / 1000) * 60;
}

/** Nivel del bot de respaldo (0..1) según los trofeos del jugador. */
export function botSkillForTrophies(trophies: number): number {
  return Math.max(0.1, Math.min(0.95, 0.15 + trophies / 3000));
}

/**
 * Cola de partidas clasificatorias. Empareja por trofeos y, si nadie aparece
 * en `botAfterMs` (8 s por defecto), crea un partido contra un bot de nivel parecido.
 */
export class QueueRoom extends Room {
  override maxClients = 2000;
  private waiting: Waiting[] = [];

  override onCreate(): void {
    this.setSimulationInterval(() => void this.matchmake(), 250);
    this.setPatchRate(null);
  }

  override async onJoin(client: Client, options: DuelJoinOptions = {}): Promise<void> {
    const { identity } = await resolveIdentity(options.token, { name: options.name, character: options.character });
    this.waiting.push({ client, identity, options, joinedAt: Date.now(), matched: false });
    client.send("queued", { position: this.waiting.length });
  }

  override onLeave(client: Client): void {
    this.waiting = this.waiting.filter((w) => w.client.sessionId !== client.sessionId);
  }

  private async matchmake(): Promise<void> {
    const now = Date.now();
    const free = this.waiting.filter((w) => !w.matched);
    for (let i = 0; i < free.length; i++) {
      const a = free[i]!;
      if (a.matched) continue;
      let best: Waiting | null = null;
      let bestDiff = Infinity;
      for (let j = i + 1; j < free.length; j++) {
        const b = free[j]!;
        if (b.matched) continue;
        // Evitar emparejar a la misma cuenta consigo misma.
        if (a.identity.userId && a.identity.userId === b.identity.userId) continue;
        const diff = Math.abs(a.identity.trophies - b.identity.trophies);
        const allowed = Math.max(trophyWindow(now - a.joinedAt), trophyWindow(now - b.joinedAt));
        if (diff <= allowed && diff < bestDiff) {
          best = b;
          bestDiff = diff;
        }
      }
      if (best) {
        a.matched = true;
        best.matched = true;
        void this.createDuel([a, best], { ranked: true });
      } else if (now - a.joinedAt >= services().config.botAfterMs) {
        a.matched = true;
        const others = CHARACTERS.filter((c) => c.id !== a.options.character);
        void this.createDuel([a], {
          ranked: true,
          bot: {
            skill: botSkillForTrophies(a.identity.trophies),
            character: others[Math.floor(Math.random() * others.length)]!.id,
            trophies: Math.max(0, a.identity.trophies + Math.round((Math.random() - 0.5) * 80)),
          },
        });
      }
    }
  }

  private async createDuel(players: Waiting[], options: DuelCreateOptions): Promise<void> {
    try {
      const room = await matchMaker.createRoom("duel", options);
      for (const p of players) {
        const reservation = await matchMaker.reserveSeatFor(room, p.options);
        p.client.send("matched", reservation);
      }
    } catch (e) {
      console.error("No se pudo crear el duelo", e);
      for (const p of players) p.matched = false;
      return;
    }
    const ids = new Set(players.map((p) => p.client.sessionId));
    this.waiting = this.waiting.filter((w) => !ids.has(w.client.sessionId));
  }
}
