import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, matchState, shot, texts, waitScene } from "./helpers";

test("partido contra la IA hasta el final", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-char-next");
  await clickButton(page, "btn-training");
  await clickButton(page, "btn-diff-2");
  await waitScene(page, "Match");
  await expect.poll(async () => (await matchState(page))?.phase, { timeout: 10_000 }).toBe("play");
  const start = (await matchState(page))!;

  // El bot se mueve por su cuenta.
  await expect.poll(async () => Math.abs((await matchState(page))!.players[1].x - start.players[1].x), { timeout: 10_000 }).toBeGreaterThan(20);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowRight");
  await shot(page, "05-partido-ia");

  // Pausa y reanudar.
  await clickButton(page, "btn-pause");
  const paused = (await matchState(page))!.tick;
  await page.waitForTimeout(400);
  expect((await matchState(page))!.tick).toBe(paused);
  await clickButton(page, "btn-resume");

  // Forzar el final: el jugador va ganando y quedan 2 ticks.
  await page.evaluate(() => {
    window.__gol!.setScore(3, 1);
    window.__gol!.setTimeLeft(2);
  });
  await expect.poll(async () => (await matchState(page))?.phase, { timeout: 10_000 }).toBe("ended");
  expect((await matchState(page))!.winner).toBe(0);
  await expect.poll(() => texts(page)).toContain("YOU WIN!");
  await shot(page, "06-victoria");
  await clickButton(page, "btn-menu");
  await waitScene(page, "Menu");
  expect(errors).toEqual([]);
});
