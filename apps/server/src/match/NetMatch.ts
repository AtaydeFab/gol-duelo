import {
  BotBrain,
  cloneMatch,
  createMatch,
  isValidInput,
  stepMatch,
  type BotProfile,
  type MatchConfig,
  type MatchEvent,
  type MatchState,
  type Side,
} from "@gol/shared";
import type { SnapshotMessage } from "@gol/shared";

/** Máximo de entradas en cola por jugador. Si se acumulan más, se descartan las viejas (el cliente va adelantado). */
export const MAX_QUEUE = 6;
/** Máximo de mensajes de entrada por segundo antes de marcar abuso. */
export const MAX_INPUTS_PER_SECOND = 45;
/** Infracciones permitidas antes de expulsar. */
export const MAX_VIOLATIONS = 20;

interface Seat {
  queue: { seq: number; input: number }[];
  lastSeq: number;
  lastInput: number;
  ackSeq: number;
  bot: BotBrain | null;
  /** Ventana para limitar la frecuencia de mensajes. */
  windowStart: number;
  windowCount: number;
  violations: number;
}

export type InputVerdict = "ok" | "invalid" | "stale" | "flood";

/**
 * Partido autoritativo en red, independiente de Colyseus.
 * Recibe entradas con número de secuencia, avanza la simulación a 30 ticks/s
 * y produce instantáneas para los clientes.
 */
export class NetMatch {
  readonly state: MatchState;
  private seats: [Seat, Seat];
  private pendingEvents: MatchEvent[] = [];
  paused = false;

  constructor(readonly config: MatchConfig) {
    this.state = createMatch(config);
    this.pendingEvents.push(...this.state.events);
    const seat = (): Seat => ({ queue: [], lastSeq: 0, lastInput: 0, ackSeq: 0, bot: null, windowStart: 0, windowCount: 0, violations: 0 });
    this.seats = [seat(), seat()];
  }

  setBot(side: Side, profile: BotProfile | 1 | 2 | 3, seed = 1): void {
    this.seats[side].bot = new BotBrain(side, profile, seed);
  }

  isBot(side: Side): boolean {
    return this.seats[side].bot !== null;
  }

  violations(side: Side): number {
    return this.seats[side].violations;
  }

  /** Registra una entrada recibida de un cliente. `nowMs` sirve para limitar la frecuencia. */
  pushInput(side: Side, msg: unknown, nowMs: number): InputVerdict {
    const seat = this.seats[side];
    if (nowMs - seat.windowStart >= 1000) {
      seat.windowStart = nowMs;
      seat.windowCount = 0;
    }
    seat.windowCount++;
    if (seat.windowCount > MAX_INPUTS_PER_SECOND) {
      seat.violations++;
      return "flood";
    }
    const m = msg as { s?: unknown; i?: unknown } | null;
    if (!m || typeof m !== "object" || !Number.isSafeInteger(m.s) || !isValidInput(m.i)) {
      seat.violations++;
      return "invalid";
    }
    const seq = m.s as number;
    if (seq <= seat.lastSeq) return "stale";
    seat.lastSeq = seq;
    seat.queue.push({ seq, input: m.i as number });
    if (seat.queue.length > MAX_QUEUE) seat.queue.splice(0, seat.queue.length - 2);
    return "ok";
  }

  private nextInput(side: Side): number {
    const seat = this.seats[side];
    if (seat.bot) {
      seat.lastInput = seat.bot.decide(this.state);
      return seat.lastInput;
    }
    const next = seat.queue.shift();
    if (next) {
      seat.lastInput = next.input;
      seat.ackSeq = next.seq;
    }
    // Sin entrada nueva se repite la última (lo mismo que predice el cliente).
    return seat.lastInput;
  }

  /** Avanza un tick. Devuelve los eventos de este tick. */
  tick(): MatchEvent[] {
    if (this.paused || this.state.phase === "ended") return [];
    const inputs: [number, number] = [this.nextInput(0), this.nextInput(1)];
    stepMatch(this.state, inputs, this.config);
    this.pendingEvents.push(...this.state.events);
    return this.state.events;
  }

  /** Construye la instantánea y vacía los eventos acumulados desde la anterior. */
  snapshot(): SnapshotMessage {
    const { events: _e, ...rest } = cloneMatch(this.state);
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return {
      state: rest,
      ack: [this.seats[0].ackSeq, this.seats[1].ackSeq],
      last: [this.seats[0].lastInput, this.seats[1].lastInput],
      events,
      paused: this.paused,
    };
  }

  /** Termina el partido dando la victoria a `winner` (abandono o desconexión). */
  forfeit(winner: Side): void {
    if (this.state.phase === "ended") return;
    this.state.phase = "ended";
    this.state.winner = winner;
    this.pendingEvents.push({ type: "ended", winner });
  }

  get ended(): boolean {
    return this.state.phase === "ended";
  }
}
