import Phaser from "phaser";
import { FIELD_W, getCharacter } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError, type MissionView, type PassReward, type PassView } from "../net/api";
import { formatDuration } from "../game/chestUi";
import { secondsUntil } from "../game/clock";
import { cosmeticPreview } from "../game/cosmeticPreview";
import { screen } from "../game/screen";
import { topBar } from "../game/topbar";
import { button, textStyle } from "../game/ui";
import { adsAvailable, showRewarded } from "../monetization/ads";
import { billingAvailable, buy, priceOf } from "../monetization/billing";

type Tab = "missions" | "pass";

export class PassScene extends Phaser.Scene {
  private tab: Tab = "missions";
  private body!: Phaser.GameObjects.Container;
  private scrollX = 0;
  private premiumHandler: (() => void) | null = null;

  constructor() {
    super("Pass");
  }

  init(data: { tab?: Tab }): void {
    this.tab = data.tab ?? "missions";
    this.scrollX = 0;
  }

  /** La compra del pase premium la conecta el módulo de pagos (F11). */
  setPremiumHandler(fn: (() => void) | null): void {
    this.premiumHandler = fn;
  }

  create(): void {
    screen(this, "pass.title");
    topBar(this, undefined, true);
    this.body = this.add.container(0, 0);
    button(this, FIELD_W / 2 - 160, 135, t("pass.missions"), () => this.show("missions"), { width: 280, height: 54, fontSize: 20, color: 0x457b9d, testId: "btn-tab-missions" });
    button(this, FIELD_W / 2 + 160, 135, t("pass.pass"), () => this.show("pass"), { width: 280, height: 54, fontSize: 20, color: 0x9d4edd, testId: "btn-tab-pass" });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (this.tab === "pass" && p.isDown && p.y > 300) this.scroll(-(p.x - p.prevPosition.x));
    });
    this.input.on("wheel", (_p: unknown, _o: unknown, dx: number, dy: number) => this.tab === "pass" && this.scroll(dx || dy));
    this.show(this.tab);
  }

  private show(tab: Tab): void {
    this.tab = tab;
    this.body.removeAll(true);
    this.body.add(this.add.text(FIELD_W / 2, 400, t("common.loading"), textStyle(28)).setOrigin(0.5));
    const load = tab === "missions" ? api.missions().then((r) => this.drawMissions(r.missions)) : api.pass().then((r) => this.drawPass(r));
    load.catch(() => {
      if (!this.scene.isActive()) return;
      this.body.removeAll(true);
      this.body.add(this.add.text(FIELD_W / 2, 400, t("online.error"), textStyle(28)).setOrigin(0.5));
    });
  }

  private drawMissions(missions: MissionView[]): void {
    if (!this.scene.isActive() || this.tab !== "missions") return;
    this.body.removeAll(true);
    missions.forEach((m, i) => {
      const y = 205 + i * 78;
      const done = m.progress >= m.target;
      this.body.add(this.add.rectangle(FIELD_W / 2, y, 1100, 68, m.scope === "daily" ? 0x1d3557 : 0x3c096c, 0.9));
      this.body.add(this.add.text(110, y - 14, `${t("pass." + m.scope)} · ${t("mission." + m.kind, { n: m.target })}`, textStyle(20)).setOrigin(0, 0.5).setName(`mission-${i}`));
      const bar = this.add.graphics();
      bar.fillStyle(0x000000, 0.5);
      bar.fillRoundedRect(110, y + 6, 420, 16, 8);
      bar.fillStyle(done ? 0x8ac926 : 0x48cae4, 1);
      bar.fillRoundedRect(110, y + 6, Math.max(16, (420 * m.progress) / m.target), 16, 8);
      this.body.add(bar);
      this.body.add(this.add.text(545, y + 14, `${m.progress}/${m.target}`, textStyle(16)).setOrigin(0, 0.5));
      this.body.add(this.add.text(760, y, `🪙 ${m.coins}  ⭐ ${m.passXp}`, textStyle(20, "#ffd23f")).setOrigin(0, 0.5));
      if (m.claimed) this.body.add(this.add.text(1110, y, "✔", textStyle(30, "#8ac926")).setOrigin(0.5));
      else
        this.body.add(
          button(this, 1080, y, t("pass.claim"), () => void this.claimMission(m.id), {
            width: 150,
            height: 48,
            fontSize: 18,
            color: done ? 0x8ac926 : 0x6c757d,
            testId: `btn-claim-mission-${i}`,
          }),
        );
    });
    if (adsAvailable())
      this.body.add(button(this, FIELD_W / 2, 680, `▶ ${t("pass.rerollMissions")}`, () => void this.rerollMissions(), { width: 420, height: 50, fontSize: 20, color: 0xf77f00, testId: "btn-reroll" }));
  }

  private async buyPremium(): Promise<void> {
    if (this.premiumHandler) return this.premiumHandler();
    if (!billingAvailable()) return this.toast(new ApiError(0, "billing_unavailable"));
    try {
      await buy("pass_premium");
      this.show("pass");
    } catch (e) {
      this.toast(e);
    }
  }

  private async rerollMissions(): Promise<void> {
    if (!(await showRewarded())) return;
    try {
      const r = (await api.adReward("mission_reroll")) as { missions: MissionView[] };
      this.drawMissions(r.missions);
    } catch (e) {
      this.toast(e);
    }
  }

  private async claimMission(id: string): Promise<void> {
    try {
      const r = await api.claimMission(id);
      this.cameras.main.flash(150, 255, 230, 120);
      this.drawMissions(r.missions);
    } catch (e) {
      this.toast(e);
    }
  }

  private rewardLabel(r: PassReward): string {
    if (r.coins) return `🪙 ${r.coins}`;
    if (r.gems) return `💎 ${r.gems}`;
    if (r.cards) return `${t(getCharacter(r.cards.character).nameKey)} ×${r.cards.amount}`;
    if (r.item) return t("item." + r.item);
    return "";
  }

  private drawPass(p: PassView): void {
    if (!this.scene.isActive() || this.tab !== "pass") return;
    this.body.removeAll(true);
    const left = secondsUntil(p.season.endsAt);
    this.body.add(this.add.text(80, 200, `${t("pass.season")} ${p.season.number} · ${t("pass.endsIn")} ${formatDuration(left)}`, textStyle(22)).setOrigin(0, 0.5));
    const inTier = p.xp % p.xpPerTier;
    this.body.add(this.add.text(80, 235, `${t("pass.tier")} ${p.tier} · ⭐ ${inTier}/${p.xpPerTier}`, textStyle(22, "#ffd23f")).setOrigin(0, 0.5).setName("pass-tier"));
    if (!p.premium) {
      this.body.add(
        button(this, FIELD_W - 230, 215, `${t("pass.buyPremium")}${priceOf("pass_premium") ? " · " + priceOf("pass_premium") : ""}`, () => void this.buyPremium(), {
          width: 360,
          height: 60,
          fontSize: 20,
          color: 0xf77f00,
          testId: "btn-buy-premium",
        }),
      );
    } else this.body.add(this.add.text(FIELD_W - 230, 215, `👑 ${t("pass.premiumActive")}`, textStyle(24, "#ffd23f")).setOrigin(0.5));

    const track = this.add.container(-this.scrollX, 0);
    this.body.add(this.add.text(30, 360, t("pass.free"), textStyle(18, "#a8dadc")).setOrigin(0, 0.5).setAngle(-90));
    this.body.add(this.add.text(30, 560, t("pass.premium"), textStyle(18, "#ffd23f")).setOrigin(0, 0.5).setAngle(-90));
    p.tiers.forEach((tier, i) => {
      const x = 120 + i * 150;
      const unlocked = i < p.tier;
      track.add(this.add.text(x, 285, String(i + 1), textStyle(22, unlocked ? "#ffd23f" : "#6c757d")).setOrigin(0.5));
      for (const [row, kind] of [
        [370, "free"],
        [560, "premium"],
      ] as const) {
        const reward = tier[kind];
        const claimed = (kind === "free" ? p.claimedFree : p.claimedPremium).includes(i);
        const bg = this.add.graphics();
        bg.fillStyle(kind === "free" ? 0x1d3557 : 0x5a189a, unlocked ? 0.95 : 0.45);
        bg.fillRoundedRect(x - 65, row - 70, 130, 150, 14);
        track.add(bg);
        if (reward.item) track.add(cosmeticPreview(this, reward.item, x, row - 20, 56));
        track.add(this.add.text(x, row + (reward.item ? 35 : -10), this.rewardLabel(reward), textStyle(16, "#ffffff", { align: "center", wordWrap: { width: 120 } })).setOrigin(0.5));
        if (claimed) track.add(this.add.text(x, row + 58, "✔", textStyle(26, "#8ac926")).setOrigin(0.5));
        else if (unlocked && (kind === "free" || p.premium))
          track.add(
            button(this, x, row + 58, t("pass.claim"), () => void this.claimTier(i, kind), {
              width: 116,
              height: 38,
              fontSize: 15,
              color: 0x8ac926,
              testId: `btn-claim-${kind}-${i}`,
            }),
          );
        else track.add(this.add.text(x, row + 58, "🔒", textStyle(20)).setOrigin(0.5));
      }
    });
    track.setData("width", 120 + p.tiers.length * 150);
    this.body.add(track);
    const mask = this.make.graphics({}, false);
    mask.fillRect(60, 260, FIELD_W - 60, 460);
    track.setMask(mask.createGeometryMask());
    this.body.setData("track", track);
  }

  private scroll(dx: number): void {
    const track = this.body.getData("track") as Phaser.GameObjects.Container | undefined;
    if (!track) return;
    const max = Math.max(0, (track.getData("width") as number) - FIELD_W + 60);
    this.scrollX = Math.max(0, Math.min(max, this.scrollX + dx));
    track.x = -this.scrollX;
  }

  private async claimTier(tier: number, track: "free" | "premium"): Promise<void> {
    try {
      const r = await api.claimPass(tier, track);
      this.cameras.main.flash(150, 255, 230, 120);
      this.drawPass(r.pass);
    } catch (e) {
      this.toast(e);
    }
  }

  private toast(e: unknown): void {
    const code = e instanceof ApiError ? e.code : "error";
    const key = `err.${code}`;
    const msg = this.add.text(FIELD_W / 2, 690, t(key) === key ? t("err.generic") : t(key), textStyle(22, "#e63946")).setOrigin(0.5).setDepth(50);
    this.tweens.add({ targets: msg, alpha: 0, delay: 1800, duration: 400, onComplete: () => msg.destroy() });
  }
}
