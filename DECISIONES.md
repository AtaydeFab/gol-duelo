# DECISIONES

Registro de decisiones tomadas de forma autónoma (fecha, decisión, motivo).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-11-28 | pnpm 12 (vía Corepack, fijado en `packageManager`) y Node 22. | Es lo que hay instalado; fijarlo en package.json hace que CI use la misma versión. |
| 2026-11-28 | `packages/shared` se consume como código TS sin compilar (`exports` → `src/index.ts`). El servidor se empaqueta con esbuild. | Evita un paso de build intermedio; Vite, Vitest y tsx entienden TS directamente. |
| 2026-11-28 | Phaser 3.90 (no Phaser 4). | El plan pide Phaser 3; 3.90 es la última versión estable de esa rama. |
| 2026-11-28 | Vitest 3.2 + Vite 6 en lugar de las últimas mayores. | Versiones maduras y compatibles entre sí; menos riesgo de roturas. |
| 2026-11-28 | ESLint 9 con configuración plana y typescript-eslint. | Estándar actual; un solo archivo en la raíz para todo el monorepo. |
| 2026-11-28 | Física propia a 30 ticks/s con 2 subpasos (dt = 1/60 s), solo con + − × ÷ y raíz cuadrada (sin trigonometría). | Esas operaciones son exactas en IEEE 754, así cliente y servidor obtienen el mismo resultado bit a bit. |
| 2026-11-28 | Cada jugador mira siempre hacia la portería rival (estilo "cabezones"). La chilena es una patada en el aire con la pelota por encima. | Controles simples para táctil (4 botones) y la mecánica del género. |
| 2026-11-28 | El reloj se detiene durante la celebración de gol. | Que celebrar no le quite tiempo a quien va perdiendo. |
| 2026-11-28 | Penales: 3 por jugador y hasta 5 rondas de muerte súbita; si siguen empatados, el partido queda en empate. Cada tiro dura 5 s y es fallado si el portero despeja la pelota más allá del medio campo. | El plan dice "penales o empate"; así se juegan con la misma física y los bots también pueden jugarlos. |
| 2026-11-28 | El arte se dibuja por código con Phaser Graphics y se convierte en texturas al iniciar. | Arte 100 % original, sin archivos externos ni licencias. El estadio se pinta una vez como textura para no redibujarlo cada cuadro. |
| 2026-11-28 | Ganchos de prueba de solo lectura en `window.__gol` (escenas activas, posición de botones, estado). | Playwright hace clic con el ratón real sobre el canvas sin depender de coordenadas fijas. |
| 2026-11-28 | Playwright 1.49.1. | Coincide con el Chromium ya descargado en la máquina; en CI se instala con `playwright install`. |
| 2026-11-28 | IA del bot en `shared` (`ai/bot.ts`) con 3 perfiles (fácil, normal, difícil) y `profileForSkill(0..1)` para niveles intermedios. Usa su propio RNG. | El servidor podrá usar el mismo bot como respaldo; no altera la simulación del rival. |
| 2026-11-28 | El bot decide roles (atacar, presionar, defender), conduce la pelota y solo tira desde cerca o bajo presión; antes de saltar simula si el salto alcanza la pelota. | Sin eso los bots se pasaban la pelota de portería a portería o saltaban sin sentido, y el equilibrio dependía de esos fallos. |
| 2026-11-28 | Las puntuaciones de los personajes ya no suman lo mismo: se ajustaron con `scripts/balance.ts` y `scripts/simulate.ts`. Resultado en 1000 partidos: todos entre 43 % y 58 %. | El plan exige que ninguno pase del 60 %; la velocidad y el tiro valen más que el salto. |
| 2026-11-28 | La bola de fuego ya no atraviesa al rival: lo aturde 0,4 s y se apaga. El escudo dura 2,5 s y el congelamiento 1,5 s. | Atravesar al rival hacía imparable al personaje con fuego (71 % de victorias). |
| 2026-11-28 | En el tutorial el rival queda quieto al fondo de la portería izquierda. | Así el jugador aprende sin presión y el tutorial es automatizable. |
| 2026-11-28 | `?renderer=canvas` fuerza Canvas 2D. | Para dispositivos o navegadores sin buena GPU. |
| 2026-11-28 | Power-ups en `config/powerups.json`, validado al arrancar con `validatePowerupsConfig`; los efectos se guardan como ticks restantes en cada jugador. | Ajustable sin tocar código y el estado sigue siendo serializable y determinista. |
| 2026-11-28 | Corregido: la pelota rodando perdía velocidad como si botara en cada subpaso. Ahora solo se frena al botar (vy > 60). | Bug encontrado por la prueba del escudo. El equilibrio se mantuvo (43–59 %). |
| 2026-11-28 | Colyseus 0.18 usando `@colyseus/core` + `@colyseus/ws-transport` (sin el paquete `colyseus`, que trae uWebSockets desde git). | pnpm bloquea dependencias desde git en subdependencias; el transporte `ws` es suficiente para 1v1. |
| 2026-11-28 | El estado del partido viaja como mensajes (instantáneas completas a 15/s con msgpack), no como Schema. El Schema solo guarda datos de la sala (código, jugadores, conexión). | La predicción necesita el estado exacto (floats completos) para re-simular igual que el servidor. |
| 2026-11-28 | Entradas con número de secuencia; el servidor aplica una por tick (cola de máximo 6) y confirma la última aplicada. El cliente re-simula las no confirmadas sobre cada instantánea; el rival se predice repitiendo su última entrada. | Predicción + reconciliación sencilla y robusta con la física determinista. |
| 2026-11-28 | Al caerse un jugador el partido se pausa hasta 15 s (`RECONNECT_SECONDS`). Si no vuelve, o si abandona, gana el que se queda. | Evita perder por un corte breve sin permitir que alguien se salve desconectándose. |
| 2026-11-28 | Anti-trampa: máscara de entrada validada (0..31), secuencias crecientes, máximo 45 mensajes/s; más de 20 infracciones = expulsión y derrota. La física siempre la calcula el servidor. | El cliente no puede mover más rápido ni otorgarse nada. |
| 2026-11-28 | Cola clasificatoria: ventana de trofeos de 100 que crece 60 por segundo de espera; a los 8 s (`BOT_AFTER_MS`) se juega contra un bot con nivel `0.15 + trofeos/3000`. Los partidos contra bot también cuentan trofeos. | Partidas rápidas con pocos jugadores y bots de dificultad parecida, como pide el plan. |
| 2026-11-28 | Amistosos: sala privada con código de 5 caracteres (sin 0/O/1/I) y `GET /friendly/:code` → id de sala. Expira a los 5 min sin rival. | Fácil de dictar y sin colisiones visibles. |
| 2026-11-28 | Pruebas de servidor con `pool: "threads"` en Vitest. | Colyseus llama a `process.send` cuando existe (integración con PM2) y rompe el canal de los workers por procesos. |
| 2026-11-28 | El servidor de juego se conecta a Postgres de Supabase con `DATABASE_URL` (node-postgres) en vez de usar la API REST con la service key. | Permite transacciones reales y probar exactamente el mismo código (`PgStore`) contra PGlite en CI. |
| 2026-11-28 | Toda escritura de economía pasa por la función SQL `gd_apply` (atómica, idempotente por `op_id`, con CHECK que impiden saldos negativos y condiciones para cofres, niveles, pase y misiones). Los clientes solo pueden leer sus filas y editar nombre y país. | "Solo el servidor otorga" y "no se pueden dar recompensas dobles" quedan garantizados por la base de datos, no solo por el código. |
| 2026-11-28 | `MemoryStore` implementa las mismas reglas que `gd_apply` y una batería de contrato se ejecuta contra ambos. | Desarrollo, E2E y CI funcionan sin Supabase y con el mismo comportamiento. |
| 2026-11-28 | Tokens: JWT de Supabase verificados con JWKS (o HS256 si se da `SUPABASE_JWT_SECRET`); sin Supabase, tokens de invitado firmados con HMAC que emite el servidor (`POST /api/auth/guest`). | Funciona igual en local y en producción; los tokens de invitado no se pueden falsificar. |
| 2026-11-28 | Inicio de sesión: anónimo automático y "Guardar con Google" vinculando la identidad (`linkIdentity`) para no perder el progreso. | Cero fricción al empezar y sin perder datos al pasar a Google. |
| 2026-11-28 | Ligas por trofeos: Bronce 0, Plata 400, Oro 1000, Diamante 1800, Leyenda 2800. Trofeos: ±30/−25 ajustados por la diferencia (±10 como máximo); bajo 200 trofeos se pierde la mitad. | Progresión clara; los nuevos no se frustran. |
| 2026-11-28 | Amigos por "código de amigo" de 8 caracteres; las solicitudes se aceptan desde la lista. | Sin buscar por nombre (evita acoso y exponer datos). |
