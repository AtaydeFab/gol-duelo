/**
 * Prueba de carga: N clientes simulados (200 por defecto) contra un servidor local.
 *   pnpm --filter @gol/server load            → 200 clientes, 30 s
 *   pnpm --filter @gol/server load -- 100 15  → 100 clientes, 15 s
 * Mide latencia (ping/pong), instantáneas recibidas y CPU/memoria del servidor.
 * Falla si no se conectan todos, si la latencia p95 supera 150 ms o si la CPU pasa de 90 % de un núcleo.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import { MSG } from "@gol/shared";

const args = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
const CLIENTS = args[0] ?? 200;
const SECONDS = args[1] ?? 30;
const PORT = 2599;
const here = dirname(fileURLToPath(import.meta.url));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function health() {
  const r = await fetch(`http://127.0.0.1:${PORT}/health`);
  return (await r.json()) as { duels: number; cpuMicros: number; rssMb: number };
}

async function main() {
  const server = spawn(process.execPath, ["--import", "tsx", resolve(here, "../src/index.ts")], {
    env: { ...process.env, PORT: String(PORT), BOT_AFTER_MS: "60000", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" },
    stdio: ["ignore", "inherit", "inherit"],
  });
  try {
    for (let i = 0; ; i++) {
      try {
        await health();
        break;
      } catch {
        if (i > 100) throw new Error("El servidor no arrancó");
        await sleep(200);
      }
    }

    const rtts: number[] = [];
    let snapshots = 0;
    let errors = 0;
    const rooms: Room[] = [];
    const timers: ReturnType<typeof setInterval>[] = [];

    const t0 = Date.now();
    // Entran todos a la cola a la vez; el servidor los empareja en parejas.
    await Promise.all(
      Array.from({ length: CLIENTS }, async (_, k) => {
        try {
          const sdk = new ColyseusSDK(`ws://127.0.0.1:${PORT}`);
          const queue = await sdk.joinOrCreate("queue", { name: `Carga${k}`, character: "rayo" });
          queue.onMessage("queued", () => {});
          const reservation = await new Promise((res) => queue.onMessage("matched", res));
          const duel = await sdk.consumeSeatReservation(reservation as never);
          void queue.leave();
          rooms.push(duel);
          for (const type of [MSG.START, MSG.END, MSG.OPPONENT]) duel.onMessage(type, () => {});
          duel.onMessage(MSG.SNAPSHOT, () => snapshots++);
          duel.onMessage(MSG.PONG, (sent: number) => rtts.push(Date.now() - sent));
          let seq = 0;
          timers.push(
            setInterval(() => duel.send(MSG.INPUT, { s: ++seq, i: Math.floor(Math.random() * 16) }), 1000 / 30),
            setInterval(() => duel.send(MSG.PING, Date.now()), 1000),
          );
        } catch (e) {
          errors++;
          console.error(e);
        }
      }),
    );
    const connectMs = Date.now() - t0;
    const h0 = await health();
    const cpuStart = h0.cpuMicros;
    const wall0 = Date.now();
    await sleep(SECONDS * 1000);
    const h1 = await health();
    const cpuPct = ((h1.cpuMicros - cpuStart) / 1000 / (Date.now() - wall0)) * 100;
    for (const t of timers) clearInterval(t);
    await Promise.all(rooms.map((r) => r.leave().catch(() => 0)));

    rtts.sort((a, b) => a - b);
    const pct = (p: number) => rtts[Math.min(rtts.length - 1, Math.floor(rtts.length * p))] ?? NaN;
    const avg = rtts.reduce((a, b) => a + b, 0) / Math.max(1, rtts.length);
    const snapsPerClientSec = snapshots / Math.max(1, rooms.length) / SECONDS;
    console.log(`Clientes conectados: ${rooms.length}/${CLIENTS} (errores: ${errors}) en ${connectMs} ms`);
    console.log(`Duelos activos: ${h0.duels}`);
    console.log(`Latencia ping: media ${avg.toFixed(1)} ms, p50 ${pct(0.5)} ms, p95 ${pct(0.95)} ms, máx ${rtts[rtts.length - 1]} ms (${rtts.length} muestras)`);
    console.log(`Instantáneas por cliente: ${snapsPerClientSec.toFixed(1)}/s`);
    console.log(`CPU del servidor: ${cpuPct.toFixed(1)} % de un núcleo, memoria ${h1.rssMb} MB`);

    const fails: string[] = [];
    if (rooms.length !== CLIENTS) fails.push("no se conectaron todos");
    if (h0.duels < CLIENTS / 2) fails.push("faltan duelos");
    if (!(pct(0.95) <= 150)) fails.push("latencia p95 > 150 ms");
    if (cpuPct > 90) fails.push("CPU > 90 %");
    if (snapsPerClientSec < 10) fails.push("menos de 10 instantáneas/s por cliente");
    if (fails.length) {
      console.error("FALLO: " + fails.join(", "));
      process.exitCode = 1;
    } else {
      console.log("OK: prueba de carga superada");
    }
  } finally {
    server.kill("SIGTERM");
  }
}

await main();
process.exit(process.exitCode ?? 0);
