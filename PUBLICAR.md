# Publicar Gol Duelo en Google Play

Paso a paso para la **Play Console**. Todo lo que puede generarse ya está en el repositorio:

| Material | Dónde está |
|---|---|
| AAB firmado | GitHub → Actions → **Android** → artifact `gol-duelo-aab` |
| Ficha (título, descripción corta y larga) | `store/listing/es-419/` y `store/listing/en-US/` |
| Capturas (1920×1080) | `store/screenshots/es/` y `store/screenshots/en/` |
| Ícono 512×512 | `store/graphics/icon-512.png` |
| Gráfico destacado 1024×500 | `store/graphics/feature-graphic-1024x500.png` |
| Política de privacidad | `https://ataydefab.github.io/gol-duelo/privacidad.html` |
| Página para borrar la cuenta | `https://ataydefab.github.io/gol-duelo/borrar-cuenta.html` |
| Respuestas de formularios | `store/PLAY_CONSOLE_RESPUESTAS.md` |

Para regenerar capturas: `cd apps/client && pnpm build && STORE_SHOTS=1 pnpm exec playwright test store-screenshots`.
Para regenerar ícono y gráficos: `cd apps/client && node scripts/gen-art.mjs`.

---

## 0. Antes de empezar (una sola vez)

1. **Cuenta de desarrollador**: https://play.google.com/console → pago único de 25 USD y verificación de identidad (puede tardar días).
2. **Servidor y base de datos** listos (ver `DEPLOY.md` y `PENDIENTES_USUARIO.md`): Supabase con las migraciones aplicadas y el servidor en `wss://…`.
3. **Variables de GitHub** (Settings → Secrets and variables → Actions → Variables): `VITE_SERVER_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `ADMOB_APP_ID`, `VITE_ADMOB_REWARDED_ID`, `VITE_ADMOB_INTERSTITIAL_ID`.
4. **Keystore** creado con `scripts/create-keystore.sh` y sus 4 secrets subidos.

## 1. Crear la app

1. Play Console → **Crear app**.
2. Nombre: `Gol Duelo: Fútbol 1 vs 1`, idioma predeterminado **Español (Latinoamérica) – es-419**, **Juego**, **Gratis**.
3. Acepta las declaraciones.

## 2. Generar el AAB

1. Sube la versión: en `apps/client/package.json` no hace falta; el workflow usa el número de ejecución como `versionCode` y el tag como `versionName`.
2. Crea un tag: `git tag v1.0.0 && git push origin v1.0.0` (o Actions → Android → *Run workflow*).
3. Descarga el artifact `gol-duelo-aab` del run y descomprímelo (`app-release.aab`).
4. Revisa el resumen del run: debe decir "✅ AAB firmado con el keystore de release".

## 3. Configurar la ficha (Crecer → Presencia en Play Store → Ficha principal)

1. Copia el título, la descripción breve y la completa de `store/listing/es-419/`.
2. Agrega la traducción **Inglés (Estados Unidos)** con `store/listing/en-US/`.
3. Sube el ícono, el gráfico destacado y las capturas de **teléfono** (y si quieres, las mismas para tablet de 7" y 10").
4. Categoría: **Deportes**. Correo de contacto: el tuyo. Sitio web: `https://ataydefab.github.io/gol-duelo/`.

## 4. Contenido de la app (Política → Contenido de la app)

Rellena cada formulario con `store/PLAY_CONSOLE_RESPUESTAS.md`: política de privacidad, acceso a la app, anuncios, clasificación de contenido, público objetivo (13+), seguridad de los datos, ID de publicidad y eliminación de cuentas.

## 5. Productos integrados (Monetizar → Productos)

Crea los productos con **exactamente** estos IDs y ponles precio:

| ID | Tipo en el código | Sugerencia de precio |
|---|---|---|
| `remove_ads` | No consumible | 2.99 USD |
| `gems_100` | Consumible | 0.99 USD |
| `gems_550` | Consumible | 4.99 USD |
| `gems_1200` | Consumible | 9.99 USD |
| `pack_gold` | No consumible | 3.99 USD |
| `pass_premium` | Consumible (uno por temporada) | 4.99 USD |

Luego configura la validación (Edge Function) como explica `PENDIENTES_USUARIO.md` → "Cómo activar las compras".

## 6. Prueba interna (opcional, inmediata)

1. **Probar y publicar → Pruebas → Prueba interna → Crear versión**.
2. Acepta **Play App Signing** (recomendado).
3. Sube `app-release.aab`, nota de la versión: "Primera versión".
4. Agrega tu correo como tester, guarda y publica. Instala desde el enlace de participación.
5. En **Configuración → Pruebas de licencias**, agrega tu correo para hacer compras de prueba sin cobro.

## 7. Prueba cerrada obligatoria (cuentas personales nuevas)

Google exige, para cuentas personales creadas después de nov-2023, una **prueba cerrada con al menos 12 testers durante 14 días seguidos** antes de pedir producción.

1. **Pruebas → Prueba cerrada → Crear pista** (p. ej. "Alfa").
2. Sube el mismo AAB (o uno más nuevo) y publica la versión.
3. Agrega una lista de correos (mínimo 12 personas reales; mejor 15 por si alguien se sale) o un Grupo de Google.
4. Comparte el enlace de participación. Cada tester debe **aceptar la invitación e instalar** la app, y mantenerla instalada los 14 días.
5. Pídeles que jueguen y den opiniones (Google valora que haya uso real). Publica actualizaciones si corriges cosas.

## 8. Solicitar producción

1. Cuando la consola lo permita (14 días con 12+ testers), ve a **Panel → Solicitar acceso a producción** y responde el cuestionario (cómo reclutaste testers, qué aprendiste, etc.).
2. Tras la aprobación: **Producción → Crear versión**, sube el AAB, elige países y envía a revisión.
3. La revisión suele tardar de 1 a 7 días.

## 9. Después del lanzamiento

- Cada actualización: crea un tag nuevo (`v1.0.1`), descarga el AAB y súbelo a la pista que corresponda.
- Ajusta la economía sin publicar versión editando `economy.json` en el servidor (ver `DEPLOY.md`).
- Revisa **Calidad → Android vitals** (bloqueos, ANR) y las opiniones.
