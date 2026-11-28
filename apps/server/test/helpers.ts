import type { Server } from "@colyseus/core";
import { ColyseusSDK, type Room as SDKRoom } from "@colyseus/sdk";
import { createGameServer, type GameServerOptions } from "../src/app";

let nextPort = 3600 + Math.floor(Math.random() * 400);

export interface TestServer {
  server: Server;
  port: number;
  url: string;
  sdk: () => ColyseusSDK;
  close: () => Promise<void>;
}

export async function startServer(opts: GameServerOptions = {}): Promise<TestServer> {
  const port = nextPort++;
  const server = createGameServer({ ...opts, config: { port, reconnectSeconds: 3, botAfterMs: 400, rateLimit: false, ...opts.config } });
  await server.listen(port, "127.0.0.1");
  const url = `ws://127.0.0.1:${port}`;
  return {
    server,
    port,
    url,
    sdk: () => new ColyseusSDK(url),
    close: () => server.gracefullyShutdown(false),
  };
}

export function waitMessage<T = unknown>(room: SDKRoom, type: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Tiempo agotado esperando "${type}"`)), timeoutMs);
    const off = room.onMessage(type, (msg: T) => {
      clearTimeout(timer);
      off();
      resolve(msg);
    });
  });
}

/** Junta todos los mensajes de un tipo. */
export function collect<T = unknown>(room: SDKRoom, type: string): T[] {
  const out: T[] = [];
  room.onMessage(type, (msg: T) => out.push(msg));
  return out;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function until(pred: () => boolean, timeoutMs = 5000, label = "condición"): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error(`Tiempo agotado: ${label}`);
    await sleep(20);
  }
}
