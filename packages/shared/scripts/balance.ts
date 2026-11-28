/** Matriz de equilibrio: % de victorias de cada personaje contra todos los demás.
 *   pnpm --filter @gol/shared exec tsx scripts/balance.ts [pu|nopu] [partidos por cruce] */
import { CHARACTERS, runBotMatch, type BotDifficulty } from "../src/index";
const ids = CHARACTERS.map((c) => c.id);
const pu = process.argv[2] !== "nopu";
const n = Number(process.argv[3] ?? 12);
const res: Record<string, number> = {};
for (const a of ids) {
  let w = 0, g = 0;
  for (const b of ids) {
    if (a === b) continue;
    for (let k = 0; k < n; k++) {
      const swap = k % 2 === 1;
      const d = (1 + (k % 3)) as BotDifficulty;
      const r = runBotMatch({ characters: swap ? [b, a] : [a, b], difficulty: [d, d], seed: 77 + k * 13, config: { powerupsEnabled: pu } });
      g++;
      if (r.winner === (swap ? 1 : 0)) w++;
    }
  }
  res[a] = Math.round((w / g) * 1000) / 10;
}
console.log(pu ? "con power-ups" : "sin power-ups", res);
