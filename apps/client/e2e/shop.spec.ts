import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, grant, shot, texts, waitScene } from "./helpers";

test("comprar con moneda del juego y equipar", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await grant(page, { coins: 400 });
  await page.reload();
  await waitScene(page, "Menu");
  await clickButton(page, "btn-shop");
  await waitScene(page, "Shop");
  await clickButton(page, "btn-tab-ball");
  await clickButton(page, "shop-ball_beach");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContain("🪙 150");
  await shot(page, "17-tienda");
  await clickButton(page, "shop-ball_beach");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/Equipado|Equipped/));
  // Sin dinero suficiente no se compra.
  await clickButton(page, "shop-ball_neon");
  await expect.poll(() => texts(page), { timeout: 5000 }).toContainEqual(expect.stringMatching(/suficientes|Not enough/));
  expect(errors).toEqual([]);
});

test("misiones y pase de temporada", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-pass");
  await waitScene(page, "Pass");
  await expect.poll(async () => (await texts(page)).filter((s) => /Diaria|Daily|Semanal|Weekly/.test(s)).length, { timeout: 10_000 }).toBe(6);
  await shot(page, "18-misiones");
  await clickButton(page, "btn-tab-pass");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/^(Nivel|Tier) 0/));
  await shot(page, "19-pase");
  expect(errors).toEqual([]);
});

test("en la web las compras con dinero real no están disponibles", async ({ page }) => {
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-shop");
  await waitScene(page, "Shop");
  await clickButton(page, "btn-tab-gems");
  await expect.poll(() => texts(page)).toContainEqual(expect.stringMatching(/app de Android|Android app/));
  expect(await page.evaluate(() => window.__gol!.buttonPos("product-gems_100"))).toBeNull();
});
