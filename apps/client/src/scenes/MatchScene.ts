import Phaser from "phaser";
import {
  defaultMatchConfig,
  FIELD_W,
  getCharacter,
  statsFor,
  POWERUPS_CONFIG,
  type MatchConfig,
  type MatchEvent,
  type MatchState,
  type Side,
  type BotDifficulty,
} from "@gol/shared";
import { BotSource } from "../game/BotSource";
import { NetDriver } from "../game/NetDriver";
import type { JoinedMatch } from "../net/client";
import { api } from "../net/api";
import { t } from "../i18n";
import { formatClock } from "../format";
import { CombinedSource, isTouchDevice, KeyboardSource, P1_KEYS, P2_KEYS, SOLO_KEYS, TouchSource, type InputSource } from "../game/controls";
import { vibrate } from "../game/feedback";
import { play } from "../game/audio";
import { afterMatch, setInMatch } from "../monetization/ads";
import { LocalDriver, type MatchDriver } from "../game/LocalDriver";
import { MatchView, POWERUP_COLORS, POWERUP_ICONS } from "../game/MatchView";
import { button, textStyle } from "../game/ui";

export type MatchMode = "local2p" | "training" | "online";

export interface MatchSceneData {
  mode: MatchMode;
  characters: [string, string];
  levels?: [number, number];
  seed?: number;
  difficulty?: BotDifficulty;
  online?: JoinedMatch;
}

export class MatchScene extends Phaser.Scene {
  private driver!: MatchDriver;
  private view!: MatchView;
  private data0!: MatchSceneData;
  private scoreText!: Phaser.GameObjects.Text;
  private clockText!: Phaser.GameObjects.Text;
  private periodText!: Phaser.GameObjects.Text;
  private bannerText!: Phaser.GameObjects.Text;
  private chargeBars: Phaser.GameObjects.Graphics[] = [];
  private effectIcons: Phaser.GameObjects.Text[][] = [];
  private ended = false;

  constructor() {
    super("Match");
  }

  init(data: MatchSceneData): void {
    this.data0 = data;
    this.ended = false;
    this.chargeBars = [];
    this.effectIcons = [];
    this.pauseOverlay = [];
  }

  /** Lado que controla este jugador (en línea puede ser el derecho). */
  private mySide: Side = 0;
  private statusText!: Phaser.GameObjects.Text;

  create(): void {
    const d = this.data0;
    if (d.mode === "online" && d.online) {
      this.mySide = d.online.start.side;
      this.data0 = { ...d, characters: d.online.start.characters };
      this.view = new MatchView(this, d.online.start.characters, d.online.start.cosmetics ?? [{}, {}], this.mySide);
      this.driver = new NetDriver(d.online.room, d.online.start, this.localInput(true), d.online.first);
    } else {
      this.mySide = 0;
      const levels = d.levels ?? [1, 1];
      const config: MatchConfig = defaultMatchConfig(
        [
          { stats: statsFor(d.characters[0], levels[0]), ability: getCharacter(d.characters[0]).ability },
          { stats: statsFor(d.characters[1], levels[1]), ability: getCharacter(d.characters[1]).ability },
        ],
        d.seed ?? (Date.now() >>> 0),
      );
      const mine = api.cached()?.equipped ?? {};
      this.view = new MatchView(this, d.characters, [mine, {}], 0);
      this.driver = new LocalDriver(config, this.makeSources());
    }
    this.createHud();
    this.statusText = this.add.text(FIELD_W / 2, 200, "", textStyle(32, "#ffd23f")).setOrigin(0.5).setDepth(65);
    this.registry.set("match", () => (this.driver.cur ? this.driver.cur : null));
    this.registry.set("matchDebug", {
      setTimeLeft: (ticks: number) => {
        if (this.driver instanceof LocalDriver) this.driver.cur.timeLeft = ticks;
      },
      setScore: (a: number, b: number) => {
        if (this.driver instanceof LocalDriver) this.driver.cur.score = [a, b];
      },
    });
    setInMatch(true);
    this.events.once("shutdown", () => {
      setInMatch(false);
      // Intersticial (máx. 1 cada 3 partidos) solo al salir de un partido terminado.
      if (this.ended) void afterMatch();
      this.driver.destroy();
      this.registry.remove("match");
      this.registry.remove("matchDebug");
    });
  }

  private localInput(solo: boolean): InputSource {
    const p1: InputSource[] = [new KeyboardSource(this, solo ? SOLO_KEYS : P1_KEYS)];
    if (isTouchDevice()) p1.push(new TouchSource(this, { onVibrate: () => vibrate(15) }));
    return new CombinedSource(p1);
  }

