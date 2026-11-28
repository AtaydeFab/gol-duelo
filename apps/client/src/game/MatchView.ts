import Phaser from "phaser";
import {
  BALL_R,
  CROSSBAR_THICKNESS,
  FIELD_H,
  FIELD_W,
  GOAL_LINE_L,
  GOAL_LINE_R,
  GROUND_Y,
  KICK_TICKS,
  PLAYER_R,
  crossbarBox,
  goalHeight,
  attackDir,
  type MatchState,
  type PowerupId,
  type Side,
} from "@gol/shared";
import { ballTextureKey, ensureCharTexture } from "./art";
import { DEFAULT_EQUIPPED, getCosmetic } from "@gol/shared";

export type Cosmetics = Partial<Record<"outfit" | "ball" | "celebration" | "trail", string>>;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const POWERUP_COLORS: Record<PowerupId, number> = {
  sprint: 0xffd23f,
  powerShot: 0xe63946,
  fireShot: 0xff7b00,
  freeze: 0x48cae4,
  bigGoal: 0x8ac926,
  smallGoal: 0x6a4c93,
  superJump: 0x2a9d8f,
  shield: 0x90e0ef,
  magnet: 0x9d4edd,
};

export const POWERUP_ICONS: Record<PowerupId, string> = {
  sprint: "»",
  powerShot: "!",
  fireShot: "🔥",
  freeze: "❄",
  bigGoal: "⬛",
  smallGoal: "▪",
  superJump: "⇧",
  shield: "◈",
  magnet: "U",
};

/** Dibuja el estado del partido interpolando entre dos ticks. */
export class MatchView {
  private players: { body: Phaser.GameObjects.Image; shoe: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; aura: Phaser.GameObjects.Arc }[] = [];
  private ball: Phaser.GameObjects.Image;
  private ballShadow: Phaser.GameObjects.Ellipse;
  private goalParts: { net: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Rectangle; post: Phaser.GameObjects.Rectangle; shield: Phaser.GameObjects.Rectangle }[] = [];
  private pickups = new Map<number, Phaser.GameObjects.Container>();
  private trail: Phaser.GameObjects.Particles.ParticleEmitter;
  private ballAngle = 0;

  private trails: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  private cosmetics: [Cosmetics, Cosmetics];

  constructor(
    private scene: Phaser.Scene,
    characterIds: [string, string],
    cosmetics: [Cosmetics, Cosmetics] = [{}, {}],
    ballOwner: Side = 0,
  ) {
    const outfits = [cosmetics[0].outfit ?? DEFAULT_EQUIPPED.outfit, cosmetics[1].outfit ?? DEFAULT_EQUIPPED.outfit];
    // Mismo personaje y mismo traje: el visitante usa uniforme alternativo para distinguirlos.
    if (characterIds[0] === characterIds[1] && outfits[0] === outfits[1]) outfits[1] = outfits[0] === "outfit_night" ? "outfit_red" : "outfit_night";
    this.cosmetics = [
      { ...cosmetics[0], outfit: outfits[0] },
      { ...cosmetics[1], outfit: outfits[1] },
    ];
    drawStadium(scene);
    for (let i = 0; i < 2; i++) {
      this.goalParts.push({
        net: scene.add.image(0, 0, "net").setOrigin(0, 0).setDepth(5),
        bar: scene.add.rectangle(0, 0, 10, 10, 0xf8f9fa).setOrigin(0, 0).setDepth(6),
        post: scene.add.rectangle(0, 0, 6, 10, 0xf8f9fa).setOrigin(0, 0).setDepth(6),
        shield: scene.add.rectangle(0, 0, 10, 10, 0x90e0ef, 0.4).setOrigin(0, 0).setDepth(7).setVisible(false),
      });
    }

    for (const s of [0, 1] as const) {
      const shadow = scene.add.ellipse(0, GROUND_Y + 4, PLAYER_R * 1.6, 12, 0x000000, 0.25).setDepth(9);
      const aura = scene.add.circle(0, 0, PLAYER_R + 10, 0xffffff, 0).setDepth(9);
      const body = scene.add.image(0, 0, ensureCharTexture(scene, characterIds[s], this.cosmetics[s].outfit)).setDepth(10);
      const shoe = scene.add.image(0, 0, "shoe").setDepth(11);
      if (s === 1) {
        body.setFlipX(true);
        shoe.setFlipX(true);
      }
      this.players.push({ body, shoe, shadow, aura });
    }
    this.ballShadow = scene.add.ellipse(0, GROUND_Y + 4, BALL_R * 2, 8, 0x000000, 0.3).setDepth(9);
    const ballKey = ballTextureKey(this.cosmetics[ballOwner].ball);
    this.ball = scene.add.image(0, 0, scene.textures.exists(ballKey) ? ballKey : "ball").setDepth(12);
    for (const s of [0, 1] as const) {
      const colors = getCosmetic(this.cosmetics[s].trail ?? "trail_none")?.colors ?? [];
      const em = scene.add
        .particles(0, 0, "particle", {
          speed: 10,
          lifespan: 420,
          scale: { start: 1.3, end: 0 },
          alpha: { start: 0.7, end: 0 },
          tint: colors.length ? colors : [0xffffff],
          frequency: 20,
          emitting: false,
        })
        .setDepth(11);
      em.startFollow(this.ball);
      this.trails.push(em);
    }
    this.trail = scene.add.particles(0, 0, "particle", {
      speed: 20,
      lifespan: 350,
      scale: { start: 1.6, end: 0 },
      alpha: { start: 0.8, end: 0 },
      tint: [0xff7b00, 0xffd23f, 0xe63946],
      frequency: 16,
      emitting: false,
    }).setDepth(11);
    this.trail.startFollow(this.ball);
  }

