import { createEndpoint } from "@colyseus/core";
import { leagueFor, nextLeague } from "@gol/shared";
import { bearer } from "./auth";
import { clientIp, limits, type RateLimiter } from "./rateLimit";
import { ConflictError, type PlayerData } from "./data/types";
import { sanitizeName, services } from "./services";
import { economy } from "./game/economy";
import type { PlayerService } from "./game/PlayerService";
import { resolveProduct, type PurchaseVerifier } from "./game/purchases";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

interface Req {
  userId: string;
  body: Record<string, unknown>;
  query: URLSearchParams;
  params: Record<string, string>;
}

type Handler = (req: Req) => Promise<unknown>;

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function run(
  ctx: { request?: Request; headers?: Headers; body?: unknown; params?: Record<string, string> },
  handler: Handler,
  auth = true,
  limiter: RateLimiter = limits.api,
): Promise<Response> {
  try {
    const headers = ctx.request?.headers ?? ctx.headers ?? new Headers();
    if (!limiter.allow(clientIp(headers))) throw new HttpError(429, "rate_limited");
    let userId = "";
    if (auth) {
      const uid = await services().tokens.verify(bearer(headers));
      if (!uid) throw new HttpError(401, "unauthorized");
      userId = uid;
      await services().store.ensureUser(userId);
    }
    const url = new URL(ctx.request?.url ?? "http://x/");
    const body = (ctx.body && typeof ctx.body === "object" ? ctx.body : {}) as Record<string, unknown>;
    return json(await handler({ userId, body, query: url.searchParams, params: ctx.params ?? {} }));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status);
    if (e instanceof ConflictError) return json({ error: "conflict", detail: e.message }, 409);
    console.error(e);
    return json({ error: "internal" }, 500);
  }
}

const COUNTRY = /^[A-Z]{2}$/;

/** Vista pública del jugador para el cliente (sin nada que el cliente pueda usar para otorgarse cosas). */
export async function playerView(p: PlayerData) {
  const rank = await services().store.rankOf(p.id);
  const league = leagueFor(p.trophies);
  const next = nextLeague(p.trophies);
  return {
    ...p,
    league: league.id,
    nextLeague: next ? { id: next.id, at: next.minTrophies } : null,
    rank,
    serverTime: new Date().toISOString(),
  };
}

export async function loadPlayer(userId: string): Promise<PlayerData> {
  const p = await services().store.getPlayer(userId);
  if (!p) throw new HttpError(404, "not_found");
  return p;
}

