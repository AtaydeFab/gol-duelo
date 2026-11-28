import type { Room } from "@colyseus/sdk";
import {
  cloneMatch,
  MSG,
  stepMatch,
  TICK_RATE,
  type EndMessage,
  type MatchEvent,
  type MatchState,
  type OpponentMessage,
  type Side,
  type SnapshotMessage,
  type StartMessage,
} from "@gol/shared";
import type { InputSource } from "./controls";
import type { MatchDriver } from "./LocalDriver";

const STEP_MS = 1000 / TICK_RATE;
/** Máximo de entradas sin confirmar que se re-simulan (≈1 s). */
const MAX_PENDING = 30;

/**
 * Partido en línea: el servidor es autoritativo. El cliente predice su propio
 * movimiento aplicando sus entradas al instante y, al llegar cada instantánea,
 * parte del estado del servidor y vuelve a aplicar las entradas aún no confirmadas
 * (reconciliación). El rival se predice repitiendo su última entrada conocida.
 */
export class NetDriver implements MatchDriver {
  prev: MatchState;
  cur: MatchState;
  alpha = 0;
  readonly side: Side;
  paused = false;
  opponentConnected = true;
  end: EndMessage | null = null;
  rtt = 0;
  private acc = 0;
  private seq = 0;
  private pending: { seq: number; input: number }[] = [];
  private oppLast = 0;
  private events: MatchEvent[] = [];
  private offs: (() => void)[] = [];
  private pingTimer: ReturnType<typeof setInterval>;

  constructor(
    private room: Room,
    readonly start: StartMessage,
    private input: InputSource,
    initial?: SnapshotMessage,
  ) {
    this.side = start.side;
    this.cur = null as unknown as MatchState;
    this.prev = this.cur;
    if (initial) this.onSnapshot(initial);
    this.offs.push(
      room.onMessage(MSG.SNAPSHOT, (s: SnapshotMessage) => this.onSnapshot(s)),
      room.onMessage(MSG.END, (e: EndMessage) => {
        this.end = e;
      }),
      room.onMessage(MSG.OPPONENT, (m: OpponentMessage) => {
        this.opponentConnected = m.connected;
      }),
      room.onMessage(MSG.PONG, (sent: number) => {
        this.rtt = performance.now() - sent;
      }),
      room.onMessage(MSG.START, () => {
        /* reenvío tras reconexión: el estado llega en la siguiente instantánea */
      }),
    );
    this.pingTimer = setInterval(() => this.room.send(MSG.PING, performance.now()), 2000);
  }

  get ready(): boolean {
    return this.cur !== null;
  }

  private onSnapshot(snap: SnapshotMessage): void {
    this.events.push(...snap.events);
    this.paused = snap.paused;
    const opp: Side = this.side === 0 ? 1 : 0;
    this.oppLast = snap.last[opp];
    const ack = snap.ack[this.side];
    while (this.pending.length && this.pending[0]!.seq <= ack) this.pending.shift();
    const server = { ...structuredClone(snap.state), events: [] } as MatchState;
    if (this.cur === null) {
      this.cur = server;
      this.prev = cloneMatch(server);
      return;
    }
    // Reconciliación: estado del servidor + entradas aún no confirmadas.
    const old = this.cur;
    const rebuilt = server;
    if (rebuilt.phase !== "ended") {
      for (const p of this.pending) {
        stepMatch(rebuilt, this.inputsFor(p.input), this.start.config);
        if ((rebuilt.phase as string) === "ended") break;
      }
    }
    rebuilt.events = [];
    // Suavizado: interpolar desde lo que se veía hacia el estado corregido.
    this.prev = cloneMatch(old);
    this.prev.tick = rebuilt.tick - 1;
    this.cur = rebuilt;
  }

  private inputsFor(mine: number): [number, number] {
    return this.side === 0 ? [mine, this.oppLast] : [this.oppLast, mine];
  }

  update(deltaMs: number): MatchEvent[] {
    const out = this.events;
    this.events = [];
    if (this.cur === null) return out;
    this.acc += Math.min(deltaMs, 250);
    while (this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      if (this.paused || this.cur.phase === "ended") continue;
      const input = this.input.read();
      const seq = ++this.seq;
      this.room.send(MSG.INPUT, { s: seq, i: input });
      this.pending.push({ seq, input });
      if (this.pending.length > MAX_PENDING) this.pending.shift();
      this.prev = cloneMatch(this.cur);
      stepMatch(this.cur, this.inputsFor(input), this.start.config);
      // Los eventos visibles (goles, fin) vienen del servidor; los predichos se descartan.
      this.cur.events = [];
    }
    this.alpha = this.acc / STEP_MS;
    return out;
  }

  destroy(): void {
    clearInterval(this.pingTimer);
    for (const off of this.offs) off();
    this.input.destroy?.();
    void this.room.leave().catch(() => 0);
  }
}