  render(prev: MatchState, cur: MatchState, alpha: number): void {
    const a = cur.tick === prev.tick ? 1 : alpha;
    for (const s of [0, 1] as const) {
      const p0 = prev.players[s];
      const p1 = cur.players[s];
      const v = this.players[s]!;
      const x = lerp(p0.x, p1.x, a);
      const y = lerp(p0.y, p1.y, a);
      const dir = attackDir(s);
      // Estirado al saltar, aplastado al caer y balanceo al correr.
      const stretch = Math.max(-0.1, Math.min(0.12, -p1.vy / 5000));
      const bob = p1.onGround && Math.abs(p1.vx) > 60 ? Math.sin(cur.tick * 0.9 + s) * 2.5 : 0;
      v.body.setPosition(x, y + bob).setScale(1 - stretch * 0.6, 1 + stretch);
      v.shadow.setPosition(x, GROUND_Y + 4).setScale(1 - (GROUND_Y - PLAYER_R - y) / 900);
      // Patada: el pie hace un arco hacia adelante.
      const k = p1.kickTicks > 0 ? Math.sin(((KICK_TICKS - p1.kickTicks) / KICK_TICKS) * Math.PI) : 0;
      v.shoe.setPosition(x + dir * (PLAYER_R * 0.35 + k * 30), y + PLAYER_R * 0.82 - k * 22).setRotation(-dir * k * 0.9);
      const e = p1.effects;
      const frozen = (e.frozen ?? 0) > 0;
      const stunned = (e.stun ?? 0) > 0;
      v.body.setTint(frozen ? 0x9be7ff : stunned ? 0xffb3a1 : 0xffffff);
      const activeAura = (Object.keys(e) as PowerupId[]).find((k2) => k2 in POWERUP_COLORS && k2 !== "freeze");
      if (activeAura) v.aura.setFillStyle(POWERUP_COLORS[activeAura], 0.22 + 0.08 * Math.sin(cur.tick * 0.5)).setPosition(x, y);
      else v.aura.setFillStyle(0xffffff, 0);
    }

    const b0 = prev.ball;
    const b1 = cur.ball;
    const bx = lerp(b0.x, b1.x, a);
    const by = lerp(b0.y, b1.y, a);
    this.ballAngle += b1.vx * 0.0009;
    this.ball.setPosition(bx, by).setRotation(this.ballAngle);
    this.ball.setTint(b1.fire > 0 ? 0xffb347 : 0xffffff);
    this.trail.emitting = b1.fire > 0;
    const fast = b1.vx * b1.vx + b1.vy * b1.vy > 500 * 500;
    for (const s of [0, 1] as const) {
      const hasTrail = (this.cosmetics[s].trail ?? "trail_none") !== "trail_none";
      this.trails[s]!.emitting = hasTrail && fast && b1.lastTouch === s && b1.fire === 0;
    }
    this.ballShadow.setPosition(bx, GROUND_Y + 4).setScale(Math.max(0.3, 1 - (GROUND_Y - BALL_R - by) / 700));

    this.drawGoals(cur);
    this.syncPickups(cur);
  }

