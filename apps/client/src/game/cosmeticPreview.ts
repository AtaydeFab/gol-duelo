import Phaser from "phaser";
import { getCosmetic } from "@gol/shared";
import { api } from "../net/api";
import { ballTextureKey, ensureCharTexture } from "./art";

/** Miniatura de un cosmético para la tienda y el pase. */
export function cosmeticPreview(scene: Phaser.Scene, id: string, x: number, y: number, size = 70): Phaser.GameObjects.GameObject[] {
  const def = getCosmetic(id);
  if (!def) return [];
  switch (def.slot) {
    case "outfit": {
      const ch = api.cached()?.selectedCharacter ?? "rayo";
      return [scene.add.image(x, y, ensureCharTexture(scene, ch, id)).setDisplaySize(size * 1.2, size * 1.2)];
    }
    case "ball":
      return [scene.add.image(x, y, ballTextureKey(id)).setDisplaySize(size * 0.8, size * 0.8)];
    case "celebration":
    case "trail": {
      const g = scene.add.graphics();
      def.colors.forEach((c, i) => {
        const a = (i / Math.max(1, def.colors.length)) * Math.PI * 2;
        g.fillStyle(c, 1);
        if (def.slot === "trail") g.fillCircle(x - size / 2 + (i * size) / Math.max(1, def.colors.length - 1 || 1), y + Math.sin(i) * 6, 8 + i);
        else g.fillCircle(x + Math.cos(a) * size * 0.3, y + Math.sin(a) * size * 0.3, 10);
      });
      return [g];
    }
  }
}
