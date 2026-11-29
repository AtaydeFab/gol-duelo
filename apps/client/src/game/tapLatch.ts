import { Input } from "@gol/shared";

/** Acciones de un toque: si se pulsan y sueltan entre dos ticks, igual cuentan. */
export const TAP_MASK = Input.JUMP | Input.KICK | Input.POWER;

/**
 * Guarda las pulsaciones de acciones de un toque hasta el siguiente `read()`.
 * Sin esto, un toque más corto que un cuadro (equipos lentos, CI) se perdía.
 */
export class TapLatch {
  private pending = 0;
  press(mask: number): void {
    this.pending |= mask & TAP_MASK;
  }
  /** Devuelve el estado actual más lo pulsado desde la última lectura. */
  take(held: number): number {
    const v = held | this.pending;
    this.pending = 0;
    return v;
  }
}