  private drawGoals(state: MatchState): void {
    for (const s of [0, 1] as const) {
      const h = goalHeight(state, s);
      const bar = crossbarBox(s, h);
      const top = GROUND_Y - h;
      const parts = this.goalParts[s]!;
      parts.net.setPosition(s === 0 ? 0 : GOAL_LINE_R, top).setDisplaySize(GOAL_LINE_L, h);
      parts.bar.setPosition(bar.x0, bar.y0).setSize(bar.x1 - bar.x0, CROSSBAR_THICKNESS);
      parts.post.setPosition(s === 0 ? GOAL_LINE_L : GOAL_LINE_R - 6, top).setSize(6, h);
      const shield = (state.players[s].effects.shield ?? 0) > 0;
      parts.shield
        .setVisible(shield)
        .setPosition(s === 0 ? GOAL_LINE_L : GOAL_LINE_R - 10, top)
        .setSize(10, h)
        .setFillStyle(0x90e0ef, 0.35 + 0.15 * Math.sin(state.tick * 0.6));
    }
  }

  private syncPickups(state: MatchState): void {
    const seen = new Set<number>();
    for (const pk of state.pickups) {
      seen.add(pk.id);
      let c = this.pickups.get(pk.id);
      if (!c) {
        const circle = this.scene.add.circle(0, 0, 26, POWERUP_COLORS[pk.type], 0.9).setStrokeStyle(4, 0xffffff);
        const label = this.scene.add.text(0, 0, POWERUP_ICONS[pk.type], { fontFamily: "Arial Black, Arial", fontSize: "24px", color: "#ffffff" }).setOrigin(0.5);
        c = this.scene.add.container(pk.x, pk.y, [circle, label]).setDepth(8);
        this.pickups.set(pk.id, c);
        this.scene.tweens.add({ targets: c, scale: { from: 0, to: 1 }, duration: 250, ease: "Back.Out" });
      }
      c.setPosition(pk.x, pk.y + Math.sin(state.tick * 0.15) * 6);
      c.setAlpha(pk.ttl < 45 && pk.ttl % 6 < 3 ? 0.4 : 1);
    }
    for (const [id, c] of this.pickups) {
      if (!seen.has(id)) {
        c.destroy();
        this.pickups.delete(id);
      }
    }
  }

  /** Sacude la red de la portería indicada (0 izquierda, 1 derecha). */
  shakeNet(goalSide: Side): void {
    const net = this.goalParts[goalSide]!.net;
    this.scene.tweens.add({ targets: net, scaleX: net.scaleX * 1.12, yoyo: true, duration: 90, repeat: 3 });
  }

  /** Polvo en los pies al patear. */
  dust(side: Side): void {
    const p = this.players[side]!.body;
    const fx = this.scene.add.particles(p.x + attackDir(side) * 30, p.y + PLAYER_R - 4, "particle", {
      speed: { min: 40, max: 120 },
      angle: { min: 200, max: 340 },
      lifespan: 300,
      scale: { start: 0.9, end: 0 },
      tint: [0xd8c3a5, 0xffffff],
      emitting: false,
    }).setDepth(9);
    fx.explode(8);
    this.scene.time.delayedCall(400, () => fx.destroy());
  }

  /** Colores de la celebración de gol del lado indicado. */
  celebrationColors(side: Side): number[] {
    return getCosmetic(this.cosmetics[side].celebration ?? DEFAULT_EQUIPPED.celebration)?.colors ?? [0xffd23f];
  }

  playerPosition(side: Side): { x: number; y: number } {
    const b = this.players[side]!.body;
    return { x: b.x, y: b.y };
  }

  ballPosition(): { x: number; y: number } {
    return { x: this.ball.x, y: this.ball.y };
  }
}

