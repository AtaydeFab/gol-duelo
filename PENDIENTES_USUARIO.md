# PENDIENTES DEL DUEÑO

Cosas que solo tú puedes hacer. El código ya está preparado para cada una; aquí se explica qué falta y dónde poner el resultado.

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
