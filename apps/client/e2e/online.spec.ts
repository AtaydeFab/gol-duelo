import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, matchState, shot, texts, waitScene } from "./helpers";

test("partido en línea: sin rival en el plazo juega contra un bot", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-online");
  await waitScene(page, "Online");
  await waitScene(page, "Match");
  await expect.poll(async () => (await matchState(page))?.phase, { timeout: 15_000 }).toBe("play");
  const before = (await matchState(page))!;
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(700);
  await page.keyboard.up("ArrowRight");
  const after = (await matchState(page))!;
  expect(after.players[0].x).toBeGreaterThan(before.players[0].x + 60);
  await shot(page, "07-en-linea-bot");
  await clickButton(page, "btn-pause");
  await clickButton(page, "btn-quit");
  await waitScene(page, "Menu");
  expect(errors).toEqual([]);
});

test("amistoso con código entre dos jugadores", async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await a.goto("/");
  await b.goto("/");
  await waitScene(a, "Menu");
  await waitScene(b, "Menu");

  await clickButton(a, "btn-friendly");
  await clickButton(a, "btn-create-room");
  await expect.poll(async () => (await texts(a)).find((s) => /^[A-Z2-9]{5}$/.test(s)) ?? "", { timeout: 10_000 }).not.toBe("");
  const code = (await texts(a)).find((s) => /^[A-Z2-9]{5}$/.test(s))!;
  await shot(a, "08-codigo-sala");

  await clickButton(b, "btn-friendly");
  await clickButton(b, "btn-join-room");
  await b.getByTestId("code-input").fill(code.toLowerCase());
  await clickButton(b, "btn-join-code");

  await waitScene(a, "Match");
  await waitScene(b, "Match");
  await expect.poll(async () => (await matchState(a))?.phase, { timeout: 15_000 }).toBe("play");
  // B controla el jugador de la derecha: con ← se mueve a la izquierda.
  const before = (await matchState(a))!;
  await b.keyboard.down("ArrowLeft");
  await b.waitForTimeout(800);
  await b.keyboard.up("ArrowLeft");
  await expect.poll(async () => (await matchState(a))!.players[1].x, { timeout: 5000 }).toBeLessThan(before.players[1].x - 60);
  await shot(b, "09-amistoso");

  // A abandona: B gana.
  await clickButton(a, "btn-pause");
  await clickButton(a, "btn-quit");
  await expect.poll(async () => (await matchState(b))?.phase, { timeout: 10_000 }).toBe("ended");
  expect((await matchState(b))!.winner).toBe(1);
  await expect.poll(() => texts(b)).toContain("YOU WIN!");
  await ctxA.close();
  await ctxB.close();
});
