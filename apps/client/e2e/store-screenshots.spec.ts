import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { clickButton, grant, matchState, texts, waitScene } from "./helpers";

/** Capturas para la ficha de Google Play (1920×1080), en español e inglés. Solo con STORE_SHOTS=1. */
test.skip(!process.env.STORE_SHOTS, "Solo se generan con STORE_SHOTS=1");

for (const lang of ["es", "en"] as const) {
  test.describe(`capturas ${lang}`, () => {
    test.use({ locale: lang === "es" ? "es-MX" : "en-US", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });

    test(`ficha de Play (${lang})`, async ({ page }) => {
      test.setTimeout(180_000);
      const dir = `../../store/screenshots/${lang}`;
      mkdirSync(dir, { recursive: true });
      const shot = (name: string) => page.screenshot({ path: `${dir}/${name}.png` });
      const back = () => clickButton(page, "btn-back");

      await page.goto("/");
      await page.evaluate((l) => localStorage.setItem("gol.lang", l), lang);
      await waitScene(page, "Menu");
      await grant(page, {
        coins: 1450,
        gems: 120,
        trophies: 1260,
        characters: [{ id: "brasa", cards: 8 }, { id: "escarcha", cards: 3 }, { id: "rayo", cards: 4 }],
        items: ["ball_neon", "trail_comet"],
        chest_add: { type: "gold", slot: 0 },
      });
      await grant(page, { chest_add: { type: "silver", slot: 1 } });
      await grant(page, { chest_add: { type: "wood", slot: 2 } });
      await page.reload();
      await waitScene(page, "Menu");
      await expect.poll(async () => (await texts(page)).some((s) => s.includes("1260")), { timeout: 10_000 }).toBe(true);
      await page.waitForTimeout(600);
      await shot("01-menu");

      // Partido contra la IA con algo de acción.
      await clickButton(page, "btn-training");
      await clickButton(page, "btn-diff-2");
      await waitScene(page, "Match");
      await expect.poll(async () => (await matchState(page))?.phase, { timeout: 10_000 }).toBe("play");
      await page.keyboard.down("d");
      await page.waitForTimeout(700);
      await page.keyboard.down("w");
      await page.waitForTimeout(250);
      await shot("02-partido");
      await page.keyboard.up("w");
      await page.keyboard.up("d");
      await clickButton(page, "btn-pause");
      await clickButton(page, "btn-quit");
      await waitScene(page, "Menu");

      await clickButton(page, "chest-slot-0");
      await waitScene(page, "Chest");
      await clickButton(page, "btn-chest-open-now");
      await page.waitForTimeout(2500);
      await shot("03-cofre");
      await clickButton(page, "btn-chest-continue");

      await clickButton(page, "btn-characters");
      await waitScene(page, "Characters");
      await clickButton(page, "char-brasa");
      await page.waitForTimeout(400);
      await shot("04-personajes");
      await back();

      await clickButton(page, "btn-shop");
      await waitScene(page, "Shop");
      await clickButton(page, "btn-tab-ball");
      await page.waitForTimeout(400);
      await shot("05-tienda");
      await back();

      await clickButton(page, "btn-pass");
      await waitScene(page, "Pass");
      await clickButton(page, "btn-tab-pass");
      await page.waitForTimeout(800);
      await shot("06-pase");
      await back();

      await clickButton(page, "btn-ranking");
      await waitScene(page, "Ranking");
      await page.waitForTimeout(800);
      await shot("07-ranking");
    });
  });
}

export type { Page };
