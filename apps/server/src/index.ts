import { loadConfig } from "./config";
import { createGameServer } from "./app";
import { createSupabaseServices } from "./supabase";

const config = loadConfig();
const extra = await createSupabaseServices(config);
const server = createGameServer({ config, ...extra });
await server.listen(config.port, "0.0.0.0");
console.log(`Gol Duelo: servidor escuchando en el puerto ${config.port}${extra.auth ? " (con Supabase)" : " (modo invitado)"}`);