  private makeSources(): [InputSource, InputSource] {
    const solo = this.data0.mode !== "local2p";
    const mine = this.localInput(solo);
    if (this.data0.mode === "training") {
      return [mine, new BotSource(1, this.data0.difficulty ?? 2, () => this.driver.cur)];
    }
    return [mine, new KeyboardSource(this, P2_KEYS)];
  }

  private createHud(): void {
    const cx = FIELD_W / 2;
    const panel = this.add.graphics().setDepth(50);
    panel.fillStyle(0x0b1d3a, 0.85);
    panel.fillRoundedRect(cx - 150, 10, 300, 92, 20);
    panel.lineStyle(3, 0xffffff, 0.6);
    panel.strokeRoundedRect(cx - 150, 10, 300, 92, 20);
    this.scoreText = this.add.text(cx, 44, "0 - 0", textStyle(44)).setOrigin(0.5).setDepth(51);
    this.clockText = this.add.text(cx, 84, "1:30", textStyle(22, "#ffd23f")).setOrigin(0.5).setDepth(51);
    this.periodText = this.add.text(cx, 122, "", textStyle(22, "#ffd23f")).setOrigin(0.5).setDepth(51);
    this.bannerText = this.add.text(cx, 300, "", textStyle(96, "#ffd23f")).setOrigin(0.5).setDepth(60).setAlpha(0);
    button(this, cx + 200, 40, "II", () => this.togglePause(), { width: 56, height: 56, fontSize: 24, color: 0x457b9d, testId: "btn-pause" }).setDepth(55);
    this.input.keyboard?.on("keydown-ESC", () => this.togglePause());
    this.input.keyboard?.on("keydown-P", () => this.togglePause());

    for (const s of [0, 1] as const) {
      const ch = getCharacter(this.data0.characters[s]);
      const x = s === 0 ? 30 : FIELD_W - 30;
      const online = this.data0.online?.start;
      const label = online ? `${online.names[s]}${online.vsBot ? "" : ""} · ${t(ch.nameKey)}` : t(ch.nameKey);
      this.add
        .text(x, 22, label, textStyle(26, s === this.mySide && this.data0.mode === "online" ? "#ffd23f" : "#ffffff"))
        .setOrigin(s === 0 ? 0 : 1, 0)
        .setDepth(51);
      this.add
        .text(s === 0 ? x + 250 : x - 250, 72, POWERUP_ICONS[ch.ability], textStyle(22))
        .setOrigin(0.5)
        .setDepth(52);
      this.chargeBars.push(this.add.graphics().setDepth(51));
      const icons: Phaser.GameObjects.Text[] = [];
      for (let i = 0; i < 4; i++) {
        icons.push(
          this.add
            .text(s === 0 ? 40 + i * 44 : FIELD_W - 40 - i * 44, 112, "", textStyle(20))
            .setOrigin(0.5)
            .setDepth(52)
            .setBackgroundColor("#00000088")
            .setPadding(6, 4, 6, 4),
        );
      }
      this.effectIcons.push(icons);
    }
  }

  private pauseOverlay: Phaser.GameObjects.GameObject[] = [];

  private togglePause(): void {
    if (this.ended) return;
    if (!(this.driver instanceof LocalDriver)) {
      // En línea no se pausa el partido: solo se ofrece abandonar.
      if (this.pauseOverlay.length) {
        for (const o of this.pauseOverlay) o.destroy();
        this.pauseOverlay = [];
        return;
      }
      const cx = FIELD_W / 2;
      const shade = this.add.rectangle(cx, 360, FIELD_W, 720, 0x000000, 0.5).setDepth(80).setInteractive();
      const resume = button(this, cx, 330, t("match.resume"), () => this.togglePause(), { testId: "btn-resume" }).setDepth(81);
      const quit = button(this, cx, 430, t("match.quit"), () => this.scene.start("Menu"), { color: 0xe63946, testId: "btn-quit" }).setDepth(81);
      this.pauseOverlay = [shade, resume, quit];
      return;
    }
    const driver = this.driver;
    if (this.pauseOverlay.length) {
      for (const o of this.pauseOverlay) o.destroy();
      this.pauseOverlay = [];
      driver.paused = false;
      return;
    }
    driver.paused = true;
    const cx = FIELD_W / 2;
    const shade = this.add.rectangle(cx, 360, FIELD_W, 720, 0x000000, 0.6).setDepth(80).setInteractive();
    const title = this.add.text(cx, 230, t("match.paused"), textStyle(64)).setOrigin(0.5).setDepth(81);
    const resume = button(this, cx, 360, t("match.resume"), () => this.togglePause(), { testId: "btn-resume" }).setDepth(81);
    const quit = button(this, cx, 460, t("match.quit"), () => this.scene.start("Menu"), { color: 0xe63946, testId: "btn-quit" }).setDepth(81);
    this.pauseOverlay = [shade, title, resume, quit];
  }

