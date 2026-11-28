import pg from "pg";
import { loadConfig } from "./config";
import { createGameServer } from "./app";
import { PgStore } from "./data/PgStore";

const config = loadConfig();
let store;
if (config.databaseUrl) {
  const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, ssl: config.databaseUrl.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  store = new PgStore(pool);
} else {
  console.warn("Sin DATABASE_URL: se usa almacenamiento en memoria (el progreso se pierde al reiniciar).");
}
if (!config.supabaseUrl) console.warn("Sin SUPABASE_URL: solo se aceptan tokens de invitado de desarrollo.");

const server = createGameServer({ config, store });
await server.listen(config.port, "0.0.0.0");
console.log(`Gol Duelo: servidor escuchando en el puerto ${config.port}`);
