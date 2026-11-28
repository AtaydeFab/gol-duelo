import { prefs } from "../storage";
import { getToken } from "./auth";

/** Identidad para el servidor de juego: token de sesión (el servidor lee nombre y trofeos de la base de datos). */
export async function identity(): Promise<{ name: string; token?: string }> {
  const token = await getToken();
  return token ? { name: prefs.name, token } : { name: prefs.name };
}
