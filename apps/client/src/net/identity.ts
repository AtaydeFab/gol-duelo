import { prefs } from "../storage";

/** Identidad para el servidor. Sin cuenta (F6), se juega como invitado con un nombre local. */
export async function identity(): Promise<{ name: string; token?: string }> {
  return { name: prefs.name };
}
