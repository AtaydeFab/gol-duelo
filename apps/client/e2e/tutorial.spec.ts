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
  await expect.poll(() => step(page), { timeout: 20_000 }).toBe("jump");
  await page.keyboard.up("d");

  // 2. Saltar.
  await hold(page, "w", 200);
  await expect.poll(() => step(page)).toBe("kick");

  // 3 y 4. Avanzar con `d` presionada y patear seguido: al alcanzar la pelota,
  // alguna patada conecta sin importar lo lentos que vayan los cuadros (CI).
  // Si la pelota queda detrás, saltarla hacia la izquierda. Todo se decide por
  // el estado del partido, no por tiempos fijos.
  const pos = async () => {
    const m = (await matchState(page))!;
    return { gap: m.ball.x - m.players[0].x, ground: m.players[0].onGround };
  };
  const waitGround = () => expect.poll(async () => (await pos()).ground, { timeout: 15_000 }).toBe(true);
  const deadline = Date.now() + 75_000;
  let current = await step(page);
  let right = false;
  while (current !== "power" && Date.now() < deadline) {
    const { gap } = await pos();
    if (gap > 20) {
      if (!right) await page.keyboard.down("d");
      right = true;
      await page.keyboard.press("s");
      await page.waitForTimeout(100);
    } else {
      // Pelota detrás: caminar hacia ella y saltarla. Si no se logra, el bucle
      // vuelve a evaluar (si queda pegada a la pared, se mete en la portería
      // izquierda y el tutorial la devuelve delante del jugador).
      if (right) await page.keyboard.up("d");
      right = false;
      await waitGround();
      await page.keyboard.down("a");
      await expect.poll(async () => (await pos()).gap, { timeout: 15_000 }).toBeGreaterThan(-170);
      await page.keyboard.press("w");
      await page.waitForTimeout(100);
      await waitGround();
      await expect
        .poll(async () => (await pos()).gap, { timeout: 2_000 })
        .toBeGreaterThan(90)
        .catch(() => undefined);
      await page.keyboard.up("a");
    }
    current = await step(page);
  }
  if (right) await page.keyboard.up("d");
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
