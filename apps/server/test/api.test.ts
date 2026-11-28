import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { MSG, type EndMessage, type StartMessage } from "@gol/shared";
import { SupabaseTokens, DevTokens } from "../src/auth";
import { MemoryStore } from "../src/data/MemoryStore";
import { GameService } from "../src/game/GameService";
import { startServer, waitMessage, sleep, type TestServer } from "./helpers";

let ts: TestServer;
let store: MemoryStore;
const base = () => `http://127.0.0.1:${ts.port}`;

async function api(path: string, opts: { token?: string; method?: string; body?: unknown } = {}) {
  const res = await fetch(base() + path, {
    method: opts.method ?? "GET",
    headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- respuestas JSON en pruebas
  return { status: res.status, data: (await res.json()) as Record<string, any> };
}

async function guest() {
  const r = await api("/api/auth/guest", { method: "POST" });
  expect(r.status).toBe(200);
  return r.data as { token: string; userId: string };
}

beforeAll(async () => {
  store = new MemoryStore();
  ts = await startServer({ store, config: { allowDevTokens: true, botAfterMs: 60_000 } });
});
afterAll(async () => {
  await ts.close();
});

describe("autenticación", () => {
  it("sin token o con token falso: 401", async () => {
    expect((await api("/api/me")).status).toBe(401);
    expect((await api("/api/me", { token: "dev.123.abc" })).status).toBe(401);
    expect((await api("/api/me", { token: "basura" })).status).toBe(401);
  });

  it("invitado de desarrollo: token válido y perfil creado", async () => {
    const g = await guest();
    const me = await api("/api/me", { token: g.token });
    expect(me.status).toBe(200);
    expect(me.data.id).toBe(g.userId);
    expect(me.data.league).toBe("bronze");
    expect(me.data.rank.global).toBeGreaterThan(0);
  });

  it("tokens de Supabase (HS256): válidos, caducados y de otro emisor", async () => {
    const secret = "super-secreto-de-prueba-con-32-caracteres!";
    const v = new SupabaseTokens({ url: "https://demo.supabase.co", jwtSecret: secret });
    const key = new TextEncoder().encode(secret);
    const sign = (claims: { iss?: string; exp?: number; aud?: string }) =>
      new SignJWT({ role: "authenticated" })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("11111111-1111-4111-8111-111111111111")
        .setIssuer(claims.iss ?? "https://demo.supabase.co/auth/v1")
        .setAudience(claims.aud ?? "authenticated")
        .setExpirationTime(claims.exp ?? Math.floor(Date.now() / 1000) + 3600)
        .sign(key);
    expect(await v.verify(await sign({}))).toBe("11111111-1111-4111-8111-111111111111");
    expect(await v.verify(await sign({ exp: Math.floor(Date.now() / 1000) - 10 }))).toBeNull();
    expect(await v.verify(await sign({ iss: "https://otro.supabase.co/auth/v1" }))).toBeNull();
    expect(await v.verify(await sign({ aud: "anon" }))).toBeNull();
    expect(await v.verify(undefined)).toBeNull();
  });

  it("tokens de desarrollo firmados: no se pueden falsificar", async () => {
    const a = new DevTokens("uno");
    const b = new DevTokens("dos");
    const g = await a.issueGuest();
    expect(await a.verify(g.token)).toBe(g.userId);
    expect(await b.verify(g.token)).toBeNull();
  });
});

describe("perfil", () => {
  it("cambiar nombre y país (con saneado y validación)", async () => {
    const g = await guest();
    const r = await api("/api/me", { token: g.token, method: "PATCH", body: { displayName: "  Ana<script>  ", country: "mx" } });
    expect(r.status).toBe(200);
    expect(r.data.displayName).toBe("Anascript");
    expect(r.data.country).toBe("MX");
    expect((await api("/api/me", { token: g.token, method: "PATCH", body: { country: "MEX" } })).status).toBe(400);
  });

  it("el cliente no puede mandar monedas ni trofeos por la API", async () => {
    const g = await guest();
    await api("/api/me", { token: g.token, method: "PATCH", body: { coins: 99999, trophies: 5000, gems: 10 } });
    const me = await api("/api/me", { token: g.token });
    expect(me.data.coins).toBe(0);
    expect(me.data.trophies).toBe(0);
    expect(me.data.gems).toBe(0);
  });
});

describe("ranking", () => {
  it("global y por país", async () => {
    const a = await guest();
    const b = await guest();
    await api("/api/me", { token: a.token, method: "PATCH", body: { country: "CL" } });
    await api("/api/me", { token: b.token, method: "PATCH", body: { country: "CL" } });
    await store.apply(a.userId, "seed", "test", { trophies: 900 });
    await store.apply(b.userId, "seed", "test", { trophies: 1200 });
    const global = await api("/api/leaderboard?limit=5");
    expect(global.data.entries[0].userId).toBe(b.userId);
    expect(global.data.entries[0].rank).toBe(1);
    const cl = await api("/api/leaderboard?country=cl");
    expect(cl.data.entries.map((e: { userId: string }) => e.userId)).toEqual([b.userId, a.userId]);
    expect((await api("/api/leaderboard?country=xyz")).status).toBe(400);
    const me = await api("/api/me", { token: a.token });
    expect(me.data.league).toBe("silver");
    expect(me.data.rank.country).toBe(2);
  });
});

describe("amigos", () => {
  it("agregar por código, aceptar y quitar", async () => {
    const a = await guest();
    const b = await guest();
    const codeB = (await api("/api/me", { token: b.token })).data.friendCode as string;
    expect((await api("/api/friends", { token: a.token, method: "POST", body: { code: "ZZZZZZZZ" } })).status).toBe(404);
    const add = await api("/api/friends", { token: a.token, method: "POST", body: { code: codeB } });
    expect(add.data.friends).toHaveLength(1);
    const listB = await api("/api/friends", { token: b.token });
    expect(listB.data.friends[0]).toMatchObject({ userId: a.userId, incoming: true, status: "pending" });
    await api("/api/friends/accept", { token: b.token, method: "POST", body: { userId: a.userId } });
    expect((await api("/api/friends", { token: a.token })).data.friends[0].status).toBe("accepted");
    await api("/api/friends/remove", { token: a.token, method: "POST", body: { userId: b.userId } });
    expect((await api("/api/friends", { token: b.token })).data.friends).toEqual([]);
    const self = await api("/api/friends", { token: a.token, method: "POST", body: { code: (await api("/api/me", { token: a.token })).data.friendCode } });
    expect(self.status).toBe(409);
  });
});

describe("trofeos por partido", () => {
  it("clasificatorio: el ganador suma, el perdedor resta, y no se cuenta dos veces", async () => {
    const a = await guest();
    const b = await guest();
    await store.apply(a.userId, "seed", "test", { trophies: 500 });
    await store.apply(b.userId, "seed", "test", { trophies: 500 });
    const q1 = await ts.sdk().joinOrCreate("queue", { token: a.token, character: "rayo" });
    const q2 = await ts.sdk().joinOrCreate("queue", { token: b.token, character: "rayo" });
    const [r1, r2] = await Promise.all([waitMessage(q1, "matched"), waitMessage(q2, "matched")]);
    const d1 = await ts.sdk().consumeSeatReservation(r1 as never);
    const s1 = waitMessage<StartMessage>(d1, MSG.START);
    const d2 = await ts.sdk().consumeSeatReservation(r2 as never);
    const start = await s1;
    expect(start.trophies).toEqual([500, 500]);
    const end = waitMessage<EndMessage>(d1, MSG.END);
    await sleep(200);
    await d2.leave();
    const e = await end;
    expect(e.winner).toBe(0);
    const rewards = e.rewards as [{ trophies: number } | null, { trophies: number } | null];
    expect(rewards[0]!.trophies).toBe(30);
    expect(rewards[1]!.trophies).toBe(-25);
    expect((await api("/api/me", { token: a.token })).data.trophies).toBe(530);
    expect((await api("/api/me", { token: b.token })).data.trophies).toBe(475);
    expect((await api("/api/me", { token: a.token })).data.wins).toBe(1);
    await q1.leave();
    await q2.leave();
    await d1.leave();
  });

  it("reportar el mismo partido dos veces no da recompensas dobles", async () => {
    const g = await guest();
    const svc = new GameService(store);
    const result = {
      roomId: "sala-repetida",
      ranked: true,
      vsBot: true,
      winner: 0 as const,
      score: [1, 0] as [number, number],
      reason: "finished" as const,
      players: [
        { userId: g.userId, name: "A", trophies: 0, characterLevel: 1, country: null, character: "rayo", isBot: false },
        { userId: null, name: "Bot", trophies: 0, characterLevel: 1, country: null, character: "canon", isBot: true },
      ] as const,
      durationTicks: 2700,
    };
    const first = await svc.report({ ...result, players: [result.players[0], result.players[1]] });
    const second = await svc.report({ ...result, players: [result.players[0], result.players[1]] });
    expect(first[0]).not.toBeNull();
    expect(second[0]).toBeNull();
    expect((await store.getPlayer(g.userId))!.trophies).toBe(30);
  });

  it("amistoso: no cambia trofeos", async () => {
    const a = await guest();
    const sdk = ts.sdk();
    const room = await sdk.create("duel", { friendly: true, token: a.token, character: "rayo" });
    const b = await guest();
    await sleep(100);
    const code = (room.state as { code: string }).code;
    const { roomId } = (await (await fetch(`${base()}/friendly/${code}`)).json()) as { roomId: string };
    const rb = await ts.sdk().joinById(roomId, { token: b.token });
    const end = waitMessage<EndMessage>(room, MSG.END);
    await sleep(200);
    await rb.leave();
    const e = await end;
    expect((e.rewards as [{ trophies: number }])[0].trophies).toBe(0);
    expect((await api("/api/me", { token: a.token })).data.trophies).toBe(0);
    await room.leave();
  });
});
