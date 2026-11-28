/** Configuración del servidor desde variables de entorno (ver .env.example). */
export interface ServerConfig {
  port: number;
  /** Segundos que se espera a un jugador desconectado antes de darle la victoria al rival. */
  reconnectSeconds: number;
  /** Milisegundos en cola antes de jugar contra un bot. */
  botAfterMs: number;
  /** Ticks entre instantáneas (2 = 15 por segundo). */
  snapshotEvery: number;
  /** Conexión a Postgres de Supabase (usuario con permisos de servicio). Sin ella se usa memoria. */
  databaseUrl?: string;
  /** URL del proyecto Supabase, para verificar los tokens de los jugadores. */
  supabaseUrl?: string;
  /** Secreto JWT (solo proyectos antiguos con HS256). Si no se da, se usan las llaves públicas (JWKS). */
  supabaseJwtSecret?: string;
  /** Secreto para firmar tokens de invitado en modo desarrollo. */
  devTokenSecret?: string;
  /** Permite tokens de invitado de desarrollo (por defecto solo si no hay Supabase). */
  allowDevTokens: boolean;
  /** Solo pruebas E2E: habilita /api/test/* para preparar datos. Nunca en producción. */
  enableTestApi: boolean;
  /** Cuenta de servicio de Google (JSON) para validar compras en el propio servidor. */
  googleServiceAccountJson?: string;
  androidPackageName: string;
  /** Límite de peticiones por IP en la API (RATE_LIMIT=0 lo desactiva; solo para pruebas). */
  rateLimit: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const num = (v: string | undefined, def: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : def);
  const supabaseUrl = env.SUPABASE_URL || undefined;
  return {
    port: num(env.PORT, 2567),
    reconnectSeconds: num(env.RECONNECT_SECONDS, 15),
    botAfterMs: num(env.BOT_AFTER_MS, 8000),
    snapshotEvery: num(env.SNAPSHOT_EVERY, 2),
    databaseUrl: env.DATABASE_URL || undefined,
    supabaseUrl,
    supabaseJwtSecret: env.SUPABASE_JWT_SECRET || undefined,
    devTokenSecret: env.DEV_TOKEN_SECRET || undefined,
    allowDevTokens: env.ALLOW_DEV_TOKENS ? env.ALLOW_DEV_TOKENS === "1" : !supabaseUrl,
    enableTestApi: env.ENABLE_TEST_API === "1" && env.NODE_ENV !== "production",
    googleServiceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON || undefined,
    androidPackageName: env.ANDROID_PACKAGE_NAME || "com.ataydefab.golduelo",
    rateLimit: env.RATE_LIMIT !== "0",
  };
}
