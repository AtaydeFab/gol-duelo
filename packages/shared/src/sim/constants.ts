/** Geometría de la cancha y constantes físicas. Unidades: píxeles lógicos y segundos. */
export const TICK_RATE = 30;
export const SUBSTEPS = 2;
export const DT = 1 / (TICK_RATE * SUBSTEPS);

export const FIELD_W = 1280;
export const FIELD_H = 720;
export const GROUND_Y = 640;
export const CENTER_X = FIELD_W / 2;

export const GOAL_DEPTH = 80;
export const GOAL_HEIGHT = 210;
export const CROSSBAR_THICKNESS = 12;
/** Línea de gol izquierda (x) y derecha. */
export const GOAL_LINE_L = GOAL_DEPTH;
export const GOAL_LINE_R = FIELD_W - GOAL_DEPTH;

export const GRAVITY = 1900;

export const PLAYER_R = 42;
export const PLAYER_SPEED = 340;
export const PLAYER_ACCEL_GROUND = 3200;
export const PLAYER_ACCEL_AIR = 2000;
export const PLAYER_JUMP_V = 840;
export const PLAYER_START_OFFSET = 300;

export const BALL_R = 20;
export const BALL_GRAVITY = 1500;
export const BALL_REST_GROUND = 0.72;
export const BALL_REST_WALL = 0.8;
export const BALL_REST_PLAYER = 0.55;
export const BALL_AIR_DRAG = 0.12;
export const BALL_GROUND_FRICTION = 0.9;
export const BALL_MAX_SPEED = 1800;
/** Fracción de velocidad horizontal que conserva la pelota al botar. */
export const BALL_GROUND_IMPACT_KEEP = 0.86;

/** Patada: duración en ticks, ventana activa y enfriamiento. */
export const KICK_TICKS = 8;
export const KICK_ACTIVE_TICKS = 5;
export const KICK_COOLDOWN_TICKS = 12;
export const KICK_REACH = 36;
export const KICK_POWER = 860;
/** Componente vertical (hacia arriba) de la patada según si la pelota está baja o a media altura. */
export const KICK_LIFT_LOW = -0.75;
export const KICK_LIFT_HIGH = -0.25;
export const HEADER_POWER = 260;
export const CHILENA_POWER = 1150;

export const KICKOFF_TICKS = 45;
export const GOAL_PAUSE_TICKS = 75;
export const PENALTY_PAUSE_TICKS = 45;
export const PENALTY_ATTEMPT_TICKS = 150;
export const PENALTY_ROUNDS = 3;
export const PENALTY_SUDDEN_DEATH_ROUNDS = 5;

/** Ticks que la pelota puede quedar quieta sobre un travesaño antes de empujarla. */
export const STUCK_TICKS = 45;

export const secondsToTicks = (s: number): number => Math.round(s * TICK_RATE);
