import type Phaser from "phaser";
import type { MatchState } from "@gol/shared";

/**
 * Ganchos de solo lectura para las pruebas E2E: localizar botones por nombre
 * (para hacer clic con el ratón real) y leer el estado del partido.
 */
export interface GolTestApi {
  activeScenes(): string[];
  buttonPos(name: string): { x: number; y: number } | null;
  match(): MatchState | null;
  texts(): string[];
  /** Solo pruebas: acelera el final del partido. */
  setTimeLeft(ticks: number): void;
  setScore(a: number, b: number): void;
  registry(key: string): unknown;
  fps(): number;
}

declare global {
  interface Window {
    __gol?: GolTestApi;
  }
}

function allObjects(game: Phaser.Game): Phaser.GameObjects.GameObject[] {
  const out: Phaser.GameObjects.GameObject[] = [];
  const walk = (list: Phaser.GameObjects.GameObject[]) => {
    for (const o of list) {
      out.push(o);
      const children = (o as Phaser.GameObjects.Container).list;
      if (Array.isArray(children)) walk(children);
    }
  };
  for (const s of game.scene.getScenes(true)) walk(s.children.list);
  return out;
}

export function installTestHooks(game: Phaser.Game): void {
  window.__gol = {
    activeScenes: () => game.scene.getScenes(true).map((s) => s.scene.key),
    buttonPos(name) {
      const obj = allObjects(game).find((o) => o.name === name && o.active) as (Phaser.GameObjects.Container & { visible: boolean }) | undefined;
      if (!obj || !obj.visible) return null;
      const m = obj.getWorldTransformMatrix();
      const canvas = game.canvas.getBoundingClientRect();
      const sx = canvas.width / game.scale.width;
      const sy = canvas.height / game.scale.height;
      return { x: canvas.left + m.tx * sx, y: canvas.top + m.ty * sy };
    },
    match() {
      for (const s of game.scene.getScenes(true)) {
        const fn = s.registry.get("match") as (() => MatchState) | undefined;
        if (fn) return fn();
      }
      return null;
    },
    setTimeLeft(ticks) {
      for (const s of game.scene.getScenes(true)) (s.registry.get("matchDebug") as { setTimeLeft?: (n: number) => void } | undefined)?.setTimeLeft?.(ticks);
    },
    setScore(a, b) {
      for (const s of game.scene.getScenes(true)) (s.registry.get("matchDebug") as { setScore?: (a: number, b: number) => void } | undefined)?.setScore?.(a, b);
    },
    fps: () => game.loop.actualFps,
    registry(key) {
      const v = game.registry.get(key);
      return typeof v === "function" ? (v as () => unknown)() : v;
    },
    texts: () =>
      allObjects(game)
        .filter((o) => o.type === "Text" && o.active)
        .map((o) => (o as Phaser.GameObjects.Text).text),
  };
}
