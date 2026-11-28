/** Datos de un jugador tal como los guarda la base de datos. */
export interface ChestRow {
  id: string;
  type: string;
  slot: number;
  state: "locked" | "unlocking";
  unlockAt: string | null;
}

export interface PassRow {
  seasonId: string;
  xp: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
}

export interface MissionRow {
  id: string;
  period: string;
  progress: number;
  claimed: boolean;
}

export interface PlayerData {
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
  chests: ChestRow[];
  passes: PassRow[];
  missions: MissionRow[];
}

/** Cambio atómico que aplica gd_apply (ver supabase/migrations). */
export interface Delta {
  coins?: number;
  gems?: number;
  trophies?: number;
  expect_trophies?: number;
  match?: { match_id: string; result: "win" | "loss" | "draw" };
  stats?: { wins?: number; losses?: number; draws?: number };
  characters?: { id: string; cards?: number; level_from?: number; level_to?: number }[];
  items?: string[];
  chest_add?: { type: string; slot: number };
  chest_unlock?: { id: string; unlock_at: string };
  chest_remove?: { id: string; require_ready?: boolean };
  pass?: { season_id: string; xp?: number; premium?: boolean; claim_free?: number; claim_premium?: number };
  missions?: { id: string; period: string; progress?: number; claim?: boolean }[];
  profile?: { no_ads?: boolean; selected_character?: string; equipped?: Record<string, string> };
  purchase?: { product_id: string; token: string; order_id?: string; raw?: unknown };
}

export interface ApplyResult {
  applied: boolean;
  reason?: "duplicate";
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

/** La operación chocó con otra (saldo insuficiente, cofre ya abierto, etc.). */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export interface Store {
  /** Crea el usuario si no existe (solo en modo desarrollo; en Supabase lo crea Auth). */
  ensureUser(userId: string): Promise<void>;
  getPlayer(userId: string): Promise<PlayerData | null>;
  apply(userId: string, opId: string, kind: string, delta: Delta): Promise<ApplyResult>;
  updateProfile(userId: string, patch: { displayName?: string; country?: string | null }): Promise<void>;
  leaderboard(opts: { country?: string | null; limit: number }): Promise<LeaderboardEntry[]>;
  rankOf(userId: string): Promise<{ global: number; country: number | null } | null>;
  findByFriendCode(code: string): Promise<{ userId: string; displayName: string } | null>;
  friends(userId: string): Promise<FriendEntry[]>;
  requestFriend(userId: string, friendId: string): Promise<void>;
  acceptFriend(userId: string, requesterId: string): Promise<void>;
  removeFriend(userId: string, otherId: string): Promise<void>;
  logEvent(userId: string | null, name: string, props: Record<string, unknown>): Promise<void>;
  /** Borra la cuenta y todos sus datos (derecho de supresión; requisito de Google Play). */
  deleteUser(userId: string): Promise<void>;
}
