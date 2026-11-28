import Phaser from "phaser";
import { play, unlockAudio } from "./audio";

export const FONT = "'Arial Black', 'Segoe UI', Arial, sans-serif";

export function textStyle(size: number, color = "#ffffff", extra: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.Types.GameObjects.Text.TextStyle {
  return { fontFamily: FONT, fontSize: `${size}px`, color, stroke: "#0b1d3a", strokeThickness: Math.max(2, Math.round(size / 8)), ...extra };
}

/** Botón redondeado reutilizable. */
export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: { width?: number; height?: number; color?: number; fontSize?: number; testId?: string } = {},
): Phaser.GameObjects.Container {
  const w = opts.width ?? 320;
  const h = opts.height ?? 72;
  const color = opts.color ?? 0x2a9d8f;
  const bg = scene.add.graphics();
  const draw = (hover: boolean) => {
    bg.clear();
    bg.fillStyle(0x000000, 0.3);
    bg.fillRoundedRect(-w / 2 + 3, -h / 2 + 6, w, h, 18);
    bg.fillStyle(hover ? Phaser.Display.Color.ValueToColor(color).lighten(12).color : color, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    bg.lineStyle(4, 0xffffff, 0.85);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 18);
  };
  draw(false);
  const txt = scene.add.text(0, 0, label, textStyle(opts.fontSize ?? 28)).setOrigin(0.5);
  const c = scene.add.container(x, y, [bg, txt]).setSize(w, h).setInteractive({ useHandCursor: true });
  c.on("pointerover", () => draw(true));
  c.on("pointerout", () => {
    draw(false);
    c.setScale(1);
  });
  c.on("pointerdown", () => c.setScale(0.95));
  c.on("pointerup", () => {
    c.setScale(1);
    unlockAudio();
    play("click");
    onClick();
  });
  // Entrada suave.
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, duration: 220, delay: Math.min(300, scene.children.length * 4) });
  if (opts.testId) c.setName(opts.testId);
  c.setData("label", txt);
  return c;
}
