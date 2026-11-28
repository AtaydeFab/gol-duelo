/** Configuración del servidor desde variables de entorno (ver .env.example). */
export interface ServerConfig {
  port: number;
  /** Segundos que se espera a un jugador desconectado antes de darle la victoria al rival. */
  reconnectSeconds: number;
  /** Milisegundos en cola antes de jugar contra un bot. */
  botAfterMs: number;
  /** Ticks entre instantáneas (2 = 15 por segundo). */
  snapshotEvery: number;
  supabaseUrl?: string;
  supabaseServiceKey?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const num = (v: string | undefined, def: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : def);
  return {
    port: num(env.PORT, 2567),
    reconnectSeconds: num(env.RECONNECT_SECONDS, 15),
    botAfterMs: num(env.BOT_AFTER_MS, 8000),
    snapshotEvery: num(env.SNAPSHOT_EVERY, 2),
    supabaseUrl: env.SUPABASE_URL || undefined,
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  };
}
