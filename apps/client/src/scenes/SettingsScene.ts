import Phaser from "phaser";
import { FIELD_W, VERSION } from "@gol/shared";
import { getLang, setLang, t } from "../i18n";
import { screen } from "../game/screen";
import { button, textStyle } from "../game/ui";
import { play } from "../game/audio";
import { vibrate } from "../game/feedback";
import { prefs } from "../storage";
import { privacyOptionsRequired, showPrivacyOptions } from "../monetization/ads";

export const PRIVACY_URL = (import.meta.env.VITE_PRIVACY_URL as string | undefined) ?? "https://ataydefab.github.io/gol-duelo/privacidad.html";

export class SettingsScene extends Phaser.Scene {
  constructor() {
    super("Settings");
  }

  create(): void {
    screen(this, "settings.title");
    const toggle = (y: number, key: string, get: () => boolean, set: (v: boolean) => void, testId: string, onOn?: () => void) => {
      this.add.text(FIELD_W / 2 - 300, y, t(key), textStyle(30)).setOrigin(0, 0.5);
      const b = button(this, FIELD_W / 2 + 220, y, get() ? t("settings.on") : t("settings.off"), () => {
        set(!get());
        this.scene.restart();
        if (get()) onOn?.();
      }, { width: 200, height: 60, color: get() ? 0x2a9d8f : 0x6c757d, testId });
      return b;
    };
    toggle(200, "settings.sound", () => prefs.sound, (v) => (prefs.sound = v), "btn-sound", () => play("pickup"));
    toggle(290, "settings.vibration", () => prefs.vibration, (v) => (prefs.vibration = v), "btn-vibration", () => vibrate(60));
    this.add.text(FIELD_W / 2 - 300, 380, t("settings.language"), textStyle(30)).setOrigin(0, 0.5);
    for (const [i, lang] of (["es", "en"] as const).entries()) {
      button(this, FIELD_W / 2 + 120 + i * 200, 380, lang === "es" ? "Español" : "English", () => {
        setLang(lang);
        this.scene.restart();
      }, { width: 180, height: 60, fontSize: 22, color: getLang() === lang ? 0x2a9d8f : 0x457b9d, testId: `btn-lang-${lang}` });
    }
    if (privacyOptionsRequired())
      button(this, FIELD_W / 2 + 330, 480, t("settings.adPrivacy"), () => void showPrivacyOptions(), { width: 220, height: 60, fontSize: 18, color: 0x264653, testId: "btn-ad-privacy" });
    button(this, FIELD_W / 2 - (privacyOptionsRequired() ? 120 : 0), 480, t("settings.privacy"), () => window.open(PRIVACY_URL, "_blank"), { width: 420, height: 60, fontSize: 22, color: 0x264653, testId: "btn-privacy" });
    this.add
      .text(FIELD_W / 2, 600, t("settings.credits", { v: VERSION }), textStyle(18, "#a8dadc", { align: "center", wordWrap: { width: 1000 } }))
      .setOrigin(0.5);
  }
}
