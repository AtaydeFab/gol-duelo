# BITÁCORA

## 2026-11-28 — Sesión 1
- F1: monorepo con pnpm workspaces (`packages/shared`, `apps/client`, `apps/server`), TypeScript estricto, ESLint, Vitest, workflow `ci.yml` y README.
- F2: física determinista (`packages/shared/src/sim`), reglas (90 s, gol de oro de 30 s, penales), barra de habilidad y efectos ya cableados en el motor. Cliente Phaser con estadio, personajes y pelota dibujados por código y partido local de 2 jugadores (WASD+S / flechas+↓). 26 pruebas unitarias y 1 E2E con capturas.
