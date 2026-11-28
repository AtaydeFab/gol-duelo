import { expect, test, type Page } from "@playwright/test";
import { clickButton, collectErrors, matchState, shot, waitScene } from "./helpers";

const step = (page: Page) => page.evaluate(() => window.__gol!.registry("tutorialStep") as string);

async function hold(page: Page, key: string, ms: number) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

test("tutorial completo con el teclado", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-tutorial");
  await waitScene(page, "Tutorial");
  await expect.poll(() => step(page)).toBe("move");
  await shot(page, "03-tutorial");

  // 1. Moverse hasta la marca.
  await page.keyboard.down("d");
  await expect.poll(() => step(page), { timeout: 10_000 }).toBe("jump");
  await page.keyboard.up("d");

  // 2. Saltar.
  await hold(page, "w", 200);
  await expect.poll(() => step(page)).toBe("kick");

  // 3 y 4. Acercarse a la pelota y patear hasta pasar los pasos de patada y gol.
  const deadline = Date.now() + 45_000;
  let current = await step(page);
  while (current !== "power" && Date.now() < deadline) {
    const m = (await matchState(page))!;
    const gap = m.ball.x - m.players[0].x;
    if (gap < 0) await hold(page, "a", 70);
    else if (gap > 140) await hold(page, "d", 70);
    else {
      // Patear mientras se avanza hacia la pelota.
      await page.keyboard.down("d");
      await hold(page, "s", 70);
      await page.keyboard.up("d");
      await page.waitForTimeout(150);
    }
    current = await step(page);
  }
  expect(current).toBe("power");

  // 5. Habilidad.
  await hold(page, "e", 120);
  await expect.poll(() => step(page)).toBe("done");
  await shot(page, "04-tutorial-terminado");
  await clickButton(page, "btn-tut-menu");
  await waitScene(page, "Menu");
  expect(await page.evaluate(() => localStorage.getItem("gol.tutorialDone"))).toBe("1");
  expect(errors).toEqual([]);
});
