/**
 * Genera el arte de la app (ícono, splash) y de la tienda (ícono 512, gráfico destacado)
 * dibujándolo con Canvas en Chromium. Uso: node scripts/gen-art.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const assets = resolve(here, "../assets");
const store = resolve(root, "store/graphics");
mkdirSync(assets, { recursive: true });
mkdirSync(store, { recursive: true });

const jobs = [
  ["icon", resolve(assets, "icon-only.png")],
  ["icon-fg", resolve(assets, "icon-foreground.png")],
  ["icon-bg", resolve(assets, "icon-background.png")],
  ["splash", resolve(assets, "splash.png")],
  ["splash", resolve(assets, "splash-dark.png")],
  ["store-icon", resolve(store, "icon-512.png")],
  ["feature", resolve(store, "feature-graphic-1024x500.png")],
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(resolve(here, "gen-art.html")).href);
for (const [kind, out] of jobs) {
  await page.evaluate((k) => window.draw(k), kind);
  const el = await page.$("canvas");
  await el.screenshot({ path: out, omitBackground: true });
  console.log("✓", out.replace(root + "/", ""));
}
await browser.close();
