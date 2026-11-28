import Phaser from "phaser";
import { CHARACTERS, FIELD_W, GAME_NAME, getCharacter, type BotDifficulty } from "@gol/shared";
import { getLang, setLang, t } from "../i18n";
import { charTextureKey } from "../game/art";
import { drawStadium, POWERUP_COLORS } from "../game/MatchView";
import { button, textStyle } from "../game/ui";
import { prefs } from "../storage";
import { topBar } from "../game/topbar";

export class MenuScene extends Phaser.Scene {
  private charIndex = 0;
  private card!: Phaser.GameObjects.Container;
  private overlay: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super("Menu");
  }

  create(): void {
    this.overlay = [];
    drawStadium(this);
    this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x0b1d3a, 0.55);
    this.add.text(FIELD_W / 2 - 8, 115, GAME_NAME.toUpperCase(), textStyle(64, "#ffd23f")).setOrigin(0.5);
    topBar(this, () => this.scene.start("Profile"));

    this.charIndex = Math.max(0, CHARACTERS.findIndex((c) => c.id === prefs.character));
    this.card = this.add.container(330, 420);
    this.drawCard();
    button(this, 110, 420, "◀", () => this.changeChar(-1), { width: 64, height: 64, testId: "btn-char-prev" });
    button(this, 550, 420, "▶", () => this.changeChar(1), { width: 64, height: 64, testId: "btn-char-next" });

    const x = 930;
    const w = 400;
    button(this, x, 200, t("menu.online"), () => this.scene.start("Online", { mode: "quick" }), { width: w, height: 80, fontSize: 32, testId: "btn-online", color: 0xe63946 });
    button(this, x, 290, t("menu.friendly"), () => this.scene.start("Online", { mode: "friendly" }), { width: w, height: 66, testId: "btn-friendly", color: 0x9d4edd });
    button(this, x, 368, t("menu.training"), () => this.chooseDifficulty(), { width: w, height: 66, testId: "btn-training", color: 0xf77f00 });
    button(this, x, 446, t("menu.local2p"), () => this.startMatch({ mode: "local2p" }), { width: w, height: 66, testId: "btn-local2p" });
    button(this, x, 524, t("menu.tutorial"), () => this.scene.start("Tutorial", { character: this.character }), {
      width: w,
      height: 66,
      testId: "btn-tutorial",
      color: prefs.tutorialDone ? 0x457b9d : 0xf4a261,
    });
    const small = { width: 180, height: 60, fontSize: 20, color: 0x264653 };
    button(this, 780, 655, t("menu.profile"), () => this.scene.start("Profile"), { ...small, testId: "btn-profile" });
    button(this, 975, 655, t("menu.ranking"), () => this.scene.start("Ranking"), { ...small, testId: "btn-ranking" });
    button(this, 780 - 195, 655, t("menu.friends"), () => this.scene.start("Friends"), { ...small, testId: "btn-friends" });

    const other = getLang() === "es" ? "en" : "es";
    button(this, FIELD_W - 80, 655, other.toUpperCase(), () => {
      setLang(other);
      this.scene.restart();
    }, { width: 90, height: 56, fontSize: 22, color: 0x264653, testId: "btn-lang" });
  }

  private get character(): string {
    return CHARACTERS[this.charIndex]!.id;
  }

  private changeChar(delta: number): void {
    this.charIndex = (this.charIndex + delta + CHARACTERS.length) % CHARACTERS.length;
    prefs.character = this.character;
    this.drawCard();
  }

  private drawCard(): void {
    this.card.removeAll(true);
    const c = getCharacter(this.character);
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1d3a, 0.85);
    bg.fillRoundedRect(-170, -230, 340, 460, 24);
    bg.lineStyle(4, 0xffd23f, 0.9);
    bg.strokeRoundedRect(-170, -230, 340, 460, 24);
    const title = this.add.text(0, -205, t("menu.character"), textStyle(20, "#a8dadc")).setOrigin(0.5);
    const img = this.add.image(0, -110, charTextureKey(c.id)).setScale(1.6);
    const name = this.add.text(0, -15, t(c.nameKey), textStyle(36)).setOrigin(0.5).setName("char-name");
    const items: Phaser.GameObjects.GameObject[] = [bg, title, img, name];
    const stats: [string, number][] = [
      ["stat.speed", c.ratings.speed],
      ["stat.jump", c.ratings.jump],
      ["stat.kick", c.ratings.kick],
      ["stat.head", c.ratings.head],
    ];
    stats.forEach(([key, val], i) => {
      const y = 30 + i * 34;
      items.push(this.add.text(-150, y, t(key), textStyle(18)).setOrigin(0, 0.5));
      const bar = this.add.graphics();
      bar.fillStyle(0x000000, 0.5);
      bar.fillRoundedRect(-10, y - 9, 160, 18, 9);
      bar.fillStyle(0xffd23f, 1);
      bar.fillRoundedRect(-10, y - 9, 16 * val, 18, 9);
      items.push(bar);
    });
    const abilityColor = "#" + POWERUP_COLORS[c.ability].toString(16).padStart(6, "0");
    items.push(this.add.text(0, 190, `${t("menu.ability")}: ${t("power." + c.ability)}`, textStyle(20, abilityColor)).setOrigin(0.5));
    this.card.add(items);
  }

  private startMatch(extra: { mode: "local2p" | "training"; difficulty?: BotDifficulty }): void {
    const others = CHARACTERS.filter((c) => c.id !== this.character);
    const rival = others[Math.floor(Math.random() * others.length)]!.id;
    this.scene.start("Match", { ...extra, characters: [this.character, rival] });
  }

  private chooseDifficulty(): void {
    if (this.overlay.length) return;
    const cx = FIELD_W / 2;
    const shade = this.add.rectangle(cx, 360, FIELD_W, 720, 0x000000, 0.65).setInteractive();
    const title = this.add.text(cx, 170, t("menu.chooseDifficulty"), textStyle(48)).setOrigin(0.5);
    const mk = (y: number, key: string, d: BotDifficulty, color: number) =>
      button(this, cx, y, t(key), () => {
        prefs.difficulty = d;
        this.startMatch({ mode: "training", difficulty: d });
      }, { width: 360, color, testId: `btn-diff-${d}` });
    this.overlay = [
      shade,
      title,
      mk(290, "menu.easy", 1, 0x2a9d8f),
      mk(390, "menu.normal", 2, 0xf4a261),
      mk(490, "menu.hard", 3, 0xe63946),
      button(this, cx, 600, t("menu.back"), () => {
        for (const o of this.overlay) o.destroy();
        this.overlay = [];
      }, { width: 240, height: 60, color: 0x457b9d, testId: "btn-diff-back" }),
    ];
  }
}
