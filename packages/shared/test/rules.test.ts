import { describe, expect, it } from "vitest";
import * as C from "../src/sim/constants";
import { ballInGoal, createMatch, penaltyOutcome, stepMatch, type MatchState, type MatchConfig } from "../src/index";
import { config, playing } from "./helpers";

function putBallInGoal(s: MatchState, side: 0 | 1) {
  s.ball.x = side === 0 ? 30 : C.FIELD_W - 30;
  s.ball.y = C.GROUND_Y - C.BALL_R;
  s.ball.vx = 0;
  s.ball.vy = 0;
}

function runUntil(s: MatchState, cfg: MatchConfig, pred: (s: MatchState) => boolean, max = 20000) {
  for (let i = 0; i < max && !pred(s); i++) stepMatch(s, [0, 0], cfg);
}

describe("goles", () => {
  it("detecta gol en cada portería", () => {
    const s = playing(config());
    putBallInGoal(s, 0);
    expect(ballInGoal(s)).toBe(0);
    putBallInGoal(s, 1);
    expect(ballInGoal(s)).toBe(1);
    s.ball.x = C.CENTER_X;
    expect(ballInGoal(s)).toBeNull();
  });

  it("la pelota sobre la línea (sin cruzarla completa) no es gol", () => {
    const s = playing(config());
    s.ball.x = C.GOAL_LINE_L;
    s.ball.y = C.GROUND_Y - C.BALL_R;
    expect(ballInGoal(s)).toBeNull();
  });

  it("gol en la portería izquierda suma al jugador 1 y reinicia con saque", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    putBallInGoal(s, 0);
    stepMatch(s, [0, 0], cfg);
    expect(s.score).toEqual([0, 1]);
    expect(s.events.some((e) => e.type === "goal" && e.scorer === 1)).toBe(true);
    expect(s.phase).toBe("pause");
    runUntil(s, cfg, (x) => x.phase === "kickoff");
    expect(s.ball.x).toBeLessThan(C.CENTER_X);
    expect(s.players[0].x).toBe(C.CENTER_X - C.PLAYER_START_OFFSET);
  });

  it("el reloj se detiene durante la pausa de gol", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    putBallInGoal(s, 1);
    stepMatch(s, [0, 0], cfg);
    const t = s.timeLeft;
    for (let i = 0; i < 10; i++) stepMatch(s, [0, 0], cfg);
    expect(s.timeLeft).toBe(t);
  });
});

describe("tiempo y empate", () => {
  it("el partido dura 90 segundos (2700 ticks)", () => {
    const cfg = config();
    expect(cfg.durationTicks).toBe(90 * C.TICK_RATE);
    expect(createMatch(cfg).timeLeft).toBe(2700);
  });

  it("al acabar el tiempo gana quien tiene más goles", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.score = [2, 1];
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    expect(s.phase).toBe("ended");
    expect(s.winner).toBe(0);
  });

  it("empate al final lleva a gol de oro de 30 s", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    expect(s.period).toBe("golden");
    expect(s.timeLeft).toBe(30 * C.TICK_RATE);
    expect(s.phase).toBe("kickoff");
  });

  it("el primer gol en gol de oro termina el partido", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.period = "golden";
    putBallInGoal(s, 1);
    stepMatch(s, [0, 0], cfg);
    expect(s.phase).toBe("ended");
    expect(s.winner).toBe(0);
  });

  it("sin gol en el gol de oro se pasa a penales", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.period = "golden";
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    expect(s.period).toBe("penalties");
    expect(s.penalty?.shooter).toBe(0);
  });

  it("sin penales configurados, el partido termina en empate", () => {
    const cfg = config({ powerupsEnabled: false, penalties: false });
    const s = playing(cfg);
    s.period = "golden";
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    expect(s.phase).toBe("ended");
    expect(s.winner).toBeNull();
  });

  it("sin gol de oro ni penales, el empate termina el partido", () => {
    const cfg = config({ powerupsEnabled: false, penalties: false, goldenGoalTicks: 0 });
    const s = playing(cfg);
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    expect(s.phase).toBe("ended");
    expect(s.winner).toBeNull();
  });

  it("una tanda de penales sin tiros termina en empate tras la muerte súbita", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.period = "golden";
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    runUntil(s, cfg, (x) => x.phase === "ended");
    expect(s.phase).toBe("ended");
    expect(s.winner).toBeNull();
    expect(s.penalty!.taken).toEqual([C.PENALTY_ROUNDS + C.PENALTY_SUDDEN_DEATH_ROUNDS, C.PENALTY_ROUNDS + C.PENALTY_SUDDEN_DEATH_ROUNDS]);
  });

  it("un penal anotado cuenta para el tirador", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.period = "golden";
    s.timeLeft = 1;
    stepMatch(s, [0, 0], cfg);
    runUntil(s, cfg, (x) => x.phase === "play");
    putBallInGoal(s, 1);
    stepMatch(s, [0, 0], cfg);
    expect(s.penalty!.goals).toEqual([1, 0]);
    expect(s.events.some((e) => e.type === "penalty" && e.scored)).toBe(true);
  });
});

describe("penaltyOutcome", () => {
  it("decide en cuanto es matemáticamente imposible empatar", () => {
    expect(penaltyOutcome({ goals: [2, 0], taken: [2, 2] })).toBe(0);
    expect(penaltyOutcome({ goals: [0, 2], taken: [3, 2] })).toBe(1);
    expect(penaltyOutcome({ goals: [1, 0], taken: [1, 1] })).toBeUndefined();
  });
  it("muerte súbita tras rondas regulares", () => {
    expect(penaltyOutcome({ goals: [2, 2], taken: [3, 3] })).toBeUndefined();
    expect(penaltyOutcome({ goals: [3, 2], taken: [4, 4] })).toBe(0);
    expect(penaltyOutcome({ goals: [3, 3], taken: [4, 3] })).toBeUndefined();
    expect(penaltyOutcome({ goals: [4, 4], taken: [8, 8] })).toBeNull();
  });
});
