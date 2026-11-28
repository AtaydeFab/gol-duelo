import { CROSSBAR_THICKNESS, FIELD_W, GOAL_HEIGHT, GOAL_LINE_L, GOAL_LINE_R, GROUND_Y } from "./constants";
import type { Side } from "./types";

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Dirección de ataque: el jugador 0 ataca hacia la derecha (+1), el 1 hacia la izquierda (-1). */
export const attackDir = (side: Side): 1 | -1 => (side === 0 ? 1 : -1);

/** Caja del travesaño (techo de la portería) del lado indicado, según la altura actual de esa portería. */
export function crossbarBox(side: Side, goalHeight: number = GOAL_HEIGHT): Box {
  const yBottom = GROUND_Y - goalHeight;
  const y0 = yBottom - CROSSBAR_THICKNESS;
  return side === 0
    ? { x0: 0, y0, x1: GOAL_LINE_L + 6, y1: yBottom }
    : { x0: GOAL_LINE_R - 6, y0, x1: FIELD_W, y1: yBottom };
}

export interface CircleHit {
  nx: number;
  ny: number;
  depth: number;
}

/** Colisión círculo contra caja alineada. Devuelve la normal (de la caja hacia el círculo) y la penetración. */
export function circleVsBox(cx: number, cy: number, r: number, b: Box): CircleHit | null {
  const px = Math.max(b.x0, Math.min(cx, b.x1));
  const py = Math.max(b.y0, Math.min(cy, b.y1));
  const dx = cx - px;
  const dy = cy - py;
  const d2 = dx * dx + dy * dy;
  if (d2 > r * r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, ny: dy / d, depth: r - d };
  }
  // Centro dentro de la caja: sacar por el lado más cercano.
  const left = cx - b.x0;
  const right = b.x1 - cx;
  const top = cy - b.y0;
  const bottom = b.y1 - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === top) return { nx: 0, ny: -1, depth: top + r };
  if (m === bottom) return { nx: 0, ny: 1, depth: bottom + r };
  if (m === left) return { nx: -1, ny: 0, depth: left + r };
  return { nx: 1, ny: 0, depth: right + r };
}
