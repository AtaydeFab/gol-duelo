# PENDIENTES DEL DUEÑO

Cosas que solo tú puedes hacer. El código ya está preparado para cada una; aquí se explica qué falta y dónde poner el resultado.

Estado del proyecto: **las 14 fases están terminadas** y la versión `v1.0.0` está etiquetada. Lo que falta depende solo de ti y está en esta lista, en orden recomendado: 3 (Supabase) → 4 (servidor) → 5 (keystore) → 1 y 2 (Play Console y AdMob) → 6 y 7 (subir y probar).

| # | Pendiente | Estado | Dónde se usa |
|---|---|---|---|
| 1 | Cuenta de Google Play Console (pago único de 25 USD y verificación de identidad). | Pendiente | `PUBLICAR.md` |
| 2 | Cuenta de AdMob con perfil de pagos e información fiscal. | Pendiente | Variables `ADMOB_*` |
| 3 | Proyecto de Supabase y sus llaves. | Pendiente | `.env` (`VITE_SUPABASE_*`, `SUPABASE_*`) |
| 4 | Cuenta de Oracle Cloud y subdominio de DuckDNS. | Pendiente | `DEPLOY.md` |
| 5 | Generar el keystore con `scripts/create-keystore.sh`, guardarlo en un lugar seguro y subir sus valores a GitHub Secrets. | Pendiente | `android.yml` |
| 6 | Descargar el AAB de GitHub Actions y subirlo a la Play Console. | Pendiente | `PUBLICAR.md` |
| 7 | Prueba cerrada con al menos 12 testers durante 14 días seguidos y después solicitar producción. | Pendiente | `PUBLICAR.md` |

## Cómo configurar Supabase (pendiente 3)

1. Crea un proyecto gratis en https://supabase.com (región cercana a tus jugadores).
2. **Authentication → Sign In / Providers**: activa *Allow anonymous sign-ins* y el proveedor **Google** (necesitas un ID de cliente OAuth de Google Cloud; en *Authorized redirect URIs* pon `https://TU-PROYECTO.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration**: agrega como *Redirect URLs* tu dominio web y `com.ataydefab.golduelo://login`.
4. Aplica el esquema: instala la CLI (`npm i -g supabase`), luego `supabase link --project-ref TU-PROYECTO` y `supabase db push` desde la raíz del repositorio. (También puedes pegar `supabase/migrations/*.sql` en el SQL Editor, en orden.)
5. Copia los valores a tu `.env` (ver `.env.example`):
   - `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (Project Settings → API). Son públicos.
   - `DATABASE_URL` (Project Settings → Database → Connection string, modo *Session pooler*) y `SUPABASE_URL`. **Secretos**: solo en el servidor y en GitHub Secrets, nunca en el cliente.
6. Sin estas llaves todo funciona en modo desarrollo (cuentas de invitado en memoria), pero el progreso se pierde al reiniciar el servidor.

## Cómo firmar la app (pendiente 5)

1. Ejecuta `./scripts/create-keystore.sh` (guarda el archivo `.jks` y la contraseña en un gestor de contraseñas y en una copia fuera de tu computadora).
2. Sube los 4 valores que imprime a GitHub → Settings → Secrets and variables → Actions → *Secrets*.
3. En la misma pantalla, pestaña *Variables*, crea `VITE_SERVER_URL` (p. ej. `wss://goldue.duckdns.org`), `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. Lanza **Actions → Android → Run workflow** (o crea un tag `v1.0.0`). El AAB firmado queda en los *Artifacts* del run.
5. Recomendado: en la Play Console activa *Play App Signing* (Google guarda la llave final; tu keystore queda como llave de subida).

## Cómo activar AdMob (pendiente 2)

1. Crea la app en https://admob.google.com (Android, enlazada a la ficha de Play cuando exista) y completa pagos e información fiscal.
2. Crea dos bloques: **Bonificado** (rewarded) e **Intersticial**.
3. En GitHub → Variables: `ADMOB_APP_ID` (ca-app-pub-…~…), `VITE_ADMOB_REWARDED_ID` y `VITE_ADMOB_INTERSTITIAL_ID` (ca-app-pub-…/…). Sin ellas se usan los IDs de prueba de Google (seguros para probar, no generan ingresos).
4. AdMob → Privacy & messaging: crea el mensaje de consentimiento **GDPR** (y el de estados de EE. UU. si aplica). La app ya lo muestra con Google UMP y ofrece "Privacidad de anuncios" en Ajustes cuando hace falta.
5. Publica `app-ads.txt` en tu sitio (GitHub Pages en `/docs/app-ads.txt`) con la línea que te da AdMob.

## Cómo activar las compras (Google Play Billing)

1. En la Play Console → Monetizar → Productos integrados, crea estos productos (los IDs deben coincidir): `remove_ads`, `gems_100`, `gems_550`, `gems_1200`, `pack_gold`, `pass_premium`. Los precios los pones tú ahí.
2. Google Cloud: crea una **cuenta de servicio**, descarga su JSON y, en Play Console → Usuarios y permisos, invítala con permiso para "Ver datos financieros" y "Gestionar pedidos y suscripciones".
3. Despliega la Edge Function: `./scripts/sync-edge.sh`, luego `supabase secrets set GOOGLE_SERVICE_ACCOUNT_JSON="$(cat cuenta.json)" ANDROID_PACKAGE_NAME=com.ataydefab.golduelo` y `supabase functions deploy validate-purchase`.
4. Las compras solo funcionan con la app instalada desde Play (prueba interna o cerrada) y con cuentas de prueba añadidas en "Pruebas de licencias".

## Cómo desplegar el servidor (pendiente 4)

Sigue `DEPLOY.md`: cuenta de Oracle Cloud (VM Ampere gratis), subdominio de DuckDNS, Docker + Caddy. Al final pon `VITE_SERVER_URL=wss://TU-SUBDOMINIO.duckdns.org` en las Variables de GitHub y vuelve a generar el AAB.
Tras el primer run del workflow **Servidor**, la imagen queda en GitHub → Packages → `gol-duelo-server`; hazla pública o usa `docker login ghcr.io` en la VM.

## Publicación (pendientes 1, 6 y 7)

Sigue `PUBLICAR.md`. Resumen: cuenta de Play Console (25 USD), crear la app, subir el AAB del workflow **Android**, rellenar la ficha con `store/`, los formularios con `store/PLAY_CONSOLE_RESPUESTAS.md`, crear los 6 productos, prueba cerrada con 12+ testers durante 14 días y luego pedir producción.

Opcional: si prefieres un correo de contacto en la política de privacidad en lugar de GitHub Issues, edítalo en `docs/privacidad.html` y `docs/privacy.html`.
