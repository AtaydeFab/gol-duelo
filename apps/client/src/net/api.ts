import { httpUrl } from "./client";
import { getToken, resetToken } from "./auth";
import { syncServerTime } from "../game/clock";

export interface PlayerView {
  id: string;
  displayName: string;
  country: string | null;
  friendCode: string;
  trophies: number;
  bestTrophies: number;
  coins: number;
  gems: number;
  wins: number;
  losses: number;
  draws: number;
  selectedCharacter: string;
  equipped: Record<string, string>;
  noAds: boolean;
  characters: Record<string, { level: number; cards: number }>;
  inventory: string[];
  chests: { id: string; type: string; slot: number; state: "locked" | "unlocking"; unlockAt: string | null }[];
  passes: { seasonId: string; xp: number; premium: boolean; claimedFree: number[]; claimedPremium: number[] }[];
  missions: { id: string; period: string; progress: number; claimed: boolean }[];
  league: string;
  nextLeague: { id: string; at: number } | null;
  rank: { global: number; country: number | null } | null;
  serverTime: string;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  country: string | null;
  trophies: number;
  character: string;
  rank: number;
}

export interface FriendEntry {
  userId: string;
  displayName: string;
  country: string | null;
  trophies: number;
  status: "pending" | "accepted";
  incoming: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export async function call<T>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.auth !== false) {
    const token = await getToken();
    if (!token) throw new ApiError(0, "offline");
    headers.authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(httpUrl() + path, { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError(0, "offline");
  }
  if (res.status === 401 && retry && opts.auth !== false) {
    await resetToken();
    return call<T>(path, opts, false);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error");
  return data;
}

/** Caché del perfil para pintar los menús sin esperar. */
let cachedMe: PlayerView | null = null;
const listeners = new Set<(p: PlayerView) => void>();

export function onProfile(fn: (p: PlayerView) => void): () => void {
  listeners.add(fn);
  if (cachedMe) fn(cachedMe);
  return () => listeners.delete(fn);
}

function publish(p: PlayerView): PlayerView {
  syncServerTime(p.serverTime);
  cachedMe = p;
  for (const l of listeners) l(p);
  return p;
}

export interface ChestContents {
  coins: number;
  gems: number;
  cards: { character: string; amount: number }[];
  cosmetic: string | null;
  gemsSpent: number;
}

export interface MissionView {
  id: string;
  kind: string;
  target: number;
  coins: number;
  passXp: number;
  period: string;
  scope: "daily" | "weekly";
  progress: number;
  claimed: boolean;
}

export interface PassReward {
  coins?: number;
  gems?: number;
  cards?: { character: string; amount: number };
  item?: string;
}

export interface PassView {
  season: { id: string; number: number; startsAt: string; endsAt: string };
  xp: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
  tier: number;
  xpPerTier: number;
  tiers: { free: PassReward; premium: PassReward }[];
}

let economyCache: import("@gol/shared").EconomyConfig | null = null;

export const api = {
  economy: async () => (economyCache ??= await call<import("@gol/shared").EconomyConfig>("/api/economy", { auth: false })),
  unlockChest: async (id: string) => publish(await call<PlayerView>("/api/chests/unlock", { method: "POST", body: { id } })),
  openChest: async (id: string, payGems = false) => {
    const r = await call<{ contents: ChestContents; player: PlayerView }>("/api/chests/open", { method: "POST", body: { id, payGems } });
    publish(r.player);
    return r.contents;
  },
  upgrade: async (id: string) => {
    const r = await call<{ level: number; player: PlayerView }>("/api/characters/upgrade", { method: "POST", body: { id } });
    publish(r.player);
    return r.level;
  },
  buy: async (id: string) => publish(await call<PlayerView>("/api/shop/buy", { method: "POST", body: { id } })),
  equip: async (id: string) => publish(await call<PlayerView>("/api/cosmetics/equip", { method: "POST", body: { id } })),
  missions: () => call<{ missions: MissionView[] }>("/api/missions"),
  claimMission: async (id: string) => {
    const r = await call<{ reward: { coins: number; passXp: number }; missions: MissionView[]; player: PlayerView }>("/api/missions/claim", { method: "POST", body: { id } });
    publish(r.player);
    return r;
  },
  pass: () => call<PassView>("/api/pass"),
  claimPass: async (tier: number, track: "free" | "premium") => {
    const r = await call<{ reward: PassReward; pass: PassView; player: PlayerView }>("/api/pass/claim", { method: "POST", body: { tier, track } });
    publish(r.player);
    return r;
  },
  deleteAccount: () => call<{ deleted: boolean }>("/api/me/delete", { method: "POST", body: { confirm: "BORRAR" } }),
  adReward: async (action: "coins" | "chest_now" | "chest_double" | "mission_reroll", target?: string) => {
    const r = await call<{ result: unknown; player: PlayerView }>("/api/ads/reward", { method: "POST", body: { action, target } });
    publish(r.player);
    return r.result;
  },
  selectCharacter: async (id: string) => publish(await call<PlayerView>("/api/characters/select", { method: "POST", body: { id } })),
  cached: () => cachedMe,
  me: async () => publish(await call<PlayerView>("/api/me")),
  updateMe: async (patch: { displayName?: string; country?: string | null }) => publish(await call<PlayerView>("/api/me", { method: "PATCH", body: patch })),
  leaderboard: (country?: string | null) => call<{ entries: LeaderboardEntry[] }>(`/api/leaderboard?limit=50${country ? `&country=${country}` : ""}`, { auth: false }),
  friends: () => call<{ friends: FriendEntry[] }>("/api/friends"),
  addFriend: (code: string) => call<{ friends: FriendEntry[] }>("/api/friends", { method: "POST", body: { code } }),
  acceptFriend: (userId: string) => call<{ friends: FriendEntry[] }>("/api/friends/accept", { method: "POST", body: { userId } }),
  removeFriend: (userId: string) => call<{ friends: FriendEntry[] }>("/api/friends/remove", { method: "POST", body: { userId } }),
  publish,
};
