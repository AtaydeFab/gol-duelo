import { expect, test } from "@playwright/test";
import { clickButton, collectErrors, texts, waitScene } from "./helpers";

test("borrar la cuenta desde el perfil", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitScene(page, "Menu");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("gol.devToken")), { timeout: 10_000 }).not.toBeNull();
  const oldToken = await page.evaluate(() => localStorage.getItem("gol.devToken"));
  await clickButton(page, "btn-profile");
  await waitScene(page, "Profile");
  await clickButton(page, "btn-delete-account");
  await page.getByTestId("delete-input").fill("BORRAR");
  await Promise.all([page.waitForEvent("load"), page.getByTestId("delete-input").press("Enter")]);
  await waitScene(page, "Menu");
  // Se creó una cuenta nueva y la anterior ya no existe.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("gol.devToken")), { timeout: 10_000 }).not.toBe(oldToken);
  const res = await page.request.get("http://localhost:2567/api/me", { headers: { authorization: `Bearer ${oldToken}` } });
  expect((await res.json()).error).toBe("not_found");
  expect(await texts(page)).toBeTruthy();
  expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
});
