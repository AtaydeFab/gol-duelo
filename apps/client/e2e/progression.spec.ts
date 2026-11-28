import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, grant, shot, texts, waitScene } from "./helpers";

test("abrir cofre con gemas y ver las probabilidades", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await grant(page, { gems: 200, chest_add: { type: "gold", slot: 0 } });
  // Recargar para que el menú lea el perfil nuevo.
  await page.reload();
  await waitScene(page, "Menu");
  await expect.poll(async () => page.evaluate(() => window.__gol!.buttonPos("chest-slot-0")), { timeout: 10_000 }).not.toBeNull();
  await shot(page, "13-menu-cofres");
  await clickButton(page, "chest-slot-0");
  await waitScene(page, "Chest");
  await clickButton(page, "btn-odds");
  await expect.poll(() => texts(page)).toContainEqual(expect.stringMatching(/Probabilidades|Drop rates/));
  await expect.poll(async () => (await texts(page)).some((s) => /\d+(\.\d+)?%/.test(s))).toBe(true);
  await shot(page, "14-probabilidades");
  await clickButton(page, "btn-odds-close");
  await clickButton(page, "btn-chest-open-now");
  await expect.poll(async () => (await texts(page)).some((s) => s.startsWith("🪙 +")), { timeout: 10_000 }).toBe(true);
  await shot(page, "15-cofre-abierto");
  await clickButton(page, "btn-chest-continue");
  await waitScene(page, "Menu");
  await expect.poll(async () => (await texts(page)).find((s) => s.startsWith("💎 ")), { timeout: 10_000 }).not.toBe("💎 200");
  expect(errors).toEqual([]);
});

test("mejorar un personaje con monedas y cartas", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await grant(page, { coins: 100, characters: [{ id: "rayo", cards: 10 }, { id: "brasa", cards: 1 }] });
  await page.reload();
  await waitScene(page, "Menu");
  await clickButton(page, "btn-characters");
  await waitScene(page, "Characters");
  await clickButton(page, "char-rayo");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/10\/5/));
  await clickButton(page, "btn-upgrade");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/5\/10/));
  await expect.poll(() => texts(page)).toContain("🪙 80");
  await clickButton(page, "char-brasa");
  await clickButton(page, "btn-select-char");
  await expect.poll(() => texts(page), { timeout: 10_000 }).toContainEqual(expect.stringMatching(/Elegido|Selected/));
  await shot(page, "16-personajes");
  expect(errors).toEqual([]);
});
