import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { as, createUser, freshDb } from "./harness";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

let db: PGlite;

async function apply(user: string, op: string, kind: string, delta: unknown) {
  return as(db, "service_role", null, async () => {
    const r = await db.query<{ gd_apply: { applied: boolean } }>("select public.gd_apply($1, $2, $3, $4::jsonb)", [user, op, kind, JSON.stringify(delta)]);
    return r.rows[0]!.gd_apply;
  });
}

async function profile(user: string) {
  const r = await db.query<{ coins: number; gems: number; trophies: number; best_trophies: number; wins: number }>("select * from public.profiles where id = $1", [user]);
  return r.rows[0]!;
}

beforeEach(async () => {
  db = await freshDb();
  await createUser(db, A);
  await createUser(db, B);
});

describe("alta de usuario", () => {
  it("crea el perfil y el primer personaje automáticamente", async () => {
    const p = await profile(A);
    expect(p.trophies).toBe(0);
    const chars = await db.query("select * from public.characters where user_id = $1", [A]);
    expect(chars.rows).toHaveLength(1);
  });
});

describe("RLS", () => {
  it("cada jugador solo ve su propio perfil", async () => {
    const rows = await as(db, "authenticated", A, async () => (await db.query<{ id: string }>("select id from public.profiles")).rows);
    expect(rows.map((r) => r.id)).toEqual([A]);
  });

  it("anon no ve perfiles", async () => {
    await expect(as(db, "anon", null, () => db.query("select * from public.profiles"))).rejects.toThrow(/permission denied/);
  });

  it("no se pueden cambiar monedas, gemas ni trofeos desde el cliente", async () => {
    for (const col of ["coins", "gems", "trophies", "no_ads"]) {
      await expect(as(db, "authenticated", A, () => db.query(`update public.profiles set ${col} = ${col === "no_ads" ? "true" : "999"} where id = $1`, [A]))).rejects.toThrow(
        /permission denied/,
      );
    }
    expect((await profile(A)).coins).toBe(0);
  });

  it("sí se puede cambiar el nombre y el país propios", async () => {
    await as(db, "authenticated", A, () => db.query("update public.profiles set display_name = 'Ana', country = 'MX' where id = $1", [A]));
    const r = await db.query<{ display_name: string; country: string }>("select display_name, country from public.profiles where id = $1", [A]);
    expect(r.rows[0]).toEqual({ display_name: "Ana", country: "MX" });
  });

  it("no se puede cambiar el nombre de otro jugador", async () => {
    await as(db, "authenticated", A, () => db.query("update public.profiles set display_name = 'Hack' where id = $1", [B]));
    const r = await db.query<{ display_name: string }>("select display_name from public.profiles where id = $1", [B]);
    expect(r.rows[0]!.display_name).not.toBe("Hack");
  });

  it("el cliente no puede llamar a gd_apply ni insertar en tablas de economía", async () => {
    await expect(as(db, "authenticated", A, () => db.query("select public.gd_apply($1, 'x', 'hack', '{\"coins\": 1000}'::jsonb)", [A]))).rejects.toThrow(/permission denied/);
    await expect(as(db, "authenticated", A, () => db.query("insert into public.chests (user_id, type, slot) values ($1, 'gold', 0)", [A]))).rejects.toThrow(/permission denied/);
    await expect(as(db, "authenticated", A, () => db.query("insert into public.inventory (user_id, item_id) values ($1, 'ball_gold')", [A]))).rejects.toThrow(/permission denied/);
    await expect(as(db, "authenticated", A, () => db.query("update public.characters set level = 10 where user_id = $1", [A]))).rejects.toThrow(/permission denied/);
    await expect(as(db, "anon", null, () => db.query("select * from public.ledger"))).rejects.toThrow(/permission denied/);
  });

  it("el ranking es público y no expone datos privados", async () => {
    await apply(A, "m1", "match", { trophies: 50 });
    const rows = await as(db, "anon", null, async () => (await db.query<Record<string, unknown>>("select * from public.leaderboard order by global_rank")).rows);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.trophies).toBe(50);
    expect(Number(rows[0]!.global_rank)).toBe(1);
    expect(Object.keys(rows[0]!)).not.toContain("coins");
    expect(Object.keys(rows[0]!)).not.toContain("friend_code");
  });

  it("amigos: pedir, aceptar solo el receptor y listar", async () => {
    await as(db, "authenticated", A, () => db.query("insert into public.friends (user_id, friend_id) values ($1, $2)", [A, B]));
    // A no puede aceptar su propia solicitud.
    await as(db, "authenticated", A, () => db.query("update public.friends set status = 'accepted' where user_id = $1", [A]));
    expect((await db.query<{ status: string }>("select status from public.friends")).rows[0]!.status).toBe("pending");
    await as(db, "authenticated", B, () => db.query("update public.friends set status = 'accepted' where user_id = $1 and friend_id = $2", [A, B]));
    expect((await db.query<{ status: string }>("select status from public.friends")).rows[0]!.status).toBe("accepted");
    const list = await as(db, "authenticated", B, async () => (await db.query<{ friend_id: string; incoming: boolean }>("select * from public.gd_my_friends()")).rows);
    expect(list).toHaveLength(1);
    expect(list[0]!.friend_id).toBe(A);
    // No se puede crear una amistad en nombre de otro.
    await expect(as(db, "authenticated", A, () => db.query("insert into public.friends (user_id, friend_id) values ($1, $2)", [B, A]))).rejects.toThrow(/row-level security/);
  });

  it("buscar por código de amigo devuelve solo datos públicos", async () => {
    const code = (await db.query<{ friend_code: string }>("select friend_code from public.profiles where id = $1", [B])).rows[0]!.friend_code;
    const r = await as(db, "authenticated", A, async () => (await db.query<Record<string, unknown>>("select * from public.gd_find_by_friend_code($1)", [code.toLowerCase()])).rows);
    expect(r[0]!.user_id).toBe(B);
    expect(Object.keys(r[0]!).sort()).toEqual(["country", "display_name", "trophies", "user_id"]);
  });
});

