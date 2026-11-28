import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, shot, texts, waitScene } from "./helpers";

test("ajustes: sonido, vibración e idioma", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await clickButton(page, "btn-settings");
  await waitScene(page, "Settings");
  await clickButton(page, "btn-lang-es");
  await expect.poll(() => texts(page)).toContain("Ajustes");
  await clickButton(page, "btn-sound");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("gol.sound"))).toBe("0");
  await clickButton(page, "btn-vibration");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("gol.vibration"))).toBe("0");
  await clickButton(page, "btn-sound");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("gol.sound"))).toBe("1");
  await shot(page, "20-ajustes");
  await clickButton(page, "btn-lang-en");
  await expect.poll(() => texts(page)).toContain("Settings");
  await clickButton(page, "btn-back");
  await waitScene(page, "Menu");
  await expect.poll(() => texts(page)).toContain("Play online");
  expect(errors).toEqual([]);
});
