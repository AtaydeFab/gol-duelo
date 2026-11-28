import { expect, type Page } from "@playwright/test";
import type { MatchState } from "@gol/shared";

export async function waitScene(page: Page, key: string) {
  await expect.poll(() => page.evaluate(() => window.__gol?.activeScenes() ?? []), { timeout: 15_000 }).toContain(key);
}

/** Hace clic con el ratón real en el botón con ese nombre. */
export async function clickButton(page: Page, name: string) {
  await expect.poll(() => page.evaluate((n) => window.__gol?.buttonPos(n) ?? null, name), { timeout: 15_000 }).not.toBeNull();
  const pos = await page.evaluate((n) => window.__gol!.buttonPos(n)!, name);
  await page.mouse.click(pos.x, pos.y);
}

export async function matchState(page: Page): Promise<MatchState | null> {
  return page.evaluate(() => window.__gol?.match() ?? null);
}

export async function texts(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__gol?.texts() ?? []);
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

export async function shot(page: Page, name: string) {
  await page.screenshot({ path: `screenshots/${name}.png` });
}