/** Estadio dibujado por código: cielo, gradas con público, césped a franjas y líneas. */
export function drawStadium(scene: Phaser.Scene): Phaser.GameObjects.Image {
  if (!scene.textures.exists("stadium")) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    paintStadium(g);
    g.generateTexture("stadium", FIELD_W, FIELD_H);
    g.destroy();
  }
  return scene.add.image(0, 0, "stadium").setOrigin(0, 0).setDepth(0);
}

function paintStadium(g: Phaser.GameObjects.Graphics): void {
  // Cielo
  g.fillGradientStyle(0x0b1d3a, 0x0b1d3a, 0x2d6a9f, 0x2d6a9f, 1);
  g.fillRect(0, 0, FIELD_W, 360);
  // Focos
  for (const fx of [380, FIELD_W - 380]) {
    g.fillStyle(0x444b55, 1);
    g.fillRect(fx - 4, 150, 8, 90);
    g.fillStyle(0xfff6c8, 1);
    g.fillRoundedRect(fx - 40, 130, 80, 24, 6);
    g.fillStyle(0xfff6c8, 0.07);
    g.fillTriangle(fx - 40, 154, fx + 40, 154, fx + (fx < 640 ? 200 : -200), 560);
  }
  // Estrellas del cielo nocturno.
  const sky = new Phaser.Math.RandomDataGenerator(["gol-duelo-sky"]);
  for (let i = 0; i < 60; i++) {
    g.fillStyle(0xffffff, sky.realInRange(0.2, 0.8));
    g.fillCircle(sky.between(0, FIELD_W), sky.between(0, 220), sky.realInRange(0.6, 1.8));
  }
  // Gradas
  g.fillStyle(0x23272f, 1);
  g.fillRect(0, 230, FIELD_W, 330);
  const rnd = new Phaser.Math.RandomDataGenerator(["gol-duelo-crowd"]);
  const crowdColors = [0xe63946, 0xf1faee, 0xa8dadc, 0x457b9d, 0xffd23f, 0xf4a261, 0x2a9d8f, 0x9d4edd];
  for (let row = 0; row < 9; row++) {
    const y = 250 + row * 34;
    g.fillStyle(row % 2 ? 0x2c313a : 0x333944, 1);
    g.fillRect(0, y + 14, FIELD_W, 20);
    for (let x = 10 + (row % 2) * 12; x < FIELD_W; x += 24) {
      if (rnd.frac() < 0.12) continue;
      const col = crowdColors[rnd.between(0, crowdColors.length - 1)]!;
      g.fillStyle(col, 1);
      g.fillRoundedRect(x - 8, y + 6, 16, 14, 4);
      g.fillStyle(rnd.pick([0xf1c27d, 0xe0ac69, 0x8d5524, 0xffdbac, 0xc68642]), 1);
      g.fillCircle(x, y, 7);
    }
  }
  // Valla publicitaria genérica
  g.fillStyle(0x0f4c3a, 1);
  g.fillRect(0, 540, FIELD_W, 34);
  g.fillStyle(0x1b998b, 1);
  for (let x = 0; x < FIELD_W; x += 160) g.fillRect(x + 10, 548, 140, 18);
  // Césped
  for (let i = 0; i < 16; i++) {
    g.fillStyle(i % 2 ? 0x2f9e44 : 0x37b24d, 1);
    g.fillRect(i * (FIELD_W / 16), 574, FIELD_W / 16 + 1, FIELD_H - 574);
  }
  g.lineStyle(4, 0xffffff, 0.7);
  g.lineBetween(FIELD_W / 2, 574, FIELD_W / 2, GROUND_Y);
  g.strokeEllipse(FIELD_W / 2, 607, 220, 50);
  g.lineBetween(0, GROUND_Y, FIELD_W, GROUND_Y);
  // Tierra bajo la línea de suelo
  g.fillStyle(0x2b8a3e, 1);
  g.fillRect(0, GROUND_Y + 2, FIELD_W, FIELD_H - GROUND_Y);
  g.fillStyle(0x000000, 0.12);
  g.fillRect(0, GROUND_Y + 2, FIELD_W, 10);
}
