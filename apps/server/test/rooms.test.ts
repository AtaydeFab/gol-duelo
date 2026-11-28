import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Room as SDKRoom } from "@colyseus/sdk";
import { Input, MSG, type EndMessage, type SnapshotMessage, type StartMessage } from "@gol/shared";
import { collect, sleep, startServer, until, waitMessage, type TestServer } from "./helpers";

let ts: TestServer;

beforeAll(async () => {
  ts = await startServer();
});
afterAll(async () => {
  await ts.close();
});

async function friendlyPair() {
  const sdk = ts.sdk();
  const a = await sdk.create("duel", { friendly: true, name: "Ana", character: "rayo" });
  const startA = waitMessage<StartMessage>(a, MSG.START);
  await until(() => !!(a.state as { code?: string }).code, 3000, "código de sala");
  const code = (a.state as { code: string }).code;
  const res = await fetch(`http://127.0.0.1:${ts.port}/friendly/${code.toLowerCase()}`);
  expect(res.status).toBe(200);
  const { roomId } = (await res.json()) as { roomId: string };
  const b = await ts.sdk().joinById(roomId, { name: "Beto", character: "canon" });
  const startB = waitMessage<StartMessage>(b, MSG.START);
  return { a, b, code, startA: await startA, startB: await startB };
}

async function sendInputs(room: SDKRoom, input: number, count: number, from = 1) {
  for (let s = from; s < from + count; s++) {
    room.send(MSG.INPUT, { s, i: input });
    await sleep(33);
  }
}

describe("amistoso con código", () => {
  it("dos jugadores se unen por código y reciben su lado", async () => {
    const { a, b, code, startA, startB } = await friendlyPair();
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    expect(startA.side).toBe(0);
    expect(startB.side).toBe(1);
    expect(startA.characters).toEqual(["rayo", "canon"]);
    expect(startA.names).toEqual(["Ana", "Beto"]);
    expect(startA.vsBot).toBe(false);
    expect(startA.config.seed).toBe(startB.config.seed);
    await a.leave();
    await b.leave();
  });

  it("un código inexistente da 404", async () => {
    const res = await fetch(`http://127.0.0.1:${ts.port}/friendly/ZZZZZ`);
    expect(res.status).toBe(404);
  });

  it("el servidor aplica las entradas y manda instantáneas", async () => {
    const { a, b } = await friendlyPair();
    const snaps = collect<SnapshotMessage>(a, MSG.SNAPSHOT);
    await until(() => snaps.some((s) => s.state.phase === "play"), 5000, "saque");
    const x0 = snaps[snaps.length - 1]!.state.players[0].x;
    await sendInputs(a, Input.RIGHT, 20);
    const last = snaps[snaps.length - 1]!;
    expect(last.state.players[0].x).toBeGreaterThan(x0 + 50);
    expect(last.ack[0]).toBeGreaterThan(10);
    expect(snaps.length).toBeGreaterThan(10);
    await a.leave();
    await b.leave();
  });
});

describe("desconexiones", () => {
  it("si uno abandona a mitad de partido, gana el que se queda", async () => {
    const { a, b } = await friendlyPair();
    const endA = waitMessage<EndMessage>(a, MSG.END);
    await sleep(300);
    await b.leave(true);
    const end = await endA;
    expect(end.winner).toBe(0);
    expect(end.reason).toBe("forfeit");
    await a.leave();
  });

  it("si se cae y no vuelve a tiempo, gana el rival", async () => {
    const { a, b } = await friendlyPair();
    const opp = waitMessage<{ connected: boolean }>(a, MSG.OPPONENT);
    const endA = waitMessage<EndMessage>(a, MSG.END, 8000);
    await sleep(200);
    // Corte sin consentimiento (simula pérdida de red) y sin reconexión automática.
    (b as unknown as { reconnection: { enabled: boolean } }).reconnection.enabled = false;
    b.connection.close(4010, "corte");
    expect((await opp).connected).toBe(false);
    const end = await endA;
    expect(end.winner).toBe(0);
    expect(end.reason).toBe("forfeit");
    await a.leave();
  }, 15000);

  it("reconexión: vuelve dentro del plazo y el partido sigue", async () => {
    const { a, b, startB } = await friendlyPair();
    const snapsA = collect<SnapshotMessage>(a, MSG.SNAPSHOT);
    await sleep(300);
    const token = b.reconnectionToken;
    (b as unknown as { reconnection: { enabled: boolean } }).reconnection.enabled = false;
    b.connection.close(4010, "corte");
    await until(() => snapsA.some((s) => s.paused), 3000, "pausa por desconexión");
    const b2 = await ts.sdk().reconnect(token);
    const start2 = await waitMessage<StartMessage>(b2, MSG.START);
    expect(start2.side).toBe(startB.side);
    await until(() => snapsA.length > 0 && !snapsA[snapsA.length - 1]!.paused, 3000, "reanudación");
    await a.leave();
    await b2.leave();
  }, 15000);
});

describe("anti-trampa", () => {
  it("un cliente que manda basura es expulsado y pierde", async () => {
    const { a, b } = await friendlyPair();
    const endA = waitMessage<EndMessage>(a, MSG.END);
    for (let k = 0; k < 40; k++) b.send(MSG.INPUT, { s: "x", i: 9999 });
    const end = await endA;
    expect(end.winner).toBe(0);
    expect(end.reason).toBe("forfeit");
    await a.leave();
  });
});

describe("cola clasificatoria", () => {
  it("empareja a dos jugadores con trofeos parecidos", async () => {
    const q1 = await ts.sdk().joinOrCreate("queue", { name: "Uno", character: "rayo" });
    const q2 = await ts.sdk().joinOrCreate("queue", { name: "Dos", character: "brasa" });
    expect(q1.roomId).toBe(q2.roomId);
    const [r1, r2] = await Promise.all([waitMessage<unknown>(q1, "matched"), waitMessage<unknown>(q2, "matched")]);
    const sdk1 = ts.sdk();
    const sdk2 = ts.sdk();
    const d1 = await sdk1.consumeSeatReservation(r1 as never);
    const s1p = waitMessage<StartMessage>(d1, MSG.START);
    const d2 = await sdk2.consumeSeatReservation(r2 as never);
    expect(d1.roomId).toBe(d2.roomId);
    const s1 = await s1p;
    expect(s1.ranked).toBe(true);
    expect(s1.vsBot).toBe(false);
    await q1.leave();
    await q2.leave();
    await d1.leave();
    await d2.leave();
  });

  it("si nadie aparece en el plazo, juega contra un bot", async () => {
    const q = await ts.sdk().joinOrCreate("queue", { name: "Solo", character: "rayo" });
    const reservation = await waitMessage<unknown>(q, "matched", 5000);
    const sdk = ts.sdk();
    const duel = await sdk.consumeSeatReservation(reservation as never);
    const start = await waitMessage<StartMessage>(duel, MSG.START);
    expect(start.vsBot).toBe(true);
    expect(start.side).toBe(0);
    expect(start.ranked).toBe(true);
    const snaps = collect<SnapshotMessage>(duel, MSG.SNAPSHOT);
    await until(() => snaps.some((s) => s.state.phase === "play"), 5000, "saque");
    const first = snaps.find((s) => s.state.phase === "play")!;
    await sleep(1200);
    const last = snaps[snaps.length - 1]!;
    expect(Math.abs(last.state.players[1].x - first.state.players[1].x)).toBeGreaterThan(5);
    await q.leave();
    await duel.leave();
  });
});
