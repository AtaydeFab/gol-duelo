import { CloseCode, Room, type Client } from "@colyseus/core";
import { schema, t, type SchemaType } from "@colyseus/schema";
import {
  CHARACTERS,
  defaultMatchConfig,
  getCharacter,
  MSG,
  profileForSkill,
  statsFor,
  TICK_RATE,
  type EndMessage,
  type MatchConfig,
  type Side,
  type StartMessage,
} from "@gol/shared";
import { NetMatch, MAX_VIOLATIONS } from "../match/NetMatch";
import { resolveIdentity, services, sanitizeName, type PlayerIdentity } from "../services";
import { generateCode, registerCode, releaseCode } from "./codes";

export const PlayerInfo = schema(
  {
    name: t.string(),
    character: t.string(),
    side: t.number(),
    connected: t.boolean(),
    bot: t.boolean(),
    trophies: t.number(),
  },
  "PlayerInfo",
);
export type PlayerInfo = SchemaType<typeof PlayerInfo>;

export const DuelState = schema(
  {
    status: t.string(),
    code: t.string(),
    players: t.map(PlayerInfo),
  },
  "DuelState",
);
export type DuelState = SchemaType<typeof DuelState>;

export interface DuelCreateOptions {
  ranked?: boolean;
  friendly?: boolean;
  bot?: { skill: number; character?: string; name?: string; trophies?: number };
  seed?: number;
}

export interface DuelJoinOptions {
  token?: string;
  name?: string;
  character?: string;
}

const BOT_NAMES = ["Cometa", "Tiburón", "Relámpago", "Pantera", "Torbellino", "Zurdo", "Halcón", "Trueno", "Chispa", "Bala"];
const FRIENDLY_WAIT_MS = 5 * 60 * 1000;
const END_LINGER_MS = 6000;

interface Seat {
  sessionId: string | null;
  identity: PlayerIdentity;
  character: string;
  isBot: boolean;
  connected: boolean;
}

export class DuelRoom extends Room<{ state: DuelState }> {
  /** Salas de duelo activas en este proceso (para /health y la prueba de carga). */
  static active = 0;
  override maxClients = 2;
  private seats: Seat[] = [];
  private match: NetMatch | null = null;
  private ranked = false;
  private code = "";
  private tickCount = 0;
  private reported = false;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private seed = 1;
  private sideStats: [{ headers: number; abilities: number }, { headers: number; abilities: number }] = [
    { headers: 0, abilities: 0 },
    { headers: 0, abilities: 0 },
  ];

