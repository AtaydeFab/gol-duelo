# BITÁCORA

## 2026-11-28 — Sesión 1
- F1: monorepo con pnpm workspaces (`packages/shared`, `apps/client`, `apps/server`), TypeScript estricto, ESLint, Vitest, workflow `ci.yml` y README.
- F2: física determinista (`packages/shared/src/sim`), reglas (90 s, gol de oro de 30 s, penales), barra de habilidad y efectos ya cableados en el motor. Cliente Phaser con estadio, personajes y pelota dibujados por código y partido local de 2 jugadores (WASD+S / flechas+↓). 26 pruebas unitarias y 1 E2E con capturas.
- F3: IA del bot con 3 niveles, simulador masivo (`pnpm sim`), equilibrio de personajes, modo entrenamiento con dificultad, selector de personaje, pausa, vibración, tutorial guiado de 5 pasos. E2E del tutorial y del partido contra la IA.
- F4: validación del archivo de power-ups, 20 pruebas nuevas (cada efecto, aparición, caducidad, barra), iconos de efectos activos en el HUD, textos flotantes y guía `docs-dev/POWERUPS.md`. Bug de rodadura corregido.