describe("gd_apply", () => {
  it("aplica monedas y trofeos y registra el partido", async () => {
    const r = await apply(A, "match:room1", "match", { coins: 20, trophies: 30, stats: { wins: 1 }, match: { match_id: "room1", result: "win" } });
    expect(r.applied).toBe(true);
    const p = await profile(A);
    expect(p.coins).toBe(20);
    expect(p.trophies).toBe(30);
    expect(p.best_trophies).toBe(30);
    expect(p.wins).toBe(1);
  });

  it("la misma operación no se aplica dos veces (no hay recompensas dobles)", async () => {
    await apply(A, "match:room1", "match", { coins: 20 });
    const again = await apply(A, "match:room1", "match", { coins: 20 });
    expect(again).toEqual({ applied: false, reason: "duplicate" });
    expect((await profile(A)).coins).toBe(20);
  });

  it("no permite saldos negativos y no deja rastro si falla", async () => {
    await expect(apply(A, "buy:1", "shop", { coins: -10, items: ["ball_star"] })).rejects.toThrow(/check constraint/);
    expect((await profile(A)).coins).toBe(0);
    expect((await db.query("select * from public.inventory")).rows).toHaveLength(0);
    // Al fallar, la operación tampoco queda marcada como hecha.
    await apply(A, "grant", "test", { coins: 50 });
    expect((await apply(A, "buy:1", "shop", { coins: -10, items: ["ball_star"] })).applied).toBe(true);
  });

  it("los trofeos nunca bajan de cero", async () => {
    await apply(A, "m", "match", { trophies: -100, match: { match_id: "m", result: "loss" } });
    expect((await profile(A)).trophies).toBe(0);
  });

  it("no se puede comprar dos veces el mismo cosmético", async () => {
    await apply(A, "g", "test", { coins: 100 });
    await apply(A, "b1", "shop", { coins: -10, items: ["ball_star"] });
    await expect(apply(A, "b2", "shop", { coins: -10, items: ["ball_star"] })).rejects.toThrow(/duplicate key/);
    expect((await profile(A)).coins).toBe(90);
  });

  it("cofres: añadir, desbloquear y abrir una sola vez", async () => {
    await apply(A, "c1", "match", { chest_add: { type: "silver", slot: 0 } });
    await expect(apply(A, "c2", "match", { chest_add: { type: "silver", slot: 0 } })).rejects.toThrow(/duplicate key/);
    const id = (await db.query<{ id: string }>("select id from public.chests")).rows[0]!.id;
    // Abrir antes de tiempo falla.
    await expect(apply(A, "o0", "chest_open", { chest_remove: { id, require_ready: true }, coins: 10 })).rejects.toThrow(/cofre no disponible/);
    await apply(A, "u1", "chest_unlock", { chest_unlock: { id, unlock_at: new Date(Date.now() - 1000).toISOString() } });
    await expect(apply(A, "u2", "chest_unlock", { chest_unlock: { id, unlock_at: new Date().toISOString() } })).rejects.toThrow(/cofre no disponible/);
    await apply(A, "o1", "chest_open", { chest_remove: { id, require_ready: true }, coins: 10 });
    await expect(apply(A, "o2", "chest_open", { chest_remove: { id, require_ready: true }, coins: 10 })).rejects.toThrow(/cofre no disponible/);
    expect((await profile(A)).coins).toBe(10);
  });

  it("subir de nivel exige el nivel esperado (evita dobles mejoras)", async () => {
    await apply(A, "g", "test", { coins: 1000, characters: [{ id: "rayo", cards: 50 }] });
    await apply(A, "up1", "upgrade", { coins: -100, characters: [{ id: "rayo", cards: -10, level_from: 1, level_to: 2 }] });
    await expect(apply(A, "up2", "upgrade", { coins: -100, characters: [{ id: "rayo", cards: -10, level_from: 1, level_to: 2 }] })).rejects.toThrow(/conflicto/);
    const c = (await db.query<{ level: number; cards: number }>("select level, cards from public.characters where user_id = $1 and character_id = 'rayo'", [A])).rows[0]!;
    expect(c).toEqual({ level: 2, cards: 40 });
  });

  it("pase: no se reclama dos veces y el premium exige pase premium", async () => {
    await apply(A, "x", "match", { pass: { season_id: "s1", xp: 100 } });
    await apply(A, "f1", "pass", { pass: { season_id: "s1", claim_free: 1 }, coins: 10 });
    await expect(apply(A, "f1b", "pass", { pass: { season_id: "s1", claim_free: 1 }, coins: 10 })).rejects.toThrow(/no disponible/);
    await expect(apply(A, "p1", "pass", { pass: { season_id: "s1", claim_premium: 1 }, coins: 10 })).rejects.toThrow(/no disponible/);
    await apply(A, "buy", "purchase", { pass: { season_id: "s1", premium: true }, purchase: { product_id: "pass_premium", token: "tok1" } });
    await apply(A, "p1b", "pass", { pass: { season_id: "s1", claim_premium: 1 }, coins: 10 });
    expect((await profile(A)).coins).toBe(20);
  });

  it("misiones: progreso y una sola reclamación", async () => {
    await apply(A, "m1", "match", { missions: [{ id: "win3", period: "2026-11-28", progress: 3 }] });
    await apply(A, "c1", "mission", { missions: [{ id: "win3", period: "2026-11-28", claim: true }], coins: 50 });
    await expect(apply(A, "c2", "mission", { missions: [{ id: "win3", period: "2026-11-28", claim: true }], coins: 50 })).rejects.toThrow(/reclamada/);
    expect((await profile(A)).coins).toBe(50);
  });

  it("el mismo token de compra no se acredita dos veces", async () => {
    await apply(A, "p:tok", "purchase", { gems: 100, purchase: { product_id: "gems_100", token: "tok" } });
    await expect(apply(A, "p:tok2", "purchase", { gems: 100, purchase: { product_id: "gems_100", token: "tok" } })).rejects.toThrow(/duplicate key/);
    expect((await profile(A)).gems).toBe(100);
  });
});