  override onCreate(options: DuelCreateOptions = {}): void {
    DuelRoom.active++;
    this.state = new DuelState();
    this.state.status = "waiting";
    this.ranked = !!options.ranked;
    this.seed = options.seed ?? (Math.random() * 2 ** 31) >>> 0;
    this.setPatchRate(250);
    if (options.friendly) {
      this.code = generateCode();
      registerCode(this.code, this.roomId);
      this.state.code = this.code;
      void this.setPrivate(true);
      this.waitTimer = setTimeout(() => {
        if (!this.match) void this.disconnect();
      }, FRIENDLY_WAIT_MS);
    }
    if (options.bot) {
      this.maxClients = 1;
      const character = options.bot.character && CHARACTERS.some((c) => c.id === options.bot!.character) ? options.bot.character : CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)]!.id;
      this.seats[1] = {
        sessionId: null,
        identity: {
          userId: null,
          name: sanitizeName(options.bot.name ?? BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]),
          trophies: options.bot.trophies ?? 0,
          characterLevel: 1,
          country: null,
        },
        character,
        isBot: true,
        connected: true,
      };
      this.botSkill = Math.max(0, Math.min(1, options.bot.skill));
    }

    this.onMessage(MSG.INPUT, (client, message) => this.onInput(client, message));
    this.onMessage(MSG.PING, (client, message) => client.send(MSG.PONG, message));
  }

  private botSkill = 0.5;

  override async onJoin(client: Client, options: DuelJoinOptions = {}): Promise<void> {
    const requested = options.character && CHARACTERS.some((c) => c.id === options.character) ? options.character : "rayo";
    const { identity, character } = await resolveIdentity(options.token, { name: options.name, character: requested });
    // La misma cuenta no puede jugar contra sí misma.
    if (identity.userId && this.seats.some((s) => s && s.identity.userId === identity.userId)) throw new Error("ya estás en esta sala");
    const side: Side = this.seats[0] ? 1 : 0;
    this.seats[side] = { sessionId: client.sessionId, identity, character, isBot: false, connected: true };
    const info = new PlayerInfo();
    info.name = identity.name;
    info.character = character;
    info.side = side;
    info.connected = true;
    info.bot = false;
    info.trophies = identity.trophies;
    this.state.players.set(client.sessionId, info);

    if (this.seats[0] && this.seats[1]) this.startMatch();
  }

  private sideOf(client: Client): Side | null {
    if (this.seats[0]?.sessionId === client.sessionId) return 0;
    if (this.seats[1]?.sessionId === client.sessionId) return 1;
    return null;
  }

  private startMatch(): void {
    if (this.match) return;
    if (this.waitTimer) clearTimeout(this.waitTimer);
    void this.lock();
    const seats = this.seats as [Seat, Seat];
    if (seats[1].isBot) {
      const info = new PlayerInfo();
      info.name = seats[1].identity.name;
      info.character = seats[1].character;
      info.side = 1;
      info.connected = true;
      info.bot = true;
      info.trophies = seats[1].identity.trophies;
      this.state.players.set("bot", info);
    }
    const config: MatchConfig = defaultMatchConfig(
      [
        { stats: statsFor(seats[0].character, seats[0].identity.characterLevel), ability: getCharacter(seats[0].character).ability },
        { stats: statsFor(seats[1].character, seats[1].identity.characterLevel), ability: getCharacter(seats[1].character).ability },
      ],
      this.seed,
    );
    this.match = new NetMatch(config);
    if (seats[1].isBot) this.match.setBot(1, profileForSkill(this.botSkill), this.seed);
    this.state.status = "playing";
    for (const client of this.clients) this.sendStart(client);
    this.setSimulationInterval(() => this.update(), 1000 / TICK_RATE);
  }

  private sendStart(client: Client): void {
    const side = this.sideOf(client);
    if (side === null || !this.match) return;
    const seats = this.seats as [Seat, Seat];
    const msg: StartMessage = {
      side,
      config: this.match.config,
      characters: [seats[0].character, seats[1].character],
      names: [seats[0].identity.name, seats[1].identity.name],
      trophies: [seats[0].identity.trophies, seats[1].identity.trophies],
      cosmetics: [seats[0].identity.cosmetics ?? {}, seats[1].identity.cosmetics ?? {}],
      ranked: this.ranked,
      vsBot: seats[1].isBot,
      code: this.code || undefined,
    };
    client.send(MSG.START, msg);
  }

  private onInput(client: Client, message: unknown): void {
    const side = this.sideOf(client);
    if (side === null || !this.match) return;
    this.match.pushInput(side, message, Date.now());
    if (this.match.violations(side) > MAX_VIOLATIONS) {
      // Trampa o cliente roto: pierde el partido.
      this.finish(side === 0 ? 1 : 0, "forfeit");
      client.leave(CloseCode.WITH_ERROR, "demasiadas entradas inválidas");
    }
  }

  private update(): void {
    const m = this.match;
    if (!m) return;
    for (const e of m.tick()) {
      if (e.type === "header") this.sideStats[e.side].headers++;
      else if (e.type === "ability") this.sideStats[e.side].abilities++;
    }
    this.tickCount++;
    const every = services().config.snapshotEvery;
    if (m.ended || this.tickCount % every === 0) this.broadcast(MSG.SNAPSHOT, m.snapshot());
    if (m.ended && !this.reported) this.finish(m.state.winner, "finished");
  }

  private finish(winner: Side | null, reason: EndMessage["reason"]): void {
    if (this.reported || !this.match) return;
    this.reported = true;
    if (reason !== "finished") this.match.forfeit(winner ?? 0);
    this.broadcast(MSG.SNAPSHOT, this.match.snapshot());
    this.state.status = "ended";
    const seats = this.seats as [Seat, Seat];
    const result = {
      roomId: this.roomId,
      ranked: this.ranked,
      vsBot: seats[1].isBot,
      winner,
      score: [...this.match.state.score] as [number, number],
      reason,
      players: [
        { ...seats[0].identity, character: seats[0].character, isBot: seats[0].isBot },
        { ...seats[1].identity, character: seats[1].character, isBot: seats[1].isBot },
      ] as const,
      durationTicks: this.match.state.tick,
      stats: this.sideStats,
    };
    services()
      .results.report({ ...result, players: [result.players[0], result.players[1]] })
      .catch((e: unknown) => {
        console.error("Error al registrar el resultado", e);
        return null;
      })
      .then((rewards) => {
        const end: EndMessage = { winner, score: result.score, reason, rewards: rewards ?? undefined };
        this.broadcast(MSG.END, end);
        this.clock.setTimeout(() => void this.disconnect(), END_LINGER_MS);
      });
  }

  override async onDrop(client: Client): Promise<void> {
    const side = this.sideOf(client);
    if (side === null) return;
    this.setConnected(client.sessionId, side, false);
    if (!this.match || this.match.ended) return;
    this.match.paused = true;
    this.broadcast(MSG.OPPONENT, { connected: false }, { except: client });
    try {
      await this.allowReconnection(client, services().config.reconnectSeconds);
    } catch {
      // No volvió a tiempo: onLeave se encarga.
    }
  }

  override onReconnect(client: Client): void {
    const side = this.sideOf(client);
    if (side === null) return;
    this.setConnected(client.sessionId, side, true);
    this.sendStart(client);
    if (this.match && this.seats.every((s) => s.connected)) this.match.paused = false;
    this.broadcast(MSG.OPPONENT, { connected: true }, { except: client });
  }

  override onLeave(client: Client): void {
    const side = this.sideOf(client);
    if (side === null) return;
    this.setConnected(client.sessionId, side, false);
    if (this.match && !this.match.ended && !this.reported) {
      // Abandonó o no volvió: gana el que se queda.
      this.match.paused = false;
      this.finish(side === 0 ? 1 : 0, "forfeit");
    } else if (!this.match) {
      // Aún no empezaba: liberar el asiento.
      this.state.players.delete(client.sessionId);
      delete this.seats[side];
    }
  }

  private setConnected(sessionId: string, side: Side, connected: boolean): void {
    const seat = this.seats[side];
    if (seat) seat.connected = connected;
    const info = this.state.players.get(sessionId);
    if (info) info.connected = connected;
  }

  override onDispose(): void {
    DuelRoom.active--;
    if (this.code) releaseCode(this.code);
    if (this.waitTimer) clearTimeout(this.waitTimer);
  }
}