  private updateEffects(state: MatchState): void {
    for (const s of [0, 1] as const) {
      const active = (Object.keys(state.players[s].effects) as (keyof typeof POWERUP_ICONS | "frozen" | "stun")[]).filter((k) => (state.players[s].effects[k] ?? 0) > 0);
      const icons = this.effectIcons[s]!;
      icons.forEach((icon, i) => {
        const id = active[i];
        if (!id) {
          icon.setVisible(false);
          return;
        }
        const label = id === "frozen" ? "❄" : id === "stun" ? "✶" : POWERUP_ICONS[id];
        const color = id === "frozen" ? 0x48cae4 : id === "stun" ? 0xff7b00 : POWERUP_COLORS[id];
        icon.setVisible(true).setText(label).setColor("#" + color.toString(16).padStart(6, "0"));
      });
    }
  }

  private floatText(side: Side, text: string, color: number): void {
    const pos = this.view.playerPosition(side);
    const txt = this.add.text(pos.x, pos.y - 80, text, textStyle(26, "#" + color.toString(16).padStart(6, "0"))).setOrigin(0.5).setDepth(45);
    this.tweens.add({ targets: txt, y: pos.y - 150, alpha: 0, duration: 1200, onComplete: () => txt.destroy() });
  }

  private updateHud(state: MatchState): void {
    this.updateEffects(state);
    this.scoreText.setText(`${state.score[0]} - ${state.score[1]}`);
    this.clockText.setText(state.period === "penalties" ? `${state.penalty!.goals[0]} - ${state.penalty!.goals[1]}` : formatClock(state.timeLeft));
    this.periodText.setText(state.period === "golden" ? t("hud.golden") : state.period === "penalties" ? t("hud.penalties") : "");
    for (const s of [0, 1] as const) {
      const g = this.chargeBars[s]!;
      const p = state.players[s];
      const frac = p.charge / POWERUPS_CONFIG.charge.max;
      const x = s === 0 ? 30 : FIELD_W - 30 - 220;
      g.clear();
      g.fillStyle(0x000000, 0.45);
      g.fillRoundedRect(x, 62, 220, 20, 10);
      const full = frac >= 1;
      const color = full ? (state.tick % 10 < 5 ? 0xffffff : POWERUP_COLORS[p.ability]) : POWERUP_COLORS[p.ability];
      g.fillStyle(color, 1);
      const w = Math.max(0, 216 * frac);
      if (s === 0) g.fillRoundedRect(x + 2, 64, w, 16, 8);
      else g.fillRoundedRect(x + 218 - w, 64, w, 16, 8);
    }
  }

  private banner(text: string, color = "#ffd23f"): void {
    this.bannerText.setText(text).setColor(color).setAlpha(1).setScale(0.3);
    this.tweens.killTweensOf(this.bannerText);
    this.tweens.add({ targets: this.bannerText, scale: 1, duration: 350, ease: "Back.Out" });
    this.tweens.add({ targets: this.bannerText, alpha: 0, delay: 1300, duration: 400 });
  }

  private playSfx(e: MatchEvent): void {
    switch (e.type) {
      case "kick":
        play("kick", e.power / 1400);
        break;
      case "chilena":
        play("kick", 1);
        break;
      case "header":
        play("header");
        break;
      case "bounce":
        play("bounce", e.strength);
        break;
      case "post":
        play("post");
        break;
      case "whistle":
        play("whistle");
        break;
      case "goal":
        play("goal");
        this.view.shakeNet(e.scorer === 0 ? 1 : 0);
        break;
      case "pickup":
        play("pickup");
        break;
      case "ability":
        play("power");
        break;
      case "frozen":
        play("freeze");
        break;
      case "shieldBlock":
        play("post");
        break;
      case "ended":
        if (this.data0.mode !== "local2p") play(e.winner === this.mySide ? "win" : "lose");
        break;
      default:
        break;
    }
  }

