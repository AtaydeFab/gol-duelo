import Phaser from "phaser";
import { FIELD_H, FIELD_W, GAME_NAME } from "@gol/shared";
import { BootScene } from "./scenes/BootScene";
import { MenuScene } from "./scenes/MenuScene";
import { MatchScene } from "./scenes/MatchScene";
import { installTestHooks } from "./testHooks";

document.title = GAME_NAME;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: FIELD_W,
  height: FIELD_H,
  backgroundColor: "#0b3d2e",
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 4 },
  render: { antialias: true },
  scene: [BootScene, MenuScene, MatchScene],
});

installTestHooks(game);
