import Phaser from "phaser";
import { Input } from "@gol/shared";

export interface InputSource {
  read(): number;
  destroy?(): void;
}

type KeyMap = { left: string[]; right: string[]; jump: string[]; kick: string[]; power: string[] };

export const P1_KEYS: KeyMap = { left: ["A"], right: ["D"], jump: ["W"], kick: ["S", "SPACE"], power: ["E", "Q"] };
export const P2_KEYS: KeyMap = { left: ["LEFT"], right: ["RIGHT"], jump: ["UP"], kick: ["DOWN"], power: ["ENTER"] };
export const SOLO_KEYS: KeyMap = {
  left: ["A", "LEFT"],
  right: ["D", "RIGHT"],
  jump: ["W", "UP"],
  kick: ["S", "SPACE", "DOWN"],
  power: ["E", "Q", "ENTER"],
};

export class KeyboardSource implements InputSource {
  private keys: Record<keyof KeyMap, Phaser.Input.Keyboard.Key[]>;
  constructor(scene: Phaser.Scene, map: KeyMap) {
    const kb = scene.input.keyboard!;
    const make = (names: string[]) => names.map((n) => kb.addKey(n, true));
    this.keys = { left: make(map.left), right: make(map.right), jump: make(map.jump), kick: make(map.kick), power: make(map.power) };
  }
  read(): number {
    const down = (ks: Phaser.Input.Keyboard.Key[]) => ks.some((k) => k.isDown);
    return (
      (down(this.keys.left) ? Input.LEFT : 0) |
      (down(this.keys.right) ? Input.RIGHT : 0) |
      (down(this.keys.jump) ? Input.JUMP : 0) |
      (down(this.keys.kick) ? Input.KICK : 0) |
      (down(this.keys.power) ? Input.POWER : 0)
    );
  }
}

/** Combina varias fuentes (teclado + táctil) con OR. */
export class CombinedSource implements InputSource {
  constructor(private sources: InputSource[]) {}
  read(): number {
    let v = 0;
    for (const s of this.sources) v |= s.read();
    return v;
  }
  destroy(): void {
    for (const s of this.sources) s.destroy?.();
  }
}

/** Botones táctiles en pantalla con soporte multitáctil. */
export class TouchSource implements InputSource {
  private state = 0;
  private objects: Phaser.GameObjects.GameObject[] = [];
  private pointerMasks = new Map<number, number>();

  constructor(private scene: Phaser.Scene, opts: { onVibrate?: () => void } = {}) {
    scene.input.addPointer(3);
    const H = scene.scale.height;
    const W = scene.scale.width;
    const btn = (x: number, y: number, r: number, label: string, mask: number, color: number) => {
      const c = scene.add.circle(x, y, r, color, 0.28).setStrokeStyle(4, 0xffffff, 0.55).setScrollFactor(0).setDepth(100);
      const txt = scene.add.text(x, y, label, { fontFamily: "Arial Black, Arial", fontSize: `${Math.round(r * 0.6)}px`, color: "#ffffff" }).setOrigin(0.5).setDepth(101).setAlpha(0.85);
      c.setInteractive(new Phaser.Geom.Circle(r, r, r * 1.15), Phaser.Geom.Circle.Contains);
      c.on("pointerdown", (p: Phaser.Input.Pointer) => {
        this.pointerMasks.set(p.id, (this.pointerMasks.get(p.id) ?? 0) | mask);
        this.recompute();
        c.setFillStyle(color, 0.55);
        opts.onVibrate?.();
      });
      const release = (p: Phaser.Input.Pointer) => {
        const m = this.pointerMasks.get(p.id);
        if (m !== undefined) {
          this.pointerMasks.set(p.id, m & ~mask);
          this.recompute();
        }
        c.setFillStyle(color, 0.28);
      };
      c.on("pointerup", release);
      c.on("pointerout", release);
      this.objects.push(c, txt);
    };
    const globalUp = (p: Phaser.Input.Pointer) => {
      if (this.pointerMasks.delete(p.id)) this.recompute();
    };
    scene.input.on("pointerup", globalUp);
    this.objects.push({ destroy: () => scene.input.off("pointerup", globalUp) } as unknown as Phaser.GameObjects.GameObject);
    btn(95, H - 85, 62, "◀", Input.LEFT, 0x1d3557);
    btn(240, H - 85, 62, "▶", Input.RIGHT, 0x1d3557);
    btn(W - 95, H - 85, 66, "⚽", Input.KICK, 0xe63946);
    btn(W - 245, H - 85, 58, "▲", Input.JUMP, 0x2a9d8f);
    btn(W - 110, H - 230, 48, "★", Input.POWER, 0xf4a261);
  }

  private recompute() {
    let v = 0;
    for (const m of this.pointerMasks.values()) v |= m;
    this.state = v;
  }

  read(): number {
    return this.state;
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }
}

export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);
}
