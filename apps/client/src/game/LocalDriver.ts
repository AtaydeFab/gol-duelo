import { cloneMatch, createMatch, stepMatch, TICK_RATE, type MatchConfig, type MatchEvent, type MatchState } from "@gol/shared";
import type { InputSource } from "./controls";

export interface MatchDriver {
  readonly prev: MatchState;
  readonly cur: MatchState;
  readonly alpha: number;
  update(deltaMs: number): MatchEvent[];
  destroy(): void;
}

const STEP_MS = 1000 / TICK_RATE;

/** Simula el partido en el propio navegador con paso fijo de 30 ticks/s. */
export class LocalDriver implements MatchDriver {
  prev: MatchState;
  cur: MatchState;
  alpha = 0;
  private acc = 0;
  paused = false;

  constructor(
    readonly config: MatchConfig,
    private sources: [InputSource, InputSource],
  ) {
    this.cur = createMatch(config);
    this.prev = cloneMatch(this.cur);
  }

  update(deltaMs: number): MatchEvent[] {
    if (this.paused) return [];
    const events: MatchEvent[] = [];
    this.acc += Math.min(deltaMs, 250);
    while (this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.prev = cloneMatch(this.cur);
      stepMatch(this.cur, [this.sources[0].read(), this.sources[1].read()], this.config);
      events.push(...this.cur.events);
    }
    this.alpha = this.acc / STEP_MS;
    return events;
  }

  destroy(): void {
    for (const s of this.sources) s.destroy?.();
  }
}
