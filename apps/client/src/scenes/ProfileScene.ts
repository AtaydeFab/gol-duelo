import Phaser from "phaser";
import { FIELD_W, leagueFor, nextLeague } from "@gol/shared";
import { t } from "../i18n";
import { api, type PlayerView } from "../net/api";
import { isAnonymous, linkGoogle, signOut, supabaseEnabled } from "../net/auth";
import { charTextureKey } from "../game/art";
import { copyText, selectInput, textInput } from "../game/dom";
import { hex, leagueBadge, leagueName, screen } from "../game/screen";
import { button, textStyle } from "../game/ui";
import { countryName, countryOptions, flag, guessCountry } from "../countries";
import { prefs } from "../storage";

export class ProfileScene extends Phaser.Scene {
  private body!: Phaser.GameObjects.Container;
  private cleanup: (() => void)[] = [];

  constructor() {
    super("Profile");
  }

  create(): void {
    this.cleanup = [];
    screen(this, "profile.title");
    this.body = this.add.container(0, 0);
    this.events.once("shutdown", () => this.closeInputs());
    const cached = api.cached();
    if (cached) this.render(cached);
    else this.add.text(FIELD_W / 2, 360, t("common.loading"), textStyle(32)).setOrigin(0.5).setName("loading");
    api
      .me()
      .then((p) => this.scene.isActive() && this.render(p))
      .catch(() => this.scene.isActive() && this.body.add(this.add.text(FIELD_W / 2, 360, t("online.error"), textStyle(32)).setOrigin(0.5)));
  }

  private closeInputs(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  private render(p: PlayerView): void {
    this.children.getByName("loading")?.destroy();
    this.body.removeAll(true);
    prefs.name = p.displayName;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.body.add(o);
      return o;
    };
    add(this.add.image(230, 260, charTextureKey(p.selectedCharacter)).setScale(2));
    add(this.add.text(230, 400, `${flag(p.country)}  ${p.displayName}`, textStyle(36)).setOrigin(0.5).setName("profile-name"));
    add(this.add.text(230, 445, p.country ? countryName(p.country) : t("profile.noCountry"), textStyle(22, "#a8dadc")).setOrigin(0.5));

    // Liga y trofeos
    add(leagueBadge(this, 560, 200, p.trophies, 56));
    const league = leagueFor(p.trophies);
    add(this.add.text(640, 160, leagueName(p.trophies), textStyle(40, hex(league.color))).setOrigin(0, 0.5).setName("profile-league"));
    add(this.add.text(640, 210, `🏆 ${p.trophies}   (${t("profile.best")}: ${p.bestTrophies})`, textStyle(28)).setOrigin(0, 0.5).setName("profile-trophies"));
    const next = nextLeague(p.trophies);
    const bar = add(this.add.graphics());
    const from = league.minTrophies;
    const frac = next ? (p.trophies - from) / (next.minTrophies - from) : 1;
    bar.fillStyle(0x000000, 0.5);
    bar.fillRoundedRect(640, 245, 420, 22, 11);
    bar.fillStyle(league.color, 1);
    bar.fillRoundedRect(640, 245, Math.max(22, 420 * frac), 22, 11);
    if (next) add(this.add.text(1070, 256, `${next.minTrophies}`, textStyle(20)).setOrigin(0, 0.5));

    const rank = p.rank;
    const lines = [
      `${t("profile.globalRank")}: #${rank?.global ?? "-"}`,
      `${t("profile.countryRank")}: ${rank?.country ? "#" + rank.country : "-"}`,
      `${t("profile.record")}: ${p.wins} ${t("profile.w")} · ${p.losses} ${t("profile.l")} · ${p.draws} ${t("profile.d")}`,
      `${t("profile.friendCode")}: ${p.friendCode}`,
    ];
    lines.forEach((l, i) => add(this.add.text(560, 310 + i * 44, l, textStyle(26)).setOrigin(0, 0.5)));

    add(button(this, 230, 520, t("profile.editName"), () => this.editName(p), { width: 300, height: 60, fontSize: 22, testId: "btn-edit-name" }));
    add(button(this, 230, 595, t("profile.editCountry"), () => this.editCountry(p), { width: 300, height: 60, fontSize: 22, color: 0x9d4edd, testId: "btn-edit-country" }));
    add(
      button(this, 760, 520, t("profile.copyCode"), () => void copyText(p.friendCode), { width: 300, height: 60, fontSize: 22, color: 0x457b9d, testId: "btn-copy-code" }),
    );
    add(
      button(this, 1080, 660, t("profile.deleteAccount"), () => this.confirmDelete(), { width: 260, height: 50, fontSize: 18, color: 0x6c757d, testId: "btn-delete-account" }),
    );
    if (supabaseEnabled()) {
      void isAnonymous().then((anon) => {
        if (anon && this.scene.isActive())
          add(
            button(this, 760, 595, t("profile.linkGoogle"), () => void linkGoogle().catch((e) => console.warn(e)), {
              width: 300,
              height: 60,
              fontSize: 22,
              color: 0xe63946,
              testId: "btn-google",
            }),
          );
      });
    }
  }

  private modal(build: (close: () => void) => void): void {
    this.closeInputs();
    const shade = this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x000000, 0.7).setInteractive().setDepth(90);
    const close = () => {
      this.closeInputs();
      shade.destroy();
      ok.destroy();
    };
    const ok = button(this, FIELD_W / 2, 470, t("common.cancel"), close, { width: 240, height: 60, color: 0x457b9d, testId: "btn-modal-cancel" }).setDepth(91);
    build(close);
  }

  private confirmDelete(): void {
    this.modal((close) => {
      const title = this.add.text(FIELD_W / 2, 200, t("profile.deleteConfirm"), textStyle(26, "#ffffff", { align: "center", wordWrap: { width: 900 } })).setOrigin(0.5).setDepth(91);
      this.cleanup.push(() => title.destroy());
      const submit = async (v: string) => {
        if (v.trim().toUpperCase() !== t("profile.deleteWord")) return;
        close();
        await api.deleteAccount();
        await signOut();
        for (const k of Object.keys(localStorage)) if (k.startsWith("gol.")) localStorage.removeItem(k);
        location.reload();
      };
      this.cleanup.push(textInput({ placeholder: t("profile.deleteWord"), maxLength: 10, testId: "delete-input", onSubmit: (v) => void submit(v), top: "42%" }));
    });
  }

  private editName(p: PlayerView): void {
    this.modal((close) => {
      const save = (v: string) => {
        close();
        if (v.trim()) void api.updateMe({ displayName: v }).then((np) => this.scene.isActive() && this.render(np));
      };
      this.cleanup.push(textInput({ placeholder: t("profile.namePlaceholder"), maxLength: 16, testId: "name-input", value: p.displayName, onSubmit: save, top: "38%" }));
    });
  }

  private editCountry(p: PlayerView): void {
    this.modal((close) => {
      this.cleanup.push(
        selectInput({
          options: [{ value: "", label: t("profile.noCountry") }, ...countryOptions()],
          value: p.country ?? guessCountry() ?? "",
          testId: "country-select",
          top: "38%",
          onChange: (v) => {
            close();
            void api.updateMe({ country: v || null }).then((np) => this.scene.isActive() && this.render(np));
          },
        }),
      );
    });
  }
}
