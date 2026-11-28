/**
 * Simulación masiva bot contra bot.
 *   pnpm sim                → 1000 partidos
 *   pnpm sim -- 200         → 200 partidos
 * Falla (código 1) si algún partido da error o si algún personaje gana más del 60 %.
 */
import { CHARACTERS, runBotMatch, type BotDifficulty } from "../src/index";

const total = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 1000);
const ids = CHARACTERS.map((c) => c.id);
const wins: Record<string, number> = {};
const games: Record<string, number> = {};
for (const id of ids) {
  wins[id] = 0;
  games[id] = 0;
}
let draws = 0;
let goals = 0;
let golden = 0;
let penalties = 0;
let errors = 0;
const t0 = performance.now();

for (let i = 0; i < total; i++) {
  const a = ids[i % ids.length]!;
  const b = ids[Math.floor(i / ids.length + 1 + i) % ids.length]!;
  const diff = (1 + (i % 3)) as BotDifficulty;
  // Lado alterno para no favorecer a nadie.
  const swap = i % 2 === 1;
  const chars: [string, string] = swap ? [b, a] : [a, b];
  try {
    const r = runBotMatch({ characters: chars, difficulty: [diff, diff], seed: 1000 + i });
    goals += r.score[0] + r.score[1];
    if (r.period === "golden") golden++;
    if (r.period === "penalties") penalties++;
    if (chars[0] === chars[1]) continue;
    games[chars[0]]!++;
    games[chars[1]]!++;
    if (r.winner === null) draws++;
    else wins[chars[r.winner]]!++;
  } catch (e) {
    errors++;
    console.error(e);
  }
}

const ms = performance.now() - t0;
console.log(`Partidos: ${total}  errores: ${errors}  empates: ${draws}  gol de oro: ${golden}  penales: ${penalties}`);
console.log(`Goles por partido: ${(goals / total).toFixed(2)}  tiempo: ${(ms / 1000).toFixed(1)} s (${(ms / total).toFixed(1)} ms/partido)`);
let worst = 0;
for (const id of ids) {
  const rate = games[id]! ? wins[id]! / games[id]! : 0;
  worst = Math.max(worst, rate);
  console.log(`  ${id.padEnd(10)} ${String(wins[id]).padStart(4)}/${String(games[id]).padStart(4)}  ${(rate * 100).toFixed(1)} %`);
}
if (errors > 0 || worst > 0.6) {
  console.error(errors > 0 ? "FALLO: hubo errores" : `FALLO: un personaje gana más del 60 % (${(worst * 100).toFixed(1)} %)`);
  process.exit(1);
}
console.log("OK: sin errores y ningún personaje supera el 60 %");
