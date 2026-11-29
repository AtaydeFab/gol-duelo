import Phaser from "phaser";
import {
  BALL_R,
  defaultMatchConfig,
  FIELD_W,
  getCharacter,
  GROUND_Y,
  PLAYER_R,
  POWERUPS_CONFIG,
  statsFor,
  type MatchEvent,
} from "@gol/shared";
import { t } from "../i18n";
import { CombinedSource, isTouchDevice, KeyboardSource, SOLO_KEYS, TouchSource, type InputSource } from "../game/controls";
import { IdleSource } from "../game/BotSource";
import { LocalDriver } from "../game/LocalDriver";
import { MatchView } from "../game/MatchView";
import { vibrate } from "../game/feedback";
import { button, textStyle } from "../game/ui";
import { prefs } from "../storage";

type Step = "move" | "jump" | "kick" | "goal" | "power" | "done";
const STEPS: Step[] = ["move", "jump", "kick", "goal", "power", "done"];

export class TutorialScene extends Phaser.Scene {
  private driver!: LocalDriver;
  private view!: MatchView;
  private step: Step = "move";
  private prompt!: Phaser.GameObjects.Text;
  private marker!: Phaser.GameObjects.Graphics;
  private character = "rayo";

  constructor() {
    super("Tutorial");
  }

  init(data: { character?: string }): void {
    this.character = data.character ?? prefs.character;
    this.step = "move";
  }

  create(): void {
    const ids: [string, string] = [this.character, this.character === "muralla" ? "rayo" : "muralla"];
    const cfg = {
      ...defaultMatchConfig(
        [
          { stats: statsFor(ids[0]), ability: getCharacter(ids[0]).ability },
          { stats: statsFor(ids[1]), ability: getCharacter(ids[1]).ability },
        ],
        7,
      ),
      durationTicks: 30 * 60 * 30,
      powerupsEnabled: true,
    };
    const p1: InputSource[] = [new KeyboardSource(this, SOLO_KEYS)];
    if (isTouchDevice()) p1.push(new TouchSource(this, { onVibrate: () => vibrate(15) }));
    this.view = new MatchView(this, ids);
    this.driver = new LocalDriver(cfg, [new CombinedSource(p1), new IdleSource()]);
    const s = this.driver.cur;
    s.phase = "play";
    s.pickupTimer = Number.MAX_SAFE_INTEGER;

    this.marker = this.add.graphics().setDepth(8);
    const panel = this.add.graphics().setDepth(50);
    panel.fillStyle(0x0b1d3a, 0.85);
    panel.fillRoundedRect(FIELD_W / 2 - 480, 20, 960, 90, 22);
    this.prompt = this.add.text(FIELD_W / 2, 65, "", textStyle(30)).setOrigin(0.5).setDepth(51).setName("tutorial-prompt");
    button(this, FIELD_W - 130, 160, t("tut.skip"), () => this.finish(), { width: 220, height: 52, fontSize: 20, color: 0x457b9d, testId: "btn-tut-skip" }).setDepth(52);
    this.registry.set("match", () => this.driver.cur);
    this.registry.set("tutorialStep", () => this.step);
    this.events.once("shutdown", () => {
      this.driver.destroy();
      this.registry.remove("match");
      this.registry.remove("tutorialStep");
    });
    this.enter("move");
  }

  private enter(step: Step): void {
    this.step = step;
    const s = this.driver.cur;
    const me = s.players[0];
    this.marker.clear();
    switch (step) {
      case "move":
        this.prompt.setText(t("tut.move"));
        this.marker.fillStyle(0xffd23f, 0.8);
        this.marker.fillTriangle(700, GROUND_Y - 120, 680, GROUND_Y - 150, 720, GROUND_Y - 150);
        this.marker.fillRect(696, GROUND_Y - 120, 8, 120);
        s.ball.x = 200;
        s.ball.y = GROUND_Y - BALL_R;
        break;
      case "jump":
        this.prompt.setText(t("tut.jump"));
        break;
      case "kick":
        this.prompt.setText(t("tut.kick"));
        s.ball.x = me.x + 160;
        s.ball.y = GROUND_Y - BALL_R;
        s.ball.vx = 0;
        s.ball.vy = 0;
        break;
      case "goal":
        this.prompt.setText(t("tut.goal"));
        me.x = 820;
        me.vx = 0;
        s.ball.x = 900;
        s.ball.y = GROUND_Y - BALL_R;
        s.ball.vx = 0;
        s.ball.vy = 0;
        break;
      case "power":
        this.prompt.setText(t("tut.power"));
        me.charge = POWERUPS_CONFIG.charge.max;
        break;
      case "done":
        this.finish();
        break;
    }
  }

  private next(): void {
    vibrate(30);
    const i = STEPS.indexOf(this.step);
    this.enter(STEPS[i + 1] ?? "done");
  }

  private finish(): void {
    if (this.step === "done" && this.prompt.text === t("tut.done")) return;
    this.step = "done";
    prefs.tutorialDone = true;
    this.prompt.setText(t("tut.done"));
    button(this, FIELD_W / 2, 360, t("match.menu"), () => this.scene.start("Menu"), { testId: "btn-tut-menu" }).setDepth(70);
  }

  private onEvent(e: MatchEvent): void {
    if (e.type === "goal" && this.step !== "goal") {
      // Gol fuera de su paso: devolver la pelota delante del jugador. Si el
      // jugador está pegado a la portería, retrocederlo para que quepa delante.
      const s = this.driver.cur;
      const me = s.players[0];
      s.phase = "play";
      me.x = Math.min(me.x, FIELD_W - 420);
      me.vx = 0;
      s.ball.x = me.x + 120;
      s.ball.y = GROUND_Y - BALL_R;
      s.ball.vx = 0;
      s.ball.vy = 0;
      return;
    }
    if (this.step === "kick" && e.type === "kick") this.next();
    else if (this.step === "goal" && e.type === "goal" && e.scorer === 0) {
      const s = this.driver.cur;
      s.phase = "play";
      this.cameras.main.shake(250, 0.01);
      this.next();
    } else if (this.step === "power" && e.type === "ability") this.next();
  }

  override update(_time: number, delta: number): void {
    const s = this.driver.cur;
    // El rival no participa: se queda quieto al fondo de la portería izquierda.
    const opp = s.players[1];
    opp.x = PLAYER_R;
    opp.vx = 0;
    if (s.phase !== "play" && s.phase !== "ended") s.phase = "play";
    for (const e of this.driver.update(delta)) this.onEvent(e);
    const me = s.players[0];
    if (this.step === "move" && me.x > 680) this.next();
    else if (this.step === "jump" && !me.onGround) this.next();
    this.view.render(this.driver.prev, this.driver.cur, this.driver.alpha);
  }
}
