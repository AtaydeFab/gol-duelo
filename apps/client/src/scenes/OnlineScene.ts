import Phaser from "phaser";
import type { Room } from "@colyseus/sdk";
import { FIELD_W } from "@gol/shared";
import { t } from "../i18n";
import { drawStadium } from "../game/MatchView";
import { button, textStyle } from "../game/ui";
import { readInput, textInput } from "../game/dom";
import { createFriendly, joinFriendly, quickMatch, waitForStart, type JoinedMatch, type JoinIdentity } from "../net/client";
import { prefs } from "../storage";
import { identity } from "../net/identity";

export type OnlineMode = "quick" | "friendly";

/** Búsqueda de partido en línea: clasificatorio (cola) o amistoso con código. */
export class OnlineScene extends Phaser.Scene {
  private mode: OnlineMode = "quick";
  private status!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private rooms: Room[] = [];
  private cleanup: (() => void)[] = [];
  private startedAt = 0;
  private searching = false;
  private ui: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super("Online");
  }

  init(data: { mode?: OnlineMode }): void {
    this.mode = data.mode ?? "quick";
    this.rooms = [];
    this.cleanup = [];
    this.ui = [];
    this.searching = false;
  }

  create(): void {
    drawStadium(this);
    this.add.rectangle(FIELD_W / 2, 360, FIELD_W, 720, 0x0b1d3a, 0.7);
    this.status = this.add.text(FIELD_W / 2, 200, "", textStyle(44)).setOrigin(0.5).setName("online-status");
    this.sub = this.add.text(FIELD_W / 2, 270, "", textStyle(26, "#a8dadc")).setOrigin(0.5).setName("online-sub");
    button(this, FIELD_W / 2, 620, t("menu.back"), () => this.leave(), { width: 260, color: 0x457b9d, testId: "btn-online-back" });
    this.events.once("shutdown", () => this.dispose(false));
    if (this.mode === "quick") void this.startQuick();
    else this.showFriendlyMenu();
  }

  private async me(): Promise<JoinIdentity> {
    return { ...(await identity()), character: prefs.character };
  }

  private fail(e: unknown): void {
    console.warn(e);
    this.searching = false;
    this.status.setText(t("online.error"));
    this.sub.setText(t("online.errorHint"));
  }

  private async startQuick(): Promise<void> {
    this.status.setText(t("online.searching"));
    this.startedAt = Date.now();
    this.searching = true;
    try {
      const { queue, match } = await quickMatch(await this.me());
      this.rooms.push(queue);
      this.go(await match);
    } catch (e) {
      if (this.scene.isActive()) this.fail(e);
    }
  }

  private clearUi(): void {
    for (const o of this.ui) o.destroy();
    this.ui = [];
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  private showFriendlyMenu(): void {
    this.clearUi();
    this.status.setText(t("online.friendly"));
    this.sub.setText(t("online.friendlyHint"));
    this.ui.push(
      button(this, FIELD_W / 2 - 220, 420, t("online.createRoom"), () => void this.createRoom(), { width: 380, testId: "btn-create-room", color: 0xe63946 }),
      button(this, FIELD_W / 2 + 220, 420, t("online.joinRoom"), () => this.askCode(), { width: 380, testId: "btn-join-room" }),
    );
  }

  private async createRoom(): Promise<void> {
    this.clearUi();
    this.status.setText(t("online.creating"));
    try {
      const { room, code } = await createFriendly(await this.me());
      this.rooms.push(room);
      const c = await code;
      this.status.setText(t("online.yourCode"));
      this.sub.setText(t("online.shareCode"));
      this.ui.push(this.add.text(FIELD_W / 2, 400, c, textStyle(96, "#ffd23f")).setOrigin(0.5).setName("room-code"));
      this.go(await waitForStart(room));
    } catch (e) {
      if (this.scene.isActive()) this.fail(e);
    }
  }

  private askCode(): void {
    this.clearUi();
    this.status.setText(t("online.enterCode"));
    this.sub.setText("");
    const submit = (value: string) => void this.joinRoom(value);
    this.cleanup.push(textInput({ placeholder: "ABCDE", maxLength: 5, testId: "code-input", onSubmit: submit, code: true }));
    this.ui.push(button(this, FIELD_W / 2, 470, t("online.join"), () => submit(readInput("code-input")), { width: 300, testId: "btn-join-code", color: 0xe63946 }));
  }

  private async joinRoom(code: string): Promise<void> {
    if (code.trim().length < 5) return;
    this.clearUi();
    this.status.setText(t("online.joining"));
    try {
      const room = await joinFriendly(code, await this.me());
      this.rooms.push(room);
      this.go(await waitForStart(room));
    } catch (e) {
      if (!this.scene.isActive()) return;
      if ((e as Error).message === "not_found") {
        this.status.setText(t("online.codeNotFound"));
        this.time.delayedCall(1500, () => this.askCode());
      } else this.fail(e);
    }
  }

  private go(joined: JoinedMatch): void {
    if (!this.scene.isActive()) {
      void joined.room.leave();
      return;
    }
    // La sala del duelo pasa a la escena del partido; no se cierra aquí.
    this.rooms = this.rooms.filter((r) => r !== joined.room);
    this.scene.start("Match", { mode: "online", characters: joined.start.characters, online: joined });
  }

  private leave(): void {
    this.scene.start("Menu");
  }

  private dispose(_all: boolean): void {
    this.clearUi();
    for (const r of this.rooms) void r.leave().catch(() => 0);
    this.rooms = [];
  }

  override update(): void {
    if (this.searching && this.mode === "quick") {
      const secs = Math.floor((Date.now() - this.startedAt) / 1000);
      this.sub.setText(t("online.waited", { s: secs }));
    }
  }
}
