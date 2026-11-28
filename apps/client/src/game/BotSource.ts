import { BotBrain, type BotDifficulty, type BotProfile, type MatchState, type Side } from "@gol/shared";
import type { InputSource } from "./controls";

/** Fuente de entrada controlada por la IA. */
export class BotSource implements InputSource {
  private brain: BotBrain;
  constructor(
    side: Side,
    difficulty: BotDifficulty | BotProfile,
    private getState: () => MatchState,
    seed = Date.now() >>> 0,
  ) {
    this.brain = new BotBrain(side, difficulty, seed);
  }
  read(): number {
    return this.brain.decide(this.getState());
  }
}

/** Fuente que no hace nada (rival ausente en el tutorial). */
export class IdleSource implements InputSource {
  read(): number {
    return 0;
  }
}
