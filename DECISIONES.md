# DECISIONES

Registro de decisiones tomadas de forma autónoma (fecha, decisión, motivo).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-11-28 | pnpm 12 (vía Corepack, fijado en `packageManager`) y Node 22. | Es lo que hay instalado; fijarlo en package.json hace que CI use la misma versión. |
| 2026-11-28 | `packages/shared` se consume como código TS sin compilar (`exports` → `src/index.ts`). El servidor se empaqueta con esbuild. | Evita un paso de build intermedio; Vite, Vitest y tsx entienden TS directamente. |
| 2026-11-28 | Phaser 3.90 (no Phaser 4). | El plan pide Phaser 3; 3.90 es la última versión estable de esa rama. |
| 2026-11-28 | Vitest 3.2 + Vite 6 en lugar de las últimas mayores. | Versiones maduras y compatibles entre sí; menos riesgo de roturas. |
| 2026-11-28 | ESLint 9 con configuración plana y typescript-eslint. | Estándar actual; un solo archivo en la raíz para todo el monorepo. |
