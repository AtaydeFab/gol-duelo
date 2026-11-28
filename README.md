# Gol Duelo

Fútbol arcade 2D en vista lateral: duelos 1 contra 1 en tiempo real, de 90 segundos, con física exagerada y power-ups. Gratis para jugar y sin pagar para ganar.

## Estructura

| Carpeta | Contenido |
|---|---|
| `packages/shared` | Física determinista, reglas del partido, IA, power-ups, economía y tipos. La usan el cliente y el servidor. |
| `apps/client` | Juego en Phaser 3 + Vite. Se empaqueta para Android con Capacitor. |
| `apps/server` | Servidor autoritativo con Colyseus (30 ticks/s). |

## Requisitos

- Node 22 o superior
- pnpm (se activa con `corepack enable`)

## Comandos

```bash
pnpm install
pnpm dev          # cliente en http://localhost:5173
pnpm dev:server   # servidor de juego en ws://localhost:2567
pnpm run check    # lint + typecheck + pruebas + build
pnpm test         # solo pruebas
```

## Documentos

- `PLAN.md`: plan maestro y fases.
- `DECISIONES.md`: decisiones técnicas y por qué se tomaron.
- `BITACORA.md`: qué se hizo en cada sesión.
- `PENDIENTES_USUARIO.md`: lo que solo puede hacer el dueño (cuentas, llaves, pagos).
- `ASSETS.md`: origen y licencia de cada recurso gráfico o de audio.
- `docs-dev/POWERUPS.md`: power-ups y cómo añadir uno nuevo.
- `DEPLOY.md`: desplegar el servidor en Oracle Cloud con Docker, Caddy y DuckDNS.
- `PUBLICAR.md`: publicar en Google Play paso a paso (material en `store/`).
- `SEGURIDAD.md`: revisión de seguridad.
- `docs/`: sitio de GitHub Pages (política de privacidad y borrado de cuenta).
