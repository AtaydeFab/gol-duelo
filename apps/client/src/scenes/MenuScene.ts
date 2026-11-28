import Phaser from "phaser";
import { CHARACTERS, FIELD_W, GAME_NAME, getCharacter, type BotDifficulty } from "@gol/shared";
import { getLang, setLang, t } from "../i18n";
import { charTextureKey } from "../game/art";
import { drawStadium, POWERUP_COLORS } from "../game/MatchView";
import { button, textStyle } from "../game/ui";
import { prefs } from "../storage";
import { topBar } from "../game/topbar";
import { chestSlots } from "../game/chestSlots";
import { api, onProfile } from "../net/api";
import { adsAvailable, showRewarded } from "../monetization/ads";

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
    this.add.text(FIELD_W / 2 - 8, 108, GAME_NAME.toUpperCase(), textStyle(56, "#ffd23f")).setOrigin(0.5);
    topBar(this, () => this.scene.start("Profile"));

    this.charIndex = Math.max(0, CHARACTERS.findIndex((c) => c.id === (api.cached()?.selectedCharacter ?? prefs.character)));
    this.card = this.add.container(270, 330);
    this.drawCard();
    button(this, 80, 330, "◀", () => this.changeChar(-1), { width: 60, height: 60, testId: "btn-char-prev" });
    button(this, 460, 330, "▶", () => this.changeChar(1), { width: 60, height: 60, testId: "btn-char-next" });
    button(this, 270, 495, t("menu.characters"), () => this.scene.start("Characters"), { width: 300, height: 56, fontSize: 22, color: 0x9d4edd, testId: "btn-characters" });
    const off = onProfile(() => this.sys.isActive() && this.drawCard());
    this.events.once("shutdown", off);

    const x = 930;
    const w = 400;
    button(this, x, 185, t("menu.online"), () => this.scene.start("Online", { mode: "quick" }), { width: w, height: 76, fontSize: 32, testId: "btn-online", color: 0xe63946 });
    button(this, x, 263, t("menu.friendly"), () => this.scene.start("Online", { mode: "friendly" }), { width: w, height: 58, fontSize: 24, testId: "btn-friendly", color: 0x9d4edd });
    button(this, x, 331, t("menu.training"), () => this.chooseDifficulty(), { width: w, height: 58, fontSize: 24, testId: "btn-training", color: 0xf77f00 });
    button(this, x, 399, t("menu.local2p"), () => this.startMatch({ mode: "local2p" }), { width: w, height: 58, fontSize: 24, testId: "btn-local2p" });
    button(this, x, 467, t("menu.tutorial"), () => this.scene.start("Tutorial", { character: this.character }), {
      width: w,
      height: 58,
      fontSize: 24,
      testId: "btn-tutorial",
      color: prefs.tutorialDone ? 0x457b9d : 0xf4a261,
    });

    chestSlots(this, 40, 555);
    if (adsAvailable())
      button(this, 620, 520, `▶ +${t("menu.freeCoins")}`, () => void showRewarded().then((ok) => ok && api.adReward("coins")).catch(() => undefined), {
        width: 170,
        height: 50,
        fontSize: 18,
        color: 0xf77f00,
        testId: "btn-ad-coins",
      });

    const small = { width: 150, height: 56, fontSize: 18, color: 0x264653 };
    button(this, 770, 590, t("menu.shop"), () => this.scene.start("Shop"), { ...small, color: 0xf77f00, testId: "btn-shop" });
    button(this, 930, 590, t("menu.pass"), () => this.scene.start("Pass"), { ...small, color: 0x9d4edd, testId: "btn-pass" });
    button(this, 1090, 590, t("menu.ranking"), () => this.scene.start("Ranking"), { ...small, testId: "btn-ranking" });
    button(this, 770, 660, t("menu.profile"), () => this.scene.start("Profile"), { ...small, testId: "btn-profile" });
    button(this, 930, 660, t("menu.friends"), () => this.scene.start("Friends"), { ...small, testId: "btn-friends" });
    const other = getLang() === "es" ? "en" : "es";
    button(this, 1065, 660, other.toUpperCase(), () => {
      setLang(other);
      this.scene.restart();
    }, { width: 80, height: 56, fontSize: 20, color: 0x264653, testId: "btn-lang" });
    button(this, 1145, 660, "⚙", () => this.scene.start("Settings"), { width: 64, height: 56, fontSize: 26, color: 0x264653, testId: "btn-settings" });
    this.cameras.main.fadeIn(200, 11, 29, 58);
  }

  private get character(): string {
    return this.available()[this.charIndex % this.available().length]!.id;
  }

  /** Con perfil cargado solo se eligen personajes desbloqueados; sin conexión, todos. */
  private available() {
    const p = api.cached();
    const owned = p ? CHARACTERS.filter((c) => p.characters[c.id]) : CHARACTERS;
    return owned.length ? owned : CHARACTERS;
  }

  private changeChar(delta: number): void {
    const list = this.available();
    const idx = list.findIndex((c) => c.id === this.character);
    this.charIndex = (idx + delta + list.length) % list.length;
    prefs.character = this.character;
    if (api.cached()) void api.selectCharacter(this.character).catch(() => undefined);
    this.drawCard();
  }

  private drawCard(): void {
    this.card.removeAll(true);
    const list = this.available();
    const current = api.cached()?.selectedCharacter ?? prefs.character;
    const i = list.findIndex((c) => c.id === current);
    if (i >= 0) this.charIndex = i;
    const c = getCharacter(this.character);
    const level = api.cached()?.characters[c.id]?.level ?? 1;
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1d3a, 0.85);
    bg.fillRoundedRect(-150, -170, 300, 320, 24);
    bg.lineStyle(4, 0xffd23f, 0.9);
    bg.strokeRoundedRect(-150, -170, 300, 320, 24);
    const img = this.add.image(0, -60, charTextureKey(c.id)).setScale(1.6);
    const name = this.add.text(0, 50, t(c.nameKey), textStyle(34)).setOrigin(0.5).setName("char-name");
    const lvl = this.add.text(0, 90, `${t("chars.level")} ${level}`, textStyle(20, "#ffd23f")).setOrigin(0.5);
    const abilityColor = "#" + POWERUP_COLORS[c.ability].toString(16).padStart(6, "0");
    const ab = this.add.text(0, 125, `${t("menu.ability")}: ${t("power." + c.ability)}`, textStyle(18, abilityColor)).setOrigin(0.5);
    this.card.add([bg, img, name, lvl, ab]);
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
