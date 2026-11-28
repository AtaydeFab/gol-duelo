# PLAN.md — Juego de fútbol PvP gratis (nombre provisional: "Gol Duelo")

Este archivo es la guía maestra para Claude Code. Claude Code debe leerlo completo al iniciar cada sesión y trabajar fase por fase sin pedir confirmación.

## 0. Reglas de trabajo para Claude Code

- Trabaja de forma autónoma. No hagas preguntas: cuando haya que decidir algo, elige la opción más razonable, apúntala en `DECISIONES.md` (fecha, decisión, motivo) y sigue.
- Avanza en orden por las fases de la sección 6. Al terminar una fase: todas las pruebas en verde, commit, push y marcar la casilla en este archivo.
- Si una sesión se corta, la siguiente empieza leyendo PLAN.md, DECISIONES.md y BITACORA.md, y sigue con la primera casilla sin marcar.
- Lleva `BITACORA.md` con lo que hiciste en cada sesión y `PENDIENTES_USUARIO.md` con las cosas que solo el dueño puede hacer (cuentas, pagos, llaves). Nunca te detengas por ellas: deja todo listo con valores de ejemplo y variables de entorno, y sigue.
- No uses el nombre, logos, gráficos, personajes, sonidos ni textos de "Goal Battle" ni de MAGE Games. Solo se copian las mecánicas. Todo el arte y el sonido deben ser originales (dibujados por código o generados) o tener licencia libre CC0, como Kenney.nl. Registra el origen de cada asset en `ASSETS.md`.
- Nunca subas secretos al repositorio. Usa `.env.example` y GitHub Secrets.
- Antes de dar algo por terminado, demuéstralo con pruebas automatizadas.

## 1. Qué es el juego (funcionalidad a replicar)

Fútbol arcade 2D en vista lateral, partidos rápidos 1 vs 1 en tiempo real contra jugadores reales.

- Partido: dura 90 segundos. Gana quien meta más goles; si hay empate, se juega gol de oro de 30 s y luego penales o empate. Controles táctiles: izquierda, derecha, saltar, patear. La física es exagerada: rebotes, cabezazos y chilenas.
- Power-ups dentro del partido: aparecen en la cancha o se cargan con una barra. Ejemplos: sprint, tiro potente, tiro de fuego, congelar al rival, agrandar o encoger la portería, súper salto, escudo, imán de balón. Hay que dejarlo listo para meter más.
- Personajes y equipo: varios personajes con estadísticas (velocidad, salto, tiro, cabeza) y una habilidad especial. Suben de nivel con cartas y monedas. El jugador arma su plantilla y elige uno por partido.
- Progresión: trofeos y ligas (Bronce, Plata, Oro, Diamante, Leyenda). Se ganan o pierden trofeos por partido y el matchmaking usa los trofeos.
- Cofres: se ganan al vencer y se abren con temporizador. Contienen monedas, gemas, cartas y cosméticos.
- Cosméticos: trajes, balones, celebraciones de gol y estelas. Son solo visuales y no dan ventaja.
- Pase de temporada: hay una ruta gratis y una premium. Las temporadas duran 4 semanas y tienen misiones diarias y semanales.
- Social: jugar contra un amigo con código de sala, lista de amigos y ranking global y por país.
- Modos: rápido (PvP clasificatorio), amistoso (código de sala), entrenamiento contra la IA y tutorial.
- Bots: si no se encuentra rival en 8 segundos, se juega contra un bot de IA con nivel parecido. Esto es clave, porque al principio habrá pocos jugadores.
- Idiomas: español (principal) e inglés.

## 2. Modelo de negocio (gratis para el jugador)

- El juego es 100 % gratis y nunca es "pagar para ganar".
- Anuncios con AdMob:
  - Bonificados (el jugador decide verlos): duplicar cofre, abrir un cofre ya, reintentar misión, monedas extra.
  - Intersticiales: como máximo uno cada 3 partidos y nunca a mitad de partido.
  - Consentimiento con Google UMP.
- Compras opcionales con Google Play Billing:
  - "Quitar anuncios" (solo intersticiales).
  - Paquetes de cosméticos.
  - Pase de temporada premium.
  - Gemas, que solo sirven para cosméticos o para acelerar.
- Toda la economía (precios, recompensas, probabilidades de cofres) vive en un archivo de configuración del servidor, para ajustarla sin publicar una nueva versión.
- Las probabilidades de los cofres se muestran dentro del juego, porque las políticas de Google Play lo exigen.

## 3. Arquitectura y stack (decidido)

| Capa | Tecnología |
|---|---|
| Monorepo | pnpm workspaces + TypeScript estricto |
| `packages/shared` | Física 2D determinista propia, reglas del partido, tipos y configuración de economía. La usan cliente y servidor. |
| `apps/client` | Phaser 3 + Vite (juego), UI de menús en Phaser o HTML ligero |
| App Android | Capacitor (envuelve el cliente web) → AAB firmado |
| `apps/server` | Node + Colyseus. Servidor autoritativo a 30 ticks/s; el cliente hace predicción y el servidor reconcilia e interpola. |
| Datos / cuentas | Supabase (plan gratis): inicio de sesión anónimo + Google, Postgres con RLS. Tablas: profiles, characters, inventory, chests, trophies, season_pass, missions, friends, leaderboard, purchases. |
| Recompensas | Solo el servidor da monedas, cofres y trofeos (Edge Functions o servidor Colyseus con service key). El cliente nunca otorga nada. |
| Validación de compras | Edge Function que valida el token de compra con la Google Play Developer API |
| Hosting servidor de juego | VM "Always Free" de Oracle Cloud (ARM) con Docker + Caddy (TLS automático para wss), dominio gratis con DuckDNS |
| Política de privacidad / web | GitHub Pages (`/docs`) |
| CI/CD | GitHub Actions |
| Analítica / errores | Eventos básicos a Supabase y Sentry en plan gratis (opcional) |

