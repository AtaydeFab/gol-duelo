import Phaser from "phaser";
import { DEFAULT_EQUIPPED, FIELD_W, getCosmetic, PRODUCTS, type CosmeticSlot, type EconomyConfig } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError, type PlayerView } from "../net/api";
import { billingAvailable, buy, loadPrices, priceOf } from "../monetization/billing";
import { cosmeticPreview } from "../game/cosmeticPreview";
import { screen } from "../game/screen";
import { topBar } from "../game/topbar";
import { button, textStyle } from "../game/ui";

const SLOTS: CosmeticSlot[] = ["outfit", "ball", "celebration", "trail"];
type Tab = CosmeticSlot | "gems";

export class ShopScene extends Phaser.Scene {
  private slot: Tab = "outfit";
  private list!: Phaser.GameObjects.Container;
  private eco: EconomyConfig | null = null;

  constructor() {
    super("Shop");
  }

  create(): void {
    screen(this, "shop.title");
    topBar(this, undefined, true);
    this.list = this.add.container(0, 0);
    [...SLOTS, "gems" as const].forEach((slot, i) =>
      button(this, 160 + i * 240, 135, slot === "gems" ? t("shop.gems") : t("slot." + slot), () => {
        this.slot = slot;
        this.draw();
      }, { width: 225, height: 54, fontSize: 19, color: slot === "gems" ? 0x9d4edd : 0x457b9d, testId: `btn-tab-${slot}` }),
    );
    void loadPrices().then(() => this.scene.isActive() && this.draw());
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
    if (this.slot === "gems") return this.drawProducts(p);
    const slot = this.slot;
    const equipped = { ...DEFAULT_EQUIPPED, ...p.equipped };
    const items = [
      { id: DEFAULT_EQUIPPED[slot] },
      ...this.eco.shop.filter((i) => getCosmetic(i.id)?.slot === slot),
      ...p.inventory.filter((id) => getCosmetic(id)?.slot === slot && !this.eco!.shop.some((s) => s.id === id)).map((id) => ({ id })),
    ] as { id: string; coins?: number; gems?: number }[];
    items.forEach((item, i) => {
      const x = 170 + (i % 5) * 235;
      const y = 280 + Math.floor(i / 5) * 250;
      const owned = p.inventory.includes(item.id) || item.id === DEFAULT_EQUIPPED[slot];
      const isEquipped = equipped[slot] === item.id;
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

  private drawProducts(p: PlayerView): void {
    if (!billingAvailable()) {
      this.list.add(this.add.text(FIELD_W / 2, 380, t("shop.onlyInApp"), textStyle(26, "#a8dadc")).setOrigin(0.5).setName("shop-only-app"));
    }
    PRODUCTS.forEach((prod, i) => {
      const x = 230 + (i % 3) * 410;
      const y = 290 + Math.floor(i / 3) * 230;
      const owned = (prod.id === "remove_ads" && p.noAds) || (prod.kind === "nonconsumable" && !!prod.grant.items?.every((it) => p.inventory.includes(it)));
      const bg = this.add.graphics();
      bg.fillStyle(0x3c096c, billingAvailable() ? 0.95 : 0.5);
      bg.fillRoundedRect(x - 185, y - 95, 370, 200, 18);
      this.list.add(bg);
      const icon = prod.grant.gems ? "💎" : prod.grant.noAds ? "🚫📺" : prod.grant.passPremium ? "👑" : "✨";
      this.list.add(this.add.text(x, y - 45, icon, textStyle(44)).setOrigin(0.5));
      this.list.add(this.add.text(x, y + 10, t("product." + prod.id), textStyle(24)).setOrigin(0.5));
      if (!billingAvailable()) return;
      this.list.add(
        button(this, x, y + 62, owned ? t("shop.owned") : (priceOf(prod.id) ?? t("shop.buy")), () => {
          if (owned) return;
          void buy(prod.id)
            .then(() => this.draw())
            .catch((e) => this.toast(e instanceof Error ? new ApiError(0, e.message) : e));
        }, { width: 220, height: 50, fontSize: 20, color: owned ? 0x6c757d : 0xf77f00, testId: `product-${prod.id}` }),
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
