import Phaser from "phaser";
import { DEFAULT_EQUIPPED, FIELD_W, getCosmetic, type CosmeticSlot, type EconomyConfig } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError } from "../net/api";
import { cosmeticPreview } from "../game/cosmeticPreview";
import { screen } from "../game/screen";
import { topBar } from "../game/topbar";
import { button, textStyle } from "../game/ui";

const SLOTS: CosmeticSlot[] = ["outfit", "ball", "celebration", "trail"];

export class ShopScene extends Phaser.Scene {
  private slot: CosmeticSlot = "outfit";
  private list!: Phaser.GameObjects.Container;
  private eco: EconomyConfig | null = null;

  constructor() {
    super("Shop");
  }

  create(): void {
    screen(this, "shop.title");
    topBar(this, undefined, true);
    this.list = this.add.container(0, 0);
    SLOTS.forEach((slot, i) =>
      button(this, 250 + i * 260, 135, t("slot." + slot), () => {
        this.slot = slot;
        this.draw();
      }, { width: 240, height: 54, fontSize: 20, color: 0x457b9d, testId: `btn-tab-${slot}` }),
    );
    void api.economy().then((e) => {
      this.eco = e;
      this.draw();
    });
    void api.me().then(() => this.scene.isActive() && this.draw()).catch(() => undefined);
  }

  private draw(): void {
    this.list.removeAll(true);
    const p = api.cached();
    if (!this.eco || !p) return;
    const equipped = { ...DEFAULT_EQUIPPED, ...p.equipped };
    const items = [
      { id: DEFAULT_EQUIPPED[this.slot] },
      ...this.eco.shop.filter((i) => getCosmetic(i.id)?.slot === this.slot),
      ...p.inventory.filter((id) => getCosmetic(id)?.slot === this.slot && !this.eco!.shop.some((s) => s.id === id)).map((id) => ({ id })),
    ] as { id: string; coins?: number; gems?: number }[];
    items.forEach((item, i) => {
      const x = 170 + (i % 5) * 235;
      const y = 280 + Math.floor(i / 5) * 250;
      const owned = p.inventory.includes(item.id) || item.id === DEFAULT_EQUIPPED[this.slot];
      const isEquipped = equipped[this.slot] === item.id;
      const bg = this.add.graphics();
      bg.fillStyle(isEquipped ? 0x2a9d8f : 0x1d3557, 0.95);
      bg.fillRoundedRect(x - 105, y - 105, 210, 225, 18);
      this.list.add(bg);
      this.list.add(cosmeticPreview(this, item.id, x, y - 35));
      this.list.add(this.add.text(x, y + 40, t("item." + item.id), textStyle(18, "#ffffff", { align: "center", wordWrap: { width: 190 } })).setOrigin(0.5));
      let label: string;
      let color: number;
      let action: () => Promise<unknown>;
      if (isEquipped) {
        label = t("shop.equipped");
        color = 0x6c757d;
        action = async () => undefined;
      } else if (owned) {
        label = t("shop.equip");
        color = 0x2a9d8f;
        action = () => api.equip(item.id);
      } else {
        label = item.coins !== undefined ? `🪙 ${item.coins}` : `💎 ${item.gems}`;
        color = 0xf77f00;
        const affordable = item.coins !== undefined ? p.coins >= item.coins : p.gems >= (item.gems ?? 0);
        action = () => (affordable ? api.buy(item.id) : Promise.reject(new ApiError(409, item.coins !== undefined ? "not_enough_coins" : "not_enough_gems")));
      }
      this.list.add(
        button(this, x, y + 88, label, () => void action().then(() => this.draw()).catch((e) => this.toast(e)), {
          width: 180,
          height: 48,
          fontSize: 18,
          color,
          testId: `shop-${item.id}`,
        }),
      );
    });
  }

  private toast(e: unknown): void {
    const code = e instanceof ApiError ? e.code : "error";
    const key = `err.${code}`;
    const msg = this.add.text(FIELD_W / 2, 690, t(key) === key ? t("err.generic") : t(key), textStyle(22, "#e63946")).setOrigin(0.5).setDepth(50);
    this.tweens.add({ targets: msg, alpha: 0, delay: 1800, duration: 400, onComplete: () => msg.destroy() });
  }
}
