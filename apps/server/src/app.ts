import { createServer as createHttpServer } from "node:http";
import { createEndpoint, createRouter, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { loadConfig, type ServerConfig } from "./config";
import { DuelRoom } from "./rooms/DuelRoom";
import { QueueRoom } from "./rooms/QueueRoom";
import { lookupCode } from "./rooms/codes";
import { guestAuth, noopResults, setServices, type AuthService, type ResultReporter } from "./services";

export interface GameServerOptions {
  config?: Partial<ServerConfig>;
  auth?: AuthService;
  results?: ResultReporter;
}

/** Crea el servidor de juego (sin escuchar todavía). */
export function createGameServer(opts: GameServerOptions = {}): Server {
  const config = { ...loadConfig(), ...opts.config };
  setServices({ config, auth: opts.auth ?? guestAuth, results: opts.results ?? noopResults });

  const friendly = createEndpoint("/friendly/:code", { method: "GET" }, async (ctx) => {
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
  server.router = createRouter({ friendly, health });
  server.define("duel", DuelRoom);
  server.define("queue", QueueRoom);
  return server;
}
