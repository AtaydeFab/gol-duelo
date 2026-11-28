import Phaser from "phaser";
import { chestDropOdds, rangeText, rarityOdds, CHARACTERS, type EconomyConfig, type ChestType } from "@gol/shared";
import { t } from "../i18n";
import { textStyle } from "./ui";

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

/** Panel de probabilidades (obligatorio en Google Play para cajas de botín). */
export function oddsPanel(scene: Phaser.Scene, eco: EconomyConfig, x: number, y: number): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const bg = scene.add.graphics();
  bg.fillStyle(0x0b1d3a, 0.95);
  bg.fillRoundedRect(-520, -270, 1040, 540, 24);
  bg.lineStyle(4, 0xffd23f, 1);
  bg.strokeRoundedRect(-520, -270, 1040, 540, 24);
  c.add(bg);
  c.add(scene.add.text(0, -240, t("odds.title"), textStyle(34, "#ffd23f")).setOrigin(0.5).setName("odds-title"));
  // Probabilidad de cada cofre al ganar
  c.add(scene.add.text(-490, -195, t("odds.chestOnWin"), textStyle(22, "#a8dadc")).setOrigin(0, 0.5));
  chestDropOdds(eco).forEach((o, i) => {
    c.add(scene.add.text(-490 + i * 250, -160, `${t("chest." + o.key)}: ${o.percent}%`, textStyle(22)).setOrigin(0, 0.5));
  });
  // Contenido de cada cofre
  c.add(scene.add.text(-490, -115, t("odds.contents"), textStyle(22, "#a8dadc")).setOrigin(0, 0.5));
  (Object.keys(eco.chests) as ChestType[]).forEach((type, i) => {
    const d = eco.chests[type];
    const line = `${t("chest." + type)}: 🪙 ${rangeText(d.coins)} · 💎 ${rangeText(d.gems)} · ${t("odds.cards", { n: d.cards })} · ${t("odds.cosmetic")} ${Math.round(d.cosmeticChance * 1000) / 10}% · ⏱ ${formatDuration(d.unlockSeconds)}`;
    c.add(scene.add.text(-490, -80 + i * 34, line, textStyle(19)).setOrigin(0, 0.5));
  });
  // Rareza de las cartas
  c.add(scene.add.text(-490, 70, t("odds.rarity"), textStyle(22, "#a8dadc")).setOrigin(0, 0.5));
  rarityOdds(eco).forEach((o, i) => {
    const names = CHARACTERS.filter((ch) => ch.rarity === o.key)
      .map((ch) => t(ch.nameKey))
      .join(", ");
    c.add(scene.add.text(-490, 105 + i * 34, `${t("rarity." + o.key)} ${o.percent}%: ${names}`, textStyle(19)).setOrigin(0, 0.5));
  });
  c.add(scene.add.text(0, 230, t("odds.note"), textStyle(16, "#a8dadc", { wordWrap: { width: 980 }, align: "center" })).setOrigin(0.5));
  return c;
}
