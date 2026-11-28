import Phaser from "phaser";
import { FIELD_W, GAME_NAME } from "@gol/shared";
import { t } from "../i18n";
import { drawStadium } from "../game/MatchView";
import { button, textStyle } from "../game/ui";

export class MenuScene extends Phaser.Scene {
  constructor() {
    super("Menu");
  }
  create(): void {
    drawStadium(this);
    this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x0b1d3a, 0.45);
    this.add.text(FIELD_W / 2, 150, GAME_NAME.toUpperCase(), textStyle(96, "#ffd23f")).setOrigin(0.5);
    button(this, FIELD_W / 2, 360, t("menu.local2p"), () => this.scene.start("Match", { mode: "local2p", characters: ["rayo", "canon"] }), {
      width: 420,
      testId: "btn-local2p",
    });
  }
}
