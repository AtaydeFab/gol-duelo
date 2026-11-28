import type { ServerConfig } from "./config";
import type { AuthService, ResultReporter } from "./services";

/** Servicios respaldados por Supabase (se completan en F6). Sin llaves, el servidor funciona en modo invitado. */
export async function createSupabaseServices(config: ServerConfig): Promise<{ auth?: AuthService; results?: ResultReporter }> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) return {};
  return {};
}
