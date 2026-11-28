import Phaser from "phaser";
import { FIELD_W, LEAGUES, leagueFor } from "@gol/shared";
import { t } from "../i18n";
import { drawStadium } from "./MatchView";
import { button, textStyle } from "./ui";

/** Fondo, título y botón de volver comunes a las pantallas de menú. */
export function screen(scene: Phaser.Scene, titleKey: string, back = "Menu"): void {
  drawStadium(scene);
  scene.cameras.main.fadeIn(180, 11, 29, 58);
  scene.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x0b1d3a, 0.78);
  scene.add.text(FIELD_W / 2, 52, t(titleKey), textStyle(52, "#ffd23f")).setOrigin(0.5);
  button(scene, 100, 52, "◀", () => scene.scene.start(back), { width: 80, height: 64, color: 0x457b9d, testId: "btn-back" });
}

export function hex(color: number): string {
  return "#" + color.toString(16).padStart(6, "0");
}

/** Insignia de liga (escudo de color con la inicial). */
export function leagueBadge(scene: Phaser.Scene, x: number, y: number, trophies: number, size = 40): Phaser.GameObjects.Container {
  const league = leagueFor(trophies);
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.35);
  g.fillCircle(2, 3, size);
  g.fillStyle(league.color, 1);
  g.fillCircle(0, 0, size);
  g.lineStyle(4, 0xffffff, 0.9);
  g.strokeCircle(0, 0, size);
  const idx = LEAGUES.indexOf(league);
  const stars = scene.add.text(0, 0, "★".repeat(idx + 1), textStyle(Math.round(size * (idx > 2 ? 0.32 : 0.45)), "#ffffff")).setOrigin(0.5);
  return scene.add.container(x, y, [g, stars]);
}

export function leagueName(trophies: number): string {
  return t(leagueFor(trophies).nameKey);
}