/** Endpoints REST del juego. Todos (salvo invitado y ranking) exigen `Authorization: Bearer <token>`. */
export function apiEndpoints(players: PlayerService, extra: Record<string, ReturnType<typeof createEndpoint>> = {}, verifier: PurchaseVerifier | null = null) {
  const id = (body: Record<string, unknown>, key = "id") => {
    const v = body[key];
    if (typeof v !== "string" || v.length > 64) throw new HttpError(400, "bad_request");
    return v;
  };
  return {
    economy: createEndpoint("/api/economy", { method: "GET" }, async (ctx) => run(ctx, async () => economy(), false)),
    unlockChest: createEndpoint("/api/chests/unlock", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        await players.unlockChest(userId, id(body));
        return playerView(await loadPlayer(userId));
      }),
    ),
    openChest: createEndpoint("/api/chests/open", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const contents = await players.openChest(userId, id(body), { payGems: body.payGems === true });
        return { contents, player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    upgrade: createEndpoint("/api/characters/upgrade", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const r = await players.upgradeCharacter(userId, id(body));
        return { ...r, player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    buy: createEndpoint("/api/shop/buy", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        await players.buy(userId, id(body));
        return playerView(await loadPlayer(userId));
      }),
    ),
    equip: createEndpoint("/api/cosmetics/equip", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        await players.equip(userId, id(body));
        return playerView(await loadPlayer(userId));
      }),
    ),
    missions: createEndpoint("/api/missions", { method: "GET" }, async (ctx) => run(ctx, async ({ userId }) => ({ missions: await players.missions(userId) }))),
    claimMission: createEndpoint("/api/missions/claim", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const reward = await players.claimMission(userId, id(body));
        return { reward, missions: await players.missions(userId), player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    pass: createEndpoint("/api/pass", { method: "GET" }, async (ctx) => run(ctx, async ({ userId }) => players.pass(userId))),
    claimPass: createEndpoint("/api/pass/claim", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const track = body.track === "premium" ? "premium" : "free";
        const reward = await players.claimPassTier(userId, Number(body.tier), track);
        return { reward, pass: await players.pass(userId), player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    verifyPurchase: createEndpoint("/api/purchases/verify", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        if (!verifier) throw new HttpError(503, "billing_not_configured");
        const product = resolveProduct(body.productId);
        if (!product) throw new HttpError(400, "bad_product");
        const token = typeof body.purchaseToken === "string" ? body.purchaseToken : "";
        const r = await players.grantPurchase(userId, product, token, verifier);
        return { granted: true, ...r, player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    adReward: createEndpoint("/api/ads/reward", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const action = body.action;
        if (action !== "coins" && action !== "chest_now" && action !== "chest_double" && action !== "mission_reroll") throw new HttpError(400, "bad_action");
        const target = typeof body.target === "string" ? body.target : undefined;
        const result = await players.adReward(userId, action, target);
        return { result, player: await playerView(await loadPlayer(userId)) };
      }),
    ),
    selectCharacter: createEndpoint("/api/characters/select", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        await players.selectCharacter(userId, id(body));
        return playerView(await loadPlayer(userId));
      }),
    ),
    guest: createEndpoint("/api/auth/guest", { method: "POST" }, async (ctx) =>
      run(
        ctx,
        async () => {
          const tokens = services().tokens;
          if (!services().config.allowDevTokens || !tokens.issueGuest) throw new HttpError(403, "guest_disabled");
          const g = await tokens.issueGuest();
          await services().store.ensureUser(g.userId);
          return g;
        },
        false,
        limits.guest,
      ),
    ),
    me: createEndpoint("/api/me", { method: "GET" }, async (ctx) => run(ctx, async ({ userId }) => playerView(await loadPlayer(userId)))),
    updateMe: createEndpoint("/api/me", { method: "PATCH" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const patch: { displayName?: string; country?: string | null } = {};
        if (body.displayName !== undefined) patch.displayName = sanitizeName(body.displayName);
        if (body.country !== undefined) {
          if (body.country === null || body.country === "") patch.country = null;
          else if (typeof body.country === "string" && COUNTRY.test(body.country.toUpperCase())) patch.country = body.country.toUpperCase();
          else throw new HttpError(400, "bad_country");
        }
        await services().store.updateProfile(userId, patch);
        return playerView(await loadPlayer(userId));
      }),
    ),
    leaderboard: createEndpoint("/api/leaderboard", { method: "GET" }, async (ctx) =>
      run(
        ctx,
        async ({ query }) => {
          const country = query.get("country")?.toUpperCase() || null;
          if (country && !COUNTRY.test(country)) throw new HttpError(400, "bad_country");
          const limit = Math.max(1, Math.min(100, Number(query.get("limit") ?? 50) || 50));
          return { country, entries: await services().store.leaderboard({ country, limit }) };
        },
        false,
      ),
    ),
    deleteMe: createEndpoint("/api/me/delete", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        if (body.confirm !== "BORRAR") throw new HttpError(400, "confirmation_required");
        await services().store.deleteUser(userId);
        return { deleted: true };
      }),
    ),
    friends: createEndpoint("/api/friends", { method: "GET" }, async (ctx) => run(ctx, async ({ userId }) => ({ friends: await services().store.friends(userId) }))),
    addFriend: createEndpoint("/api/friends", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const code = typeof body.code === "string" ? body.code.trim() : "";
        if (!/^[0-9A-Za-z]{8}$/.test(code)) throw new HttpError(400, "bad_code");
        const other = await services().store.findByFriendCode(code);
        if (!other) throw new HttpError(404, "not_found");
        await services().store.requestFriend(userId, other.userId);
        return { friends: await services().store.friends(userId) };
      }),
    ),
    acceptFriend: createEndpoint("/api/friends/accept", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        if (typeof body.userId !== "string") throw new HttpError(400, "bad_request");
        await services().store.acceptFriend(userId, body.userId);
        return { friends: await services().store.friends(userId) };
      }),
    ),
    removeFriend: createEndpoint("/api/friends/remove", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        if (typeof body.userId !== "string") throw new HttpError(400, "bad_request");
        await services().store.removeFriend(userId, body.userId);
        return { friends: await services().store.friends(userId) };
      }),
    ),
    ...extra,
  };
}

export { run };