  private handleEvent(e: MatchEvent): void {
    this.playSfx(e);
    switch (e.type) {
      case "goal":
        this.banner(t("match.goal"));
        vibrate(e.scorer === this.mySide ? 60 : 25);
        this.cameras.main.shake(300, 0.01);
        this.goalBurst(e.scorer);
        break;
      case "whistle":
        if (e.reason === "golden") this.banner(t("hud.golden"));
        if (e.reason === "penalties") this.banner(t("hud.penalties"));
        break;
      case "kick":
        if (e.power > 1100) this.cameras.main.shake(80, 0.004);
        this.view.dust(e.side);
        break;
      case "ended":
        this.showEnd(e.winner);
        break;
      case "pickup":
      case "ability":
        this.floatText(e.side, t("power." + e.powerup), POWERUP_COLORS[e.powerup]);
        if (e.side === this.mySide) vibrate(20);
        break;
      case "frozen":
        this.floatText(e.side, "❄", 0x48cae4);
        break;
      case "shieldBlock":
        this.cameras.main.flash(120, 144, 224, 239);
        break;
      default:
        break;
    }
  }

  private goalBurst(scorer: Side): void {
    const x = scorer === 0 ? FIELD_W - 60 : 60;
    const p = this.add.particles(x, 520, "particle", {
      speed: { min: 200, max: 600 },
      angle: { min: 200, max: 340 },
      gravityY: 900,
      lifespan: 1400,
      scale: { start: 1.4, end: 0.3 },
      tint: this.view.celebrationColors(scorer),
      quantity: 60,
      emitting: false,
    }).setDepth(40);
    p.explode(80);
    this.time.delayedCall(1600, () => p.destroy());
  }

  private showEnd(winner: Side | null): void {
    if (this.ended) return;
    this.ended = true;
    const cx = FIELD_W / 2;
    const versus = this.data0.mode === "local2p";
    const me = this.mySide;
    const msg =
      winner === null ? t("match.draw") : versus ? (winner === 0 ? t("match.p1wins") : t("match.p2wins")) : winner === me ? t("match.win") : t("match.lose");
    if (winner === me) vibrate([40, 60, 40]);
    if (this.driver instanceof NetDriver) {
      const driver = this.driver;
      const showRewards = () => {
        const end = driver.end;
        if (!end || !this.sys.isActive()) return;
        if (end.reason === "forfeit" && winner === me) this.add.text(cx, 320, t("match.opponentLeft"), textStyle(28)).setOrigin(0.5).setDepth(71);
        const r = (end.rewards as ({ trophies: number; coins: number; chest: string | null } | null)[] | undefined)?.[me];
        if (r) {
          const parts = [`🏆 ${r.trophies >= 0 ? "+" : ""}${r.trophies}`, `🪙 +${r.coins}`];
          if (r.chest) parts.push(`🎁 ${t("chest." + r.chest)}`);
          this.add.text(cx, 340, parts.join("    "), textStyle(30, "#ffffff")).setOrigin(0.5).setDepth(71).setName("match-rewards");
        }
        void api.me().catch(() => undefined);
      };
      if (driver.end) showRewards();
      else this.time.delayedCall(600, showRewards);
    }
    const shade = this.add.rectangle(cx, 360, FIELD_W, 720, 0x000000, 0.55).setDepth(70);
    shade.setInteractive();
    this.add.text(cx, 250, msg, textStyle(64, "#ffd23f")).setOrigin(0.5).setDepth(71).setName("result-text");
    if (this.data0.mode === "online") {
      button(this, cx - 180, 420, t("match.playAgain"), () => this.scene.start("Online", { mode: "quick" }), { testId: "btn-again" }).setDepth(71);
    } else {
      button(this, cx - 180, 420, t("match.rematch"), () => this.scene.restart(this.data0), { testId: "btn-rematch" }).setDepth(71);
    }
    button(this, cx + 180, 420, t("match.menu"), () => this.scene.start("Menu"), { color: 0x457b9d, testId: "btn-menu" }).setDepth(71);
  }

  override update(_time: number, delta: number): void {
    const events = this.driver.update(delta);
    for (const e of events) this.handleEvent(e);
    if (!this.driver.cur) {
      this.statusText.setText(t("online.connecting"));
      return;
    }
    if (this.driver instanceof NetDriver) {
      this.statusText.setText(!this.driver.opponentConnected || this.driver.paused ? t("online.opponentDisconnected") : "");
    }
    this.view.render(this.driver.prev, this.driver.cur, this.driver.alpha);
    this.updateHud(this.driver.cur);
  }
}
