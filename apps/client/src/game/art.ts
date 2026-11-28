import Phaser from "phaser";
import { BALL_R, CHARACTERS, COSMETICS, getCharacter, getCosmetic, GOAL_HEIGHT, GOAL_LINE_L, PLAYER_R, type CharacterDef } from "@gol/shared";

/**
 * Todo el arte del juego se dibuja por código (sin imágenes externas).
 * Ver ASSETS.md.
 */

const CHAR_SIZE = PLAYER_R * 2 + 16;

export const charTextureKey = (id: string, outfit = "outfit_default") => (outfit === "outfit_default" ? `char-${id}` : `char-${id}-${outfit}`);
export const ballTextureKey = (id = "ball_classic") => (id === "ball_classic" ? "ball" : `ball-${id}`);

/** Personaje con un traje (lo genera la primera vez que se necesita). */
export function ensureCharTexture(scene: Phaser.Scene, id: string, outfit = "outfit_default"): string {
  const key = charTextureKey(id, outfit);
  const def = getCosmetic(outfit);
  if (!scene.textures.exists(key) && def && def.colors.length >= 2) {
    const base = getCharacter(id);
    const c = { ...base, palette: { ...base.palette, shirt: def.colors[0]!, shorts: def.colors[1]! } };
    makeTexture(scene, key, CHAR_SIZE, CHAR_SIZE, (g) => drawCharacter(g, c, CHAR_SIZE / 2, CHAR_SIZE / 2));
  }
  return scene.textures.exists(key) ? key : charTextureKey(id);
}

function drawBall(g: Phaser.GameObjects.Graphics, d: number, main: number, spots: number) {
  const c = d / 2;
  g.fillStyle(0x000000, 0.25);
  g.fillCircle(c + 1, c + 1, BALL_R);
  g.fillStyle(main, 1);
  g.fillCircle(c, c, BALL_R);
  g.fillStyle(spots, 1);
  const pent = (px: number, py: number, r: number) => {
    const pts: Phaser.Types.Math.Vector2Like[] = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      pts.push({ x: px + Math.cos(a) * r, y: py + Math.sin(a) * r });
    }
    g.fillPoints(pts, true);
  };
  pent(c, c, BALL_R * 0.32);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    pent(c + Math.cos(a) * BALL_R * 0.82, c + Math.sin(a) * BALL_R * 0.82, BALL_R * 0.22);
  }
  g.lineStyle(1.5, 0x333333, 1);
  g.strokeCircle(c, c, BALL_R);
}

function drawHair(g: Phaser.GameObjects.Graphics, c: CharacterDef, cx: number, cy: number, r: number) {
  g.fillStyle(c.palette.hair, 1);
  switch (c.hairStyle) {
    case "spiky":
      for (let i = -3; i <= 3; i++) {
        const bx = cx + i * r * 0.26;
        g.fillTriangle(bx - r * 0.18, cy - r * 0.55, bx + r * 0.18, cy - r * 0.55, bx + i * 2, cy - r * 1.18);
      }
      g.fillEllipse(cx, cy - r * 0.55, r * 1.8, r * 0.7);
      break;
    case "round":
      g.fillEllipse(cx, cy - r * 0.5, r * 1.95, r * 1.05);
      break;
    case "mohawk":
      for (let i = -2; i <= 2; i++) g.fillTriangle(cx + i * 7 - 7, cy - r * 0.8, cx + i * 7 + 7, cy - r * 0.8, cx + i * 7 + 4, cy - r * 1.3);
      g.fillRect(cx - 10, cy - r * 0.98, 20, r * 0.3);
      break;
    case "long":
      g.fillEllipse(cx, cy - r * 0.45, r * 2.05, r * 1.1);
      g.fillRect(cx - r * 1.02, cy - r * 0.45, r * 0.42, r * 1.0);
      break;
    case "cap":
      g.fillEllipse(cx, cy - r * 0.55, r * 1.9, r * 0.95);
      g.fillStyle(c.palette.shirt, 1);
      g.fillEllipse(cx, cy - r * 0.62, r * 1.95, r * 0.8);
      g.fillRoundedRect(cx + r * 0.3, cy - r * 0.42, r * 0.95, r * 0.18, 4);
      break;
    case "bald":
      g.fillStyle(0xffffff, 0.25);
      g.fillEllipse(cx - r * 0.3, cy - r * 0.6, r * 0.5, r * 0.25);
      break;
  }
}

