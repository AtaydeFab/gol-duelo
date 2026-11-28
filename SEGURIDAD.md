# Revisión de seguridad (F14)

Fecha: 28 de noviembre de 2026. Alcance: cliente web/Android, servidor de juego, base de datos (Supabase), Edge Function de compras y CI/CD.

## Resultado

| Área | Estado | Cómo se verificó |
|---|---|---|
| RLS en todas las tablas | ✅ | 20 pruebas SQL en PGlite (`apps/server/test/db/schema.test.ts`): cada jugador solo lee sus filas; `anon` no lee perfiles; nadie del lado cliente puede insertar, cambiar saldos, niveles, cofres ni llamar a `gd_apply`. |
| Columnas editables por el cliente | ✅ | Solo `display_name` y `country` (GRANT por columna). Probado. |
| Funciones `security definer` | ✅ | `search_path` fijo, `revoke` a `public/anon/authenticated`, `gd_apply` solo para `service_role`. |
| Vista pública `leaderboard` | ✅ | Solo nombre, país, trofeos, personaje y rango. Probado que no expone monedas ni código de amigo. |
| Nada de secretos en el cliente | ✅ | Búsqueda en el bundle (`service_role`, `DATABASE_URL`, claves privadas, `GOOGLE_SERVICE_ACCOUNT`, keystore): sin coincidencias. El cliente solo recibe valores públicos `VITE_*` (URL y anon key de Supabase, IDs de AdMob). |
| Nada de secretos en git | ✅ | Revisión del historial completo con patrones de claves (JWT, llaves privadas, tokens de GitHub/AWS) y de archivos `.jks/.pem/.env`: sin coincidencias. `.gitignore` excluye `.env`, keystores y `keystore.properties`. |
| El servidor valida todo | ✅ | Física autoritativa (el cliente solo manda una máscara de 5 bits); entradas validadas, secuencia creciente, máx. 45 mensajes/s y expulsión tras 20 infracciones (pruebas en `netmatch.test.ts` y `rooms.test.ts`). Personaje y nivel se leen de la BD, no del cliente. |
| Recompensas solo del servidor | ✅ | Todas las escrituras pasan por `gd_apply` (atómica, idempotente por `op_id`, CHECK contra saldos negativos). Pruebas de "no recompensas dobles": partidos, cofres, mejoras, misiones, pase, compras. |
| Compras | ✅ | Validación con Google Play Developer API, compra ligada a la cuenta (`obfuscatedExternalAccountId`), token único en BD, consumo/confirmación tras acreditar. |
| Autenticación | ✅ | JWT de Supabase verificado con JWKS (emisor y audiencia); tokens de desarrollo firmados con HMAC y desactivados cuando hay Supabase. |
| Límite de peticiones HTTP | ✅ (nuevo en F14) | 120 peticiones/10 s por IP en la API, 5 cuentas de invitado/min y 20 búsquedas de código de sala/min. Pruebas en `ratelimit.test.ts`. |
| API de pruebas | ✅ | `/api/test/*` solo existe con `ENABLE_TEST_API=1` y nunca con `NODE_ENV=production` (la imagen Docker fija `production`). |
| Borrado de cuenta | ✅ (nuevo en F13) | En la app y por web; borra en cascada. Un token viejo ya no recrea la cuenta (probado). |
| Dependencias | ✅ | `pnpm audit --prod`: sin vulnerabilidades conocidas. |
| Datos personales | ✅ | Nombres filtrados (letras, números, espacio, `_ . -`), sin chat ni texto libre entre jugadores; amigos solo por código. |
| Transporte | ✅ | Caddy con TLS automático (`wss://`, HTTPS); Android sin tráfico en claro hacia el servidor en producción. |
| Copias de seguridad en Android | ✅ | `allowBackup=false` y reglas de extracción vacías: la sesión no se copia a otro dispositivo. |

## Riesgos aceptados y mejoras futuras

1. **Anuncios con recompensa sin verificación SSV de AdMob.** Un cliente modificado podría pedir la recompensa sin ver el anuncio. Está acotado por el límite diario del servidor (`ads.maxRewardedPerDay`, 10 × 25 monedas). Mejora: activar *Server-side verification* en AdMob con un endpoint que valide la firma ECDSA de Google.
2. **Reembolsos de Google Play.** Si alguien pide reembolso, lo comprado no se retira automáticamente. Mejora: *Real-time developer notifications* (Pub/Sub) o consulta periódica de `voidedpurchases` y marcar `purchases.state = 'refunded'`.
3. **Límites en memoria.** El limitador y los códigos de sala viven en un solo proceso. Si algún día se escala a varios procesos, moverlos a Redis (Colyseus ya lo soporta).
4. **CORS abierto (`*`).** Aceptable porque la autenticación va en la cabecera `Authorization` (no hay cookies).
5. **Colusión en amistosos/clasificatorias.** Dos cuentas pueden dejarse ganar; los amistosos no dan recompensas y los trofeos tienen tope por partido. Mejora: detección de patrones repetidos entre las mismas cuentas.
