import { ColyseusSDK, type Room } from "@colyseus/sdk";
import { MSG, type SnapshotMessage, type StartMessage } from "@gol/shared";

/** URL del servidor de juego (VITE_SERVER_URL), por defecto el servidor local. */
export function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const host = typeof location !== "undefined" && location.hostname ? location.hostname : "localhost";
  return `ws://${host}:2567`;
}

export function httpUrl(): string {
  return serverUrl().replace(/^ws/, "http");
}

let sdk: ColyseusSDK | null = null;
export function getSdk(): ColyseusSDK {
  sdk ??= new ColyseusSDK(serverUrl());
  return sdk;
}

export interface JoinIdentity {
  name: string;
  character: string;
  token?: string;
}

export interface JoinedMatch {
  room: Room;
  start: StartMessage;
  first?: SnapshotMessage;
}

/** Espera el mensaje START (y guarda la primera instantánea si llega antes de crear la escena). */
export function waitForStart(room: Room, timeoutMs = 600_000): Promise<JoinedMatch> {
  return new Promise((resolve, reject) => {
    let first: SnapshotMessage | undefined;
    const offSnap = room.onMessage(MSG.SNAPSHOT, (s: SnapshotMessage) => {
      first ??= s;
    });
    const timer = setTimeout(() => {
      off();
      offSnap();
      reject(new Error("timeout"));
    }, timeoutMs);
    const off = room.onMessage(MSG.START, (start: StartMessage) => {
      clearTimeout(timer);
      off();
      offSnap();
      resolve({ room, start, first });
    });
    room.onLeave(() => {
      clearTimeout(timer);
      reject(new Error("left"));
    });
  });
}

/** Cola clasificatoria: resuelve con la sala del duelo cuando hay rival (o bot). */
export async function quickMatch(id: JoinIdentity, onQueued?: () => void): Promise<{ queue: Room; match: Promise<JoinedMatch> }> {
  const client = getSdk();
  const queue = await client.joinOrCreate("queue", id);
  queue.onMessage("queued", () => onQueued?.());
  const match = new Promise<JoinedMatch>((resolve, reject) => {
    queue.onMessage("matched", async (reservation: unknown) => {
      try {
        const room = await client.consumeSeatReservation(reservation as never);
        const started = waitForStart(room);
        void queue.leave();
        resolve(await started);
      } catch (e) {
        reject(e);
      }
    });
    queue.onLeave((code) => {
      if (code !== 1000 && code !== 4000) reject(new Error("queue closed"));
    });
  });
  return { queue, match };
}

export async function createFriendly(id: JoinIdentity): Promise<{ room: Room; code: Promise<string> }> {
  const room = await getSdk().create("duel", { ...id, friendly: true });
  const code = new Promise<string>((resolve) => {
    const check = () => {
      const c = (room.state as { code?: string } | undefined)?.code;
      if (c) resolve(c);
      else setTimeout(check, 50);
    };
    check();
  });
  return { room, code };
}

export async function joinFriendly(code: string, id: JoinIdentity): Promise<Room> {
  const res = await fetch(`${httpUrl()}/friendly/${encodeURIComponent(code.trim())}`);
  if (!res.ok) throw new Error("not_found");
  const { roomId } = (await res.json()) as { roomId: string };
  return getSdk().joinById(roomId, id);
}
