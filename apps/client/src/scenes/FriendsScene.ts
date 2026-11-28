import Phaser from "phaser";
import { FIELD_W } from "@gol/shared";
import { t } from "../i18n";
import { api, ApiError, type FriendEntry } from "../net/api";
import { flag } from "../countries";
import { leagueBadge, screen } from "../game/screen";
import { textInput, readInput } from "../game/dom";
import { button, textStyle } from "../game/ui";

export class FriendsScene extends Phaser.Scene {
  private list!: Phaser.GameObjects.Container;
  private msg!: Phaser.GameObjects.Text;
  private cleanup: (() => void)[] = [];

  constructor() {
    super("Friends");
  }

  create(): void {
    this.cleanup = [];
    screen(this, "friends.title");
    this.list = this.add.container(0, 0);
    this.msg = this.add.text(FIELD_W / 2, 650, "", textStyle(24, "#ffd23f")).setOrigin(0.5).setName("friends-msg");
    button(this, FIELD_W / 2 - 200, 130, t("friends.add"), () => this.askCode(), { width: 340, height: 56, fontSize: 22, testId: "btn-add-friend" });
    button(this, FIELD_W / 2 + 200, 130, t("friends.invite"), () => this.scene.start("Online", { mode: "friendly" }), {
      width: 340,
      height: 56,
      fontSize: 22,
      color: 0x9d4edd,
      testId: "btn-invite-friend",
    });
    this.events.once("shutdown", () => this.closeInputs());
    this.refresh();
  }

  private closeInputs(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  private refresh(): void {
    api
      .friends()
      .then((r) => this.scene.isActive() && this.render(r.friends))
      .catch(() => this.scene.isActive() && this.msg.setText(t("online.error")));
  }

  private askCode(): void {
    this.closeInputs();
    const shade = this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x000000, 0.7).setInteractive().setDepth(90);
    const title = this.add.text(FIELD_W / 2, 220, t("friends.enterCode"), textStyle(36)).setOrigin(0.5).setDepth(91);
    const close = () => {
      this.closeInputs();
      shade.destroy();
      title.destroy();
      ok.destroy();
      cancel.destroy();
    };
    const submit = (code: string) => {
      close();
      api
        .addFriend(code.trim())
        .then((r) => {
          this.msg.setText(t("friends.sent"));
          this.render(r.friends);
        })
        .catch((e: unknown) => this.msg.setText(e instanceof ApiError && e.status === 404 ? t("friends.notFound") : t("friends.error")));
    };
    this.cleanup.push(textInput({ placeholder: "A1B2C3D4", maxLength: 8, testId: "friend-code-input", onSubmit: submit, code: true, top: "42%" }));
    const ok = button(this, FIELD_W / 2 - 140, 470, t("online.join"), () => submit(readInput("friend-code-input")), { width: 240, height: 60, testId: "btn-friend-submit" }).setDepth(91);
    const cancel = button(this, FIELD_W / 2 + 140, 470, t("common.cancel"), close, { width: 240, height: 60, color: 0x457b9d }).setDepth(91);
  }

  private render(friends: FriendEntry[]): void {
    this.list.removeAll(true);
    if (!friends.length) {
      this.list.add(this.add.text(FIELD_W / 2, 360, t("friends.empty"), textStyle(26)).setOrigin(0.5).setName("friends-empty"));
      return;
    }
    friends.slice(0, 7).forEach((f, i) => {
      const y = 210 + i * 62;
      this.list.add(this.add.rectangle(FIELD_W / 2, y, 1000, 56, 0x1d3557, 0.8));
      this.list.add(leagueBadge(this, FIELD_W / 2 - 460, y, f.trophies, 20));
      this.list.add(this.add.text(FIELD_W / 2 - 425, y, `${flag(f.country)}  ${f.displayName}`, textStyle(24)).setOrigin(0, 0.5).setName(`friend-row-${i}`));
      this.list.add(this.add.text(FIELD_W / 2 + 60, y, `🏆 ${f.trophies}`, textStyle(22)).setOrigin(0, 0.5));
      if (f.status === "pending" && f.incoming) {
        this.list.add(
          button(this, FIELD_W / 2 + 300, y, t("friends.accept"), () => void api.acceptFriend(f.userId).then((r) => this.render(r.friends)), {
            width: 150,
            height: 44,
            fontSize: 18,
            testId: `btn-accept-${i}`,
          }),
        );
      } else if (f.status === "pending") {
        this.list.add(this.add.text(FIELD_W / 2 + 300, y, t("friends.pending"), textStyle(18, "#a8dadc")).setOrigin(0.5));
      }
      this.list.add(
        button(this, FIELD_W / 2 + 445, y, "✕", () => void api.removeFriend(f.userId).then((r) => this.render(r.friends)), {
          width: 56,
          height: 44,
          fontSize: 18,
          color: 0xe63946,
          testId: `btn-remove-${i}`,
        }),
      );
    });
  }
}
