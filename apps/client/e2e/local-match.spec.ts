import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, matchState, shot, waitScene } from "./helpers";

test("partido local de 2 jugadores en el mismo navegador", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await shot(page, "01-menu");
  await clickButton(page, "btn-local2p");
  await waitScene(page, "Match");

  // Esperar al saque inicial.
  await expect.poll(async () => (await matchState(page))?.phase, { timeout: 10_000 }).toBe("play");
  const before = (await matchState(page))!;

  // Jugador 1 (WASD) a la derecha, jugador 2 (flechas) a la izquierda.
  await page.keyboard.down("d");
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(600);
  await page.keyboard.up("d");
  await page.keyboard.up("ArrowLeft");
  const after = (await matchState(page))!;
  expect(after.players[0].x).toBeGreaterThan(before.players[0].x + 50);
  expect(after.players[1].x).toBeLessThan(before.players[1].x - 50);

  // Salto del jugador 1.
  await page.keyboard.down("w");
  await page.waitForTimeout(150);
  await page.keyboard.up("w");
  const jumping = (await matchState(page))!;
  expect(jumping.players[0].onGround).toBe(false);
  expect(jumping.timeLeft).toBeLessThan(before.timeLeft);
  await shot(page, "02-partido-local");
  expect(errors).toEqual([]);
});