/** Dibuja un personaje mirando a la derecha: torso con camiseta y cabeza grande. */
export function drawCharacter(g: Phaser.GameObjects.Graphics, c: CharacterDef, cx: number, cy: number, scale = 1) {
  const R = PLAYER_R * scale;
  // Torso
  g.fillStyle(c.palette.shirt, 1);
  g.fillRoundedRect(cx - R * 0.62, cy + R * 0.18, R * 1.24, R * 0.72, R * 0.3);
  g.fillStyle(c.palette.shorts, 1);
  g.fillRoundedRect(cx - R * 0.5, cy + R * 0.72, R * 1.0, R * 0.26, R * 0.1);
  g.fillStyle(0xffffff, 0.35);
  g.fillRect(cx - R * 0.08, cy + R * 0.25, R * 0.16, R * 0.45);
  // Cabeza
  const hr = R * 0.66;
  const hy = cy - R * 0.25;
  g.fillStyle(0x000000, 0.18);
  g.fillCircle(cx + 2, hy + 3, hr);
  g.fillStyle(c.palette.skin, 1);
  g.fillCircle(cx, hy, hr);
  // Oreja
  g.fillCircle(cx - hr * 0.9, hy + hr * 0.1, hr * 0.2);
  drawHair(g, c, cx, hy, hr);
  // Ojo (mira a la derecha)
  g.fillStyle(0xffffff, 1);
  g.fillEllipse(cx + hr * 0.45, hy - hr * 0.05, hr * 0.42, hr * 0.5);
  g.fillStyle(0x1b1b1b, 1);
  g.fillCircle(cx + hr * 0.55, hy - hr * 0.02, hr * 0.12);
  // Ceja
  g.lineStyle(3 * scale, 0x2b1d0e, 1);
  g.lineBetween(cx + hr * 0.25, hy - hr * 0.38, cx + hr * 0.7, hy - hr * 0.3);
  // Boca
  g.lineStyle(2.5 * scale, 0x6b2b1b, 1);
  g.beginPath();
  g.arc(cx + hr * 0.45, hy + hr * 0.35, hr * 0.2, 0.2, 1.6);
  g.strokePath();
}

export function makeTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

export function generateTextures(scene: Phaser.Scene) {
  for (const c of CHARACTERS) {
    makeTexture(scene, charTextureKey(c.id), CHAR_SIZE, CHAR_SIZE, (g) => drawCharacter(g, c, CHAR_SIZE / 2, CHAR_SIZE / 2));
  }

  makeTexture(scene, "shoe", 40, 22, (g) => {
    g.fillStyle(0x222222, 1);
    g.fillRoundedRect(2, 4, 34, 14, 7);
    g.fillStyle(0xffffff, 1);
    g.fillRect(8, 15, 24, 3);
  });

  const d = BALL_R * 2 + 4;
  for (const cos of COSMETICS.filter((x) => x.slot === "ball")) {
    makeTexture(scene, ballTextureKey(cos.id), d, d, (g) => drawBall(g, d, cos.colors[0] ?? 0xffffff, cos.colors[1] ?? 0x222222));
  }

  makeTexture(scene, "net", GOAL_LINE_L, GOAL_HEIGHT, (g) => {
    g.fillStyle(0xffffff, 0.08);
    g.fillRect(0, 0, GOAL_LINE_L, GOAL_HEIGHT);
    g.lineStyle(1, 0xffffff, 0.35);
    for (let x = 0; x <= GOAL_LINE_L; x += 12) g.lineBetween(x, 0, x, GOAL_HEIGHT);
    for (let y = 0; y <= GOAL_HEIGHT; y += 12) g.lineBetween(0, y, GOAL_LINE_L, y);
  });

  const chestColors: Record<string, [number, number]> = {
    wood: [0x8b5a2b, 0x5c3a1a],
    silver: [0xb8c4cc, 0x6c7a86],
    gold: [0xffc93c, 0xc68a00],
    magic: [0x9d4edd, 0x5a189a],
  };
  for (const [type, [main, dark]] of Object.entries(chestColors)) {
    makeTexture(scene, `chest-${type}`, 120, 100, (g) => {
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(60, 94, 100, 12);
      g.fillStyle(dark, 1);
      g.fillRoundedRect(10, 40, 100, 52, 8);
      g.fillStyle(main, 1);
      g.fillRoundedRect(14, 44, 92, 44, 6);
      g.fillStyle(dark, 1);
      g.fillRoundedRect(8, 14, 104, 34, { tl: 24, tr: 24, bl: 4, br: 4 });
      g.fillStyle(main, 1);
      g.fillRoundedRect(12, 18, 96, 26, { tl: 20, tr: 20, bl: 2, br: 2 });
      g.fillStyle(0xffd23f, 1);
      g.fillRect(52, 12, 16, 80);
      g.fillStyle(0x3a2a10, 1);
      g.fillRoundedRect(54, 44, 12, 16, 3);
      g.fillStyle(0xffffff, 0.25);
      g.fillRoundedRect(18, 22, 30, 8, 4);
    });
  }

  makeTexture(scene, "particle", 8, 8, (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillCircle(4, 4, 4);
  });
}
