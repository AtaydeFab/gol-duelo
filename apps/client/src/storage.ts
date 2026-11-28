/** Preferencias locales del jugador (no contienen nada de valor: eso vive en el servidor). */
const PREFIX = "gol.";

function get(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function set(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    /* ignorar */
  }
}

export const prefs = {
  get name(): string {
    let n = get("name");
    if (!n) {
      n = `Jugador${Math.floor(100 + Math.random() * 900)}`;
      set("name", n);
    }
    return n;
  },
  set name(v: string) {
    set("name", v.slice(0, 16));
  },
  get character(): string {
    return get("character") ?? "rayo";
  },
  set character(id: string) {
    set("character", id);
  },
  get tutorialDone(): boolean {
    return get("tutorialDone") === "1";
  },
  set tutorialDone(v: boolean) {
    set("tutorialDone", v ? "1" : "0");
  },
  get difficulty(): 1 | 2 | 3 {
    const d = Number(get("difficulty"));
    return d === 1 || d === 2 || d === 3 ? d : 2;
  },
  set difficulty(d: 1 | 2 | 3) {
    set("difficulty", String(d));
  },
  get sound(): boolean {
    return get("sound") !== "0";
  },
  set sound(v: boolean) {
    set("sound", v ? "1" : "0");
  },
  get vibration(): boolean {
    return get("vibration") !== "0";
  },
  set vibration(v: boolean) {
    set("vibration", v ? "1" : "0");
  },
};
