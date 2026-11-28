import Phaser from "phaser";
import { CHARACTERS, getCharacter, MAX_CHARACTER_LEVEL, statsFor, upgradeCost, type EconomyConfig } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError, type PlayerView } from "../net/api";
import { charTextureKey } from "../game/art";
import { POWERUP_COLORS } from "../game/MatchView";
import { hex, screen } from "../game/screen";
import { topBar } from "../game/topbar";
import { button, textStyle } from "../game/ui";
import { prefs } from "../storage";

export class CharactersScene extends Phaser.Scene {
  private grid!: Phaser.GameObjects.Container;
  private detail!: Phaser.GameObjects.Container;
  private selected = "rayo";
  private eco: EconomyConfig | null = null;

  constructor() {
    super("Characters");
  }

  create(): void {
    screen(this, "chars.title");
    topBar(this, undefined, true);
    this.grid = this.add.container(0, 0);
    this.detail = this.add.container(0, 0);
    this.selected = api.cached()?.selectedCharacter ?? prefs.character;
    void api.economy().then((e) => {
      this.eco = e;
      this.draw();
    });
    void api.me().then(() => this.scene.isActive() && this.draw()).catch(() => undefined);
    this.draw();
  }

  private draw(): void {
    const p = api.cached();
    this.grid.removeAll(true);
    CHARACTERS.forEach((c, i) => {
      const x = 110 + (i % 4) * 160;
      const y = 230 + Math.floor(i / 4) * 230;
      const owned = !p || !!p.characters[c.id];
      const lvl = p?.characters[c.id]?.level ?? 1;
      const bg = this.add.graphics();
      bg.fillStyle(c.id === this.selected ? 0x2a9d8f : 0x1d3557, owned ? 0.95 : 0.5);
      bg.fillRoundedRect(x - 70, y - 100, 140, 200, 16);
      if (c.id === (p?.selectedCharacter ?? prefs.character)) {
        bg.lineStyle(4, 0xffd23f, 1);
        bg.strokeRoundedRect(x - 70, y - 100, 140, 200, 16);
      }
      const img = this.add.image(x, y - 30, charTextureKey(c.id)).setScale(1.1);
      if (!owned) img.setTint(0x333333);
      const name = this.add.text(x, y + 45, t(c.nameKey), textStyle(20)).setOrigin(0.5);
      const lv = this.add.text(x, y + 75, owned ? `${t("chars.level")} ${lvl}` : "🔒", textStyle(18, owned ? "#ffd23f" : "#a8dadc")).setOrigin(0.5);
      const zone = this.add.zone(x - 70, y - 100, 140, 200).setOrigin(0, 0).setInteractive({ useHandCursor: true }).setName(`char-${c.id}`);
      zone.on("pointerup", () => {
        this.selected = c.id;
        this.draw();
      });
      this.grid.add([bg, img, name, lv, zone]);
    });
    this.drawDetail(p);
  }

