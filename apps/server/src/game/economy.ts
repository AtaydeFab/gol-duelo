import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateEconomy, type EconomyConfig } from "@gol/shared";

// Funciona desde el código fuente (src/game) y desde el paquete compilado (dist).
const here = dirname(fileURLToPath(import.meta.url));
const DEFAULT_PATH = [resolve(here, "../../config/economy.json"), resolve(here, "../config/economy.json")].find((p) => existsSync(p)) ?? resolve(here, "../config/economy.json");

let current: EconomyConfig | null = null;

/** Carga y valida la economía desde disco (ECONOMY_CONFIG o config/economy.json). */
export function loadEconomy(path = process.env.ECONOMY_CONFIG || DEFAULT_PATH): EconomyConfig {
  const cfg = JSON.parse(readFileSync(path, "utf8")) as EconomyConfig;
  const errors = validateEconomy(cfg);
  if (errors.length) throw new Error(`Economía inválida (${path}): ${errors.join("; ")}`);
  current = cfg;
  return cfg;
}

export function economy(): EconomyConfig {
  return current ?? loadEconomy();
}

export function setEconomy(cfg: EconomyConfig): void {
  const errors = validateEconomy(cfg);
  if (errors.length) throw new Error(errors.join("; "));
  current = cfg;
}

/** Recarga la economía al recibir SIGHUP (ajustes sin reiniciar ni publicar versión). */
export function watchEconomyReload(): void {
  process.on("SIGHUP", () => {
    try {
      loadEconomy();
      console.log("Economía recargada");
    } catch (e) {
      console.error("No se recargó la economía:", e);
    }
  });
}
