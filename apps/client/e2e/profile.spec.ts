import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, shot, texts, waitScene } from "./helpers";

test("perfil: cambiar nombre y país, y verse en el ranking", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await expect.poll(async () => (await texts(page)).some((s) => s.startsWith("🏆")), { timeout: 10_000 }).toBe(true);
  await clickButton(page, "btn-profile");
  await waitScene(page, "Profile");
  await expect.poll(async () => (await texts(page)).some((s) => /Jugador\d+/.test(s)), { timeout: 10_000 }).toBe(true);

  await clickButton(page, "btn-edit-name");
  const name = `Prueba${Date.now() % 10000}`;
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("name-input").press("Enter");
  await expect.poll(async () => (await texts(page)).some((s) => s.includes(name)), { timeout: 10_000 }).toBe(true);

  await clickButton(page, "btn-edit-country");
  await page.getByTestId("country-select").selectOption("MX");
  await expect.poll(async () => (await texts(page)).some((s) => s.includes("Mexico") || s.includes("México")), { timeout: 10_000 }).toBe(true);
  await shot(page, "10-perfil");

  await clickButton(page, "btn-back");
  await clickButton(page, "btn-ranking");
  await waitScene(page, "Ranking");
  await expect.poll(async () => (await texts(page)).some((s) => s.includes(name)), { timeout: 10_000 }).toBe(true);
  await clickButton(page, "btn-rank-country");
  await expect.poll(async () => (await texts(page)).some((s) => s.includes(name)), { timeout: 10_000 }).toBe(true);
  await shot(page, "11-ranking");
  await clickButton(page, "btn-back");
  await clickButton(page, "btn-friends");
  await waitScene(page, "Friends");
  await expect.poll(async () => (await texts(page)).length, { timeout: 10_000 }).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test("cambiar idioma", async ({ page }) => {
  await page.goto("/");
  await waitScene(page, "Menu");
  const before = await texts(page);
  const isEn = before.includes("Play online");
  await clickButton(page, "btn-lang");
  await expect.poll(() => texts(page)).toContain(isEn ? "Jugar en línea" : "Play online");
  await shot(page, isEn ? "12-menu-es" : "12-menu-en");
  await clickButton(page, "btn-lang");
  await expect.poll(() => texts(page)).toContain(isEn ? "Play online" : "Jugar en línea");
  expect(await page.evaluate(() => localStorage.getItem("gol.lang"))).toBe(isEn ? "en" : "es");
});
