# Power-ups

Toda la configuración vive en `packages/shared/src/config/powerups.json`. Se puede ajustar sin tocar código: duraciones, multiplicadores, probabilidad de aparición (`weight`), cada cuánto aparecen y cómo se llena la barra de habilidad. Al arrancar se valida el archivo (`validatePowerupsConfig`) y, si algo está mal, el juego y el servidor fallan con un mensaje claro.

| Id | Efecto | Objetivo |
|---|---|---|
| `sprint` | Corre más rápido | Propio |
| `powerShot` | La siguiente patada sale mucho más fuerte | Propio |
| `fireShot` | La siguiente patada es una bola de fuego rasante que aturde al rival que la toque | Propio |
| `freeze` | Congela al rival (no puede moverse ni patear) | Rival |
| `bigGoal` | Agranda la portería del rival | Rival |
| `smallGoal` | Encoge la portería propia | Propio |
| `superJump` | Salta más alto | Propio |
| `shield` | Barrera en la línea de gol propia | Propio |
| `magnet` | Atrae la pelota cercana hacia el pie | Propio |

Los power-ups llegan de dos formas:

1. **En la cancha**: aparecen flotando (el primero a los 10 s, luego cada 12 s) y se aplican al tocarlos.
2. **Barra de habilidad**: se llena con el tiempo, los toques y las patadas. Llena, el botón ★ activa la habilidad de tu personaje.

## Añadir uno nuevo

1. Agrega su id a `PowerupId` en `packages/shared/src/sim/types.ts` y a `KNOWN_POWERUPS` en `sim/powerups.ts`.
2. Agrega su bloque en `config/powerups.json` (`weight`, `durationSeconds`, `target` y sus parámetros).
3. Programa su efecto: los modificadores simples van en `sim/powerups.ts` (como `speedMultiplier`) y los que cambian la física en `sim/match.ts`.
4. Dale color, icono y nombre: `POWERUP_COLORS` y `POWERUP_ICONS` en `apps/client/src/game/MatchView.ts`, y la clave `power.<id>` en `apps/client/src/locales/*.json`.
5. Añade su prueba en `packages/shared/test/powerups.test.ts` y corre `pnpm sim` para revisar que no rompa el equilibrio.