Requisitos Android:
- targetSdk 36 (Android 16).
- minSdk 24.
- Compatible con páginas de memoria de 16 KB.
- Formato AAB.
- Orientación horizontal.
- ID de paquete: `com.ataydefab.golduelo` (cámbialo si cambia el nombre).

## 4. Pruebas (obligatorias en cada fase)

1. Unitarias (Vitest): física determinista, mismo input = mismo resultado, detección de gol, reglas de tiempo y empate, cada power-up, economía (que no se puedan dar recompensas dobles).
2. Servidor (pruebas de Colyseus): salas, matchmaking, reconexión, desconexión a mitad de partido (gana el que se queda), anti-trampa (velocidad o inputs imposibles).
3. Simulación con bots: 1,000 partidos bot contra bot sin errores. Debe ser equilibrado: ningún personaje gana más del 60 % de las veces.
4. Carga: 200 clientes simulados conectados a la vez contra el servidor local, midiendo latencia y CPU.
5. E2E (Playwright): tutorial, partido contra la IA, abrir cofre, comprar con moneda del juego, cambiar idioma. Además, capturas de pantalla automáticas.
6. Android: en GitHub Actions, emulador (android-emulator-runner) que instala el APK, abre la app y confirma que no truena.
7. Ninguna fase se cierra con pruebas en rojo.

## 5. CI/CD en GitHub Actions

- `ci.yml` (en cada push): lint, typecheck, pruebas unitarias, pruebas de servidor, simulación corta y build web.
- `android.yml` (manual y en cada tag `v*`):
  - Construye un AAB firmado con el keystore guardado en Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
  - Sube el AAB y el APK como artifacts.
  - Si no hay keystore en Secrets, construye uno de debug y escribe en el resumen que falta.
- `server.yml`: construye la imagen Docker del servidor y la publica en GHCR. Opcional: despliegue por SSH a la VM si existen los secrets `SERVER_HOST` y `SERVER_SSH_KEY`.
- Script `scripts/create-keystore.sh` para que el dueño genere su keystore una sola vez.

## 6. Fases (marcar al terminar)

- [x] F1. Monorepo, TypeScript, lint, Vitest, CI básico, README.
- [x] F2. Física y reglas en `shared` con pruebas. Partido local de 2 jugadores en el mismo navegador.
- [x] F3. IA del bot (3 niveles) y modo entrenamiento. Tutorial.
- [x] F4. Power-ups con pruebas, configurables por archivo.
- [x] F5. Servidor Colyseus: sala 1v1 autoritativa, predicción y reconciliación, reconexión, bot de respaldo a los 8 s, amistoso con código. Pruebas de servidor y de carga.
- [x] F6. Supabase: esquema SQL con migraciones y RLS, login anónimo + Google, perfil, trofeos, ligas, ranking global y por país.
- [x] F7. Personajes, niveles, cartas, monedas y gemas. Cofres con temporizador y probabilidades visibles. Solo el servidor otorga.
- [x] F8. Cosméticos, tienda con moneda del juego, misiones y pase de temporada.
- [x] F9. Arte y sonido originales o CC0, menús pulidos, animaciones, vibración, español e inglés.
- [x] F10. Capacitor Android: targetSdk 36, 16 KB, íconos, splash, horizontal. Workflow `android.yml` con AAB firmado y prueba en emulador.
- [x] F11. AdMob (IDs de prueba por defecto, reales por variable de entorno) + UMP. Google Play Billing (quitar anuncios, paquetes, pase premium) con validación en Edge Function.
- [x] F12. Despliegue del servidor: Dockerfile, docker-compose con Caddy, guía paso a paso `DEPLOY.md` para la VM de Oracle y DuckDNS, workflow `server.yml`.
- [x] F13. Material para Play Store en `/store`:
  - Ficha en español e inglés (título, descripción corta y larga).
  - Capturas generadas por Playwright, ícono de 512 px y gráfico destacado de 1024×500.
  - Política de privacidad en GitHub Pages.
  - Respuestas sugeridas para Seguridad de los datos, clasificación de contenido (público 13+, no dirigido a niños) y declaración de anuncios.
  - `PUBLICAR.md` con el paso a paso de la Play Console.
- [x] F14. Pasada final:
  - Todas las pruebas.
  - Simulación de 1,000 partidos.
  - Carga de 200 clientes.
  - Revisión de seguridad (RLS, nada de secretos en el cliente, el servidor valida todo).
  - Tag `v1.0.0`, AAB generado.

## 7. Lo que solo puede hacer el dueño (Claude Code lo lista en PENDIENTES_USUARIO.md)

1. Cuenta de Google Play Console (pago único de 25 USD, verificación de identidad).
2. Cuenta de AdMob, con perfil de pagos e información fiscal.
3. Proyecto en Supabase y sus llaves.
4. Cuenta de Oracle Cloud (pide tarjeta solo para verificar) y subdominio en DuckDNS.
5. Generar el keystore con el script y guardarlo en un lugar seguro (si se pierde, no se puede actualizar la app). Subir sus valores a GitHub Secrets.
6. Descargar el AAB de GitHub Actions y subirlo a la Play Console.
7. Prueba cerrada con al menos 12 testers durante 14 días seguidos (obligatorio en cuentas personales nuevas) y luego solicitar producción.
