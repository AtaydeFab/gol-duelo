/** Entrada de un jugador en un tick, codificada como máscara de bits. */
export const Input = {
  NONE: 0,
  LEFT: 1,
  RIGHT: 2,
  JUMP: 4,
  KICK: 8,
  POWER: 16,
} as const;

export const INPUT_MASK = 31;

export function isValidInput(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= INPUT_MASK;
}

export function makeInput(flags: { left?: boolean; right?: boolean; jump?: boolean; kick?: boolean; power?: boolean }): number {
  return (
    (flags.left ? Input.LEFT : 0) |
    (flags.right ? Input.RIGHT : 0) |
    (flags.jump ? Input.JUMP : 0) |
    (flags.kick ? Input.KICK : 0) |
    (flags.power ? Input.POWER : 0)
  );
}
