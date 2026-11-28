import Phaser from "phaser";
import { FIELD_W, gemsToOpen, getCharacter, type ChestType, type EconomyConfig } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError, type ChestContents, type PlayerView } from "../net/api";
import { charTextureKey } from "../game/art";
import { formatDuration, oddsPanel } from "../game/chestUi";
import { secondsUntil } from "../game/clock";
import { vibrate } from "../game/feedback";
import { play } from "../game/audio";
import { adsAvailable, showRewarded } from "../monetization/ads";
import { screen } from "../game/screen";
import { topBar } from "../game/topbar";
import { button, textStyle } from "../game/ui";

export class ChestScene extends Phaser.Scene {
  private chestId = "";
  private eco: EconomyConfig | null = null;
  private ui: Phaser.GameObjects.GameObject[] = [];
  private img!: Phaser.GameObjects.Image;
  private status!: Phaser.GameObjects.Text;
  private busy = false;

  constructor() {
    super("Chest");
  }

  init(data: { chestId: string }): void {
    this.chestId = data.chestId;
    this.ui = [];
    this.busy = false;
  }

  create(): void {
    screen(this, "chest.title");
    topBar(this, undefined, true);
    this.status = this.add.text(FIELD_W / 2, 470, "", textStyle(30)).setOrigin(0.5).setName("chest-status");
    this.img = this.add.image(FIELD_W / 2, 320, "chest-wood").setScale(2.2).setVisible(false);
    void api.economy().then((eco) => {
      this.eco = eco;
      this.render();
    });
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.tick() });
  }

  private key = "";

  /** Cada segundo: si cambió el estado se redibuja; si no, solo el texto del tiempo. */
  private tick(): void {
    if (this.busy || !this.eco) return;
    const chest = this.chest();
    if (!chest) return;
    const def = this.eco.chests[chest.type as ChestType];
    const left = chest.state === "unlocking" ? secondsUntil(chest.unlockAt) : def.unlockSeconds;
    const key = `${chest.state}|${left <= 0}|${gemsToOpen(this.eco, left)}`;
    if (key !== this.key) this.render();
    else if (chest.state === "unlocking" && left > 0) this.status.setText(`⏱ ${formatDuration(left)}`);
  }

  private chest(): PlayerView["chests"][number] | undefined {
    return api.cached()?.chests.find((c) => c.id === this.chestId);
  }

  private clear(): void {
    for (const o of this.ui) o.destroy();
    this.ui = [];
  }

  private render(): void {
    if (this.busy || !this.eco) return;
    const chest = this.chest();
    const p = api.cached();
    this.clear();
    if (!chest || !p) {
      this.img.setVisible(false);
      this.status.setText("");
      return;
    }
    const type = chest.type as ChestType;
    this.img.setTexture(`chest-${type}`).setVisible(true);
    this.ui.push(this.add.text(FIELD_W / 2, 170, t("chest." + type), textStyle(40, "#ffd23f")).setOrigin(0.5));
    const def = this.eco.chests[type];
    const left = chest.state === "unlocking" ? secondsUntil(chest.unlockAt) : def.unlockSeconds;
    const ready = chest.state === "unlocking" && left <= 0;
    const gems = gemsToOpen(this.eco, left);
    this.key = `${chest.state}|${left <= 0}|${gems}`;
    const unlockingOther = p.chests.some((c) => c.state === "unlocking" && c.id !== chest.id);
    if (ready) {
      this.status.setText(t("chest.ready"));
      this.ui.push(button(this, FIELD_W / 2 - (adsAvailable() ? 200 : 0), 560, t("chest.open"), () => void this.open(false), { width: 360, color: 0x8ac926, testId: "btn-chest-open" }));
      if (adsAvailable())
        this.ui.push(button(this, FIELD_W / 2 + 200, 560, `▶ ${t("chest.openDouble")}`, () => void this.openWithAd("chest_double"), { width: 360, color: 0xf77f00, testId: "btn-chest-ad-double" }));
    } else {
      if (adsAvailable())
        this.ui.push(button(this, FIELD_W / 2, 640, `▶ ${t("chest.openWithAd")}`, () => void this.openWithAd("chest_now"), { width: 360, height: 56, fontSize: 22, color: 0xf77f00, testId: "btn-chest-ad-now" }));
      this.status.setText(chest.state === "locked" ? `${t("chest.locked")} · ⏱ ${formatDuration(def.unlockSeconds)}` : `⏱ ${formatDuration(left)}`);
      if (chest.state === "locked") {
        this.ui.push(
          button(this, FIELD_W / 2 - 200, 560, unlockingOther ? t("chest.waitOther") : t("chest.unlock"), () => void this.unlock(), {
            width: 360,
            color: unlockingOther ? 0x6c757d : 0x2a9d8f,
            testId: "btn-chest-unlock",
          }),
        );
      }
      this.ui.push(
        button(this, chest.state === "locked" ? FIELD_W / 2 + 200 : FIELD_W / 2, 560, `${t("chest.openNow")} 💎 ${gems}`, () => void this.open(true), {
          width: 360,
          color: 0x9d4edd,
          testId: "btn-chest-open-now",
        }),
      );
    }
    this.ui.push(button(this, FIELD_W - 150, 660, t("odds.button"), () => this.showOdds(), { width: 260, height: 56, fontSize: 20, color: 0x457b9d, testId: "btn-odds" }));
  }

  private async unlock(): Promise<void> {
    try {
      await api.unlockChest(this.chestId);
      this.render();
    } catch (e) {
      this.toast(e);
    }
  }

  private toast(e: unknown): void {
    const code = e instanceof ApiError ? e.code : "error";
    const msg = this.add.text(FIELD_W / 2, 640, t(`err.${code}`) === `err.${code}` ? t("err.generic") : t(`err.${code}`), textStyle(24, "#e63946")).setOrigin(0.5);
    this.tweens.add({ targets: msg, alpha: 0, delay: 1800, duration: 400, onComplete: () => msg.destroy() });
  }

  private showOdds(): void {
    if (!this.eco) return;
    const shade = this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x000000, 0.6).setInteractive().setDepth(80);
    const panel = oddsPanel(this, this.eco, FIELD_W / 2, 370).setDepth(81);
    const close = button(this, FIELD_W / 2 + 470, 120, "✕", () => [shade, panel, close].forEach((o) => o.destroy()), {
      width: 60,
      height: 60,
      color: 0xe63946,
      testId: "btn-odds-close",
    }).setDepth(82);
  }

  private async openWithAd(action: "chest_now" | "chest_double"): Promise<void> {
    if (this.busy) return;
    if (!(await showRewarded())) return;
    await this.open(false, () => api.adReward(action, this.chestId) as Promise<ChestContents>);
  }

  private async open(payGems: boolean, opener?: () => Promise<ChestContents>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    let contents: ChestContents;
    try {
      contents = opener ? await opener() : await api.openChest(this.chestId, payGems);
    } catch (e) {
      this.busy = false;
      this.toast(e);
      return;
    }
    this.clear();
    this.status.setText("");
    vibrate([30, 40, 30, 40, 80]);
    this.tweens.add({
      targets: this.img,
      angle: { from: -8, to: 8 },
      duration: 70,
      yoyo: true,
      repeat: 6,
      onComplete: () => {
        this.cameras.main.flash(250, 255, 240, 200);
        play("chest");
        this.img.setVisible(false);
        this.showRewards(contents);
      },
    });
  }

  private showRewards(c: ChestContents): void {
    const items: { label: string; texture?: string }[] = [];
    if (c.coins) items.push({ label: `🪙 +${c.coins}` });
    if (c.gems) items.push({ label: `💎 +${c.gems}` });
    for (const card of c.cards) items.push({ label: `${t(getCharacter(card.character).nameKey)} ×${card.amount}`, texture: charTextureKey(card.character) });
    if (c.cosmetic) items.push({ label: `✨ ${t("item." + c.cosmetic)}` });
    const startX = FIELD_W / 2 - ((items.length - 1) * 210) / 2;
    items.forEach((it, i) => {
      const x = startX + i * 210;
      const box = this.add.container(x, 330).setAlpha(0).setScale(0.3);
      const bg = this.add.graphics();
      bg.fillStyle(0x1d3557, 1);
      bg.fillRoundedRect(-95, -110, 190, 220, 18);
      bg.lineStyle(4, 0xffd23f, 1);
      bg.strokeRoundedRect(-95, -110, 190, 220, 18);
      box.add(bg);
      if (it.texture) box.add(this.add.image(0, -25, it.texture).setScale(1.1));
      box.add(this.add.text(0, it.texture ? 75 : 0, it.label, textStyle(it.texture ? 20 : 30, "#ffffff", { align: "center", wordWrap: { width: 180 } })).setOrigin(0.5).setName(`reward-${i}`));
      this.tweens.add({ targets: box, alpha: 1, scale: 1, delay: 250 + i * 280, duration: 350, ease: "Back.Out" });
      this.ui.push(box);
    });
    this.time.delayedCall(400 + items.length * 280, () => {
      this.ui.push(button(this, FIELD_W / 2, 600, t("common.continue"), () => this.scene.start("Menu"), { width: 320, testId: "btn-chest-continue" }));
    });
  }
}
