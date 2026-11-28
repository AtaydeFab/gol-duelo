import Phaser from "phaser";
import { api, onProfile, type PlayerView } from "../net/api";
import { t } from "../i18n";
import { formatDuration } from "./chestUi";
import { secondsUntil } from "./clock";
import { textStyle } from "./ui";

/** Fila de 4 ranuras de cofre. Toca un cofre para abrir su pantalla. */
export function chestSlots(scene: Phaser.Scene, x: number, y: number): void {
  const c = scene.add.container(x, y).setDepth(20);
  const W = 140;
  const H = 128;
  let timers: Phaser.GameObjects.Text[] = [];
  const draw = (p: PlayerView | null) => {
    c.removeAll(true);
    timers = [];
    for (let slot = 0; slot < 4; slot++) {
      const sx = slot * (W + 12);
      const bg = scene.add.graphics();
      bg.fillStyle(0x0b1d3a, 0.85);
      bg.fillRoundedRect(sx, 0, W, H, 16);
      bg.lineStyle(3, 0xffffff, 0.35);
      bg.strokeRoundedRect(sx, 0, W, H, 16);
      c.add(bg);
      const chest = p?.chests.find((ch) => ch.slot === slot);
      if (!chest) {
        c.add(scene.add.text(sx + W / 2, H / 2, t("chest.empty"), textStyle(15, "#a8dadc", { align: "center", wordWrap: { width: W - 16 } })).setOrigin(0.5));
        continue;
      }
      const img = scene.add.image(sx + W / 2, 52, `chest-${chest.type}`).setScale(0.8);
      const label = scene.add.text(sx + W / 2, H - 18, "", textStyle(17)).setOrigin(0.5);
      label.setData("chest", chest);
      timers.push(label);
      const zone = scene.add.zone(sx, 0, W, H).setOrigin(0, 0).setInteractive({ useHandCursor: true }).setName(`chest-slot-${slot}`);
      zone.on("pointerup", () => scene.scene.start("Chest", { chestId: chest.id }));
      c.add([img, label, zone]);
      if (chest.state === "unlocking" && secondsUntil(chest.unlockAt) <= 0) {
        scene.tweens.add({ targets: img, scale: 0.9, yoyo: true, repeat: -1, duration: 500 });
      }
    }
    update();
  };
  const update = () => {
    for (const label of timers) {
      const chest = label.getData("chest") as PlayerView["chests"][number];
      if (chest.state === "locked") label.setText(t("chest.locked")).setColor("#ffffff");
      else {
        const left = secondsUntil(chest.unlockAt);
        if (left <= 0) label.setText(t("chest.ready")).setColor("#8ac926");
        else label.setText(formatDuration(left)).setColor("#ffd23f");
      }
    }
  };
  draw(api.cached());
  const off = onProfile((p) => scene.sys.isActive() && draw(p));
  const timer = scene.time.addEvent({ delay: 1000, loop: true, callback: update });
  scene.events.once("shutdown", () => {
    off();
    timer.remove();
  });
}