  private drawDetail(p: PlayerView | null): void {
    this.detail.removeAll(true);
    const c = getCharacter(this.selected);
    const owned = !p || !!p.characters[c.id];
    const data = p?.characters[c.id] ?? { level: 1, cards: 0 };
    const x = 900;
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1d3a, 0.9);
    bg.fillRoundedRect(x - 230, 110, 460, 560, 24);
    this.detail.add(bg);
    this.detail.add(this.add.text(x, 145, t(c.nameKey), textStyle(36, "#ffd23f")).setOrigin(0.5).setName("char-detail-name"));
    this.detail.add(this.add.text(x, 185, `${t("rarity." + c.rarity)} · ${t("chars.level")} ${data.level}/${MAX_CHARACTER_LEVEL}`, textStyle(20, "#a8dadc")).setOrigin(0.5));
    const stats = statsFor(c.id, data.level);
    const rows: [string, number, number][] = [
      ["stat.speed", c.ratings.speed, stats.speed],
      ["stat.jump", c.ratings.jump, stats.jump],
      ["stat.kick", c.ratings.kick, stats.kick],
      ["stat.head", c.ratings.head, stats.head],
    ];
    rows.forEach(([key, rating, mult], i) => {
      const y = 235 + i * 40;
      this.detail.add(this.add.text(x - 200, y, t(key), textStyle(20)).setOrigin(0, 0.5));
      const bar = this.add.graphics();
      bar.fillStyle(0x000000, 0.5);
      bar.fillRoundedRect(x - 50, y - 10, 180, 20, 10);
      bar.fillStyle(0xffd23f, 1);
      bar.fillRoundedRect(x - 50, y - 10, 18 * rating, 20, 10);
      this.detail.add(bar);
      this.detail.add(this.add.text(x + 140, y, `×${mult.toFixed(2)}`, textStyle(16, "#a8dadc")).setOrigin(0, 0.5));
    });
    this.detail.add(this.add.text(x, 410, `${t("menu.ability")}: ${t("power." + c.ability)}`, textStyle(22, hex(POWERUP_COLORS[c.ability]))).setOrigin(0.5));
    if (!p) return;
    if (!owned) {
      this.detail.add(this.add.text(x, 480, t("chars.lockedHint"), textStyle(20, "#a8dadc", { align: "center", wordWrap: { width: 400 } })).setOrigin(0.5));
      return;
    }
    const cost = this.eco ? upgradeCost(this.eco, data.level) : null;
    if (cost) {
      const frac = Math.min(1, data.cards / cost.cards);
      const bar = this.add.graphics();
      bar.fillStyle(0x000000, 0.5);
      bar.fillRoundedRect(x - 180, 455, 360, 26, 13);
      bar.fillStyle(frac >= 1 ? 0x8ac926 : 0x48cae4, 1);
      bar.fillRoundedRect(x - 180, 455, Math.max(26, 360 * frac), 26, 13);
      this.detail.add(bar);
      this.detail.add(this.add.text(x, 468, `${t("chars.cards")}: ${data.cards}/${cost.cards}`, textStyle(18)).setOrigin(0.5).setName("char-cards"));
      const can = data.cards >= cost.cards && p.coins >= cost.coins;
      this.detail.add(
        button(this, x, 535, `${t("chars.upgrade")} 🪙 ${cost.coins}`, () => void this.upgrade(), {
          width: 360,
          height: 64,
          color: can ? 0x8ac926 : 0x6c757d,
          testId: "btn-upgrade",
        }),
      );
    } else {
      this.detail.add(this.add.text(x, 500, t("chars.maxLevel"), textStyle(24, "#ffd23f")).setOrigin(0.5));
    }
    const isSelected = p.selectedCharacter === c.id;
    this.detail.add(
      button(this, x, 615, isSelected ? t("chars.selected") : t("chars.select"), () => void this.select(), {
        width: 360,
        height: 64,
        color: isSelected ? 0x457b9d : 0x2a9d8f,
        testId: "btn-select-char",
      }),
    );
  }

  private async upgrade(): Promise<void> {
    try {
      await api.upgrade(this.selected);
      this.cameras.main.flash(200, 255, 230, 120);
      this.draw();
    } catch (e) {
      this.toast(e);
    }
  }

  private async select(): Promise<void> {
    try {
      await api.selectCharacter(this.selected);
      prefs.character = this.selected;
      this.draw();
    } catch (e) {
      this.toast(e);
    }
  }

  private toast(e: unknown): void {
    const code = e instanceof ApiError ? e.code : "error";
    const key = `err.${code}`;
    const msg = this.add.text(900, 690, t(key) === key ? t("err.generic") : t(key), textStyle(22, "#e63946")).setOrigin(0.5).setDepth(50);
    this.tweens.add({ targets: msg, alpha: 0, delay: 1800, duration: 400, onComplete: () => msg.destroy() });
  }
}
