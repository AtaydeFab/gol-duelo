import Phaser from "phaser";
import { FIELD_W } from "@gol/shared";
import { api, onProfile, type PlayerView } from "../net/api";
import { flag } from "../countries";
import { leagueBadge } from "./screen";
import { textStyle } from "./ui";

/** Barra superior con liga, nombre, trofeos, monedas y gemas. Se actualiza sola. */
export function topBar(scene: Phaser.Scene, onProfileClick?: () => void, currencyOnly = false): void {
  const c = scene.add.container(0, 0).setDepth(40);
  const draw = (p: PlayerView | null) => {
    c.removeAll(true);
    const bg = scene.add.graphics();
    bg.fillStyle(0x0b1d3a, 0.85);
    if (!currencyOnly) bg.fillRoundedRect(12, 8, 470, 60, 18);
    bg.fillRoundedRect(FIELD_W - 362, 8, 350, 60, 18);
    c.add(bg);
    if (!p) {
      c.add(scene.add.text(currencyOnly ? FIELD_W - 340 : 40, 38, "…", textStyle(24)).setOrigin(0, 0.5));
      return;
    }
    c.add(scene.add.text(FIELD_W - 340, 38, `🪙 ${p.coins}`, textStyle(26, "#ffd23f")).setOrigin(0, 0.5).setName("top-coins"));
    c.add(scene.add.text(FIELD_W - 170, 38, `💎 ${p.gems}`, textStyle(26, "#90e0ef")).setOrigin(0, 0.5).setName("top-gems"));
    if (currencyOnly) return;
    c.add(leagueBadge(scene, 46, 38, p.trophies, 22));
    c.add(scene.add.text(80, 26, `${flag(p.country)} ${p.displayName}`, textStyle(22)).setOrigin(0, 0.5).setName("top-name"));
    c.add(scene.add.text(80, 52, `🏆 ${p.trophies}`, textStyle(20, "#ffd23f")).setOrigin(0, 0.5).setName("top-trophies"));
    const hit = scene.add.zone(12, 8, 470, 60).setOrigin(0, 0).setInteractive({ useHandCursor: true }).setName("btn-top-profile");
    if (onProfileClick) hit.on("pointerup", onProfileClick);
    c.add(hit);
  };
  draw(api.cached());
  const off = onProfile((p) => scene.sys.isActive() && draw(p));
  scene.events.once("shutdown", off);
  void api.me().catch(() => undefined);
}
