import { createServer as createHttpServer } from "node:http";
import { createEndpoint, createRouter, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { apiEndpoints } from "./api";
import { DevTokens, SupabaseTokens, type TokenVerifier } from "./auth";
import { loadConfig, type ServerConfig } from "./config";
import { MemoryStore } from "./data/MemoryStore";
import type { Store } from "./data/types";
import { GameService } from "./game/GameService";
import { PlayerService } from "./game/PlayerService";
import { economy } from "./game/economy";
import { testEndpoints } from "./testApi";
import { FakeVerifier, GooglePlayVerifier, type PurchaseVerifier } from "./game/purchases";
import { DuelRoom } from "./rooms/DuelRoom";
import { QueueRoom } from "./rooms/QueueRoom";
import { lookupCode } from "./rooms/codes";
import { clientIp, limits, RateLimiter } from "./rateLimit";
import { setServices, type ResultReporter } from "./services";

export interface GameServerOptions {
  config?: Partial<ServerConfig>;
  store?: Store;
  tokens?: TokenVerifier;
  results?: ResultReporter;
  purchases?: PurchaseVerifier | null;
}

function makeVerifier(config: ServerConfig): PurchaseVerifier | null {
  if (config.googleServiceAccountJson) return new GooglePlayVerifier(JSON.parse(config.googleServiceAccountJson), config.androidPackageName);
  return config.enableTestApi ? new FakeVerifier() : null;
}

/** Elige el verificador de tokens según la configuración. */
export function makeTokens(config: ServerConfig): TokenVerifier {
  const supa = config.supabaseUrl ? new SupabaseTokens({ url: config.supabaseUrl, jwtSecret: config.supabaseJwtSecret }) : null;
  const dev = config.allowDevTokens ? new DevTokens(config.devTokenSecret) : null;
  if (supa && dev) {
    return { verify: async (t) => (t?.startsWith("dev.") ? dev.verify(t) : supa.verify(t)), issueGuest: () => dev.issueGuest() };
  }
  return supa ?? dev ?? { verify: async () => null };
}

/** Crea el servidor de juego (sin escuchar todavía). */
export function createGameServer(opts: GameServerOptions = {}): Server {
  const config = { ...loadConfig(), ...opts.config };
  RateLimiter.enabled = config.rateLimit;
  const store = opts.store ?? new MemoryStore();
  const tokens = opts.tokens ?? makeTokens(config);
  setServices({ config, tokens, store, results: opts.results ?? new GameService(store) });

  const friendly = createEndpoint("/friendly/:code", { method: "GET" }, async (ctx) => {
    if (!limits.friendly.allow(clientIp(ctx.request?.headers ?? new Headers()))) return Response.json({ error: "rate_limited" }, { status: 429 });
    const roomId = lookupCode(String(ctx.params.code ?? ""));
    if (!roomId) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({ roomId });
  });
  const health = createEndpoint("/health", { method: "GET" }, async () => {
    const cpu = process.cpuUsage();
    return Response.json({
      ok: true,
      uptime: process.uptime(),
      duels: DuelRoom.active,
      cpuMicros: cpu.user + cpu.system,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
    });
  });

  const server = new Server({
    transport: new WebSocketTransport({ server: createHttpServer(), pingInterval: 5000, pingMaxRetries: 3 }),
    greet: false,
  });
  economy();
  const players = new PlayerService(store);
  const verifier = opts.purchases !== undefined ? opts.purchases : makeVerifier(config);
  server.router = createRouter({ friendly, health, ...apiEndpoints(players, config.enableTestApi ? testEndpoints() : {}, verifier) });
  server.define("duel", DuelRoom);
  server.define("queue", QueueRoom);
  return server;
}
