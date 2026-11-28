import Phaser from "phaser";
import { FIELD_W } from "@gol/shared";
import { t } from "../i18n";
import { api, type LeaderboardEntry } from "../net/api";
import { flag } from "../countries";
import { leagueBadge, screen } from "../game/screen";
import { button, textStyle } from "../game/ui";

export class RankingScene extends Phaser.Scene {
  private list!: Phaser.GameObjects.Container;
  private country: string | null = null;
  private scrollY = 0;

  constructor() {
    super("Ranking");
  }

  create(): void {
    screen(this, "ranking.title");
    this.country = null;
    this.list = this.add.container(0, 0);
    button(this, FIELD_W / 2 - 160, 130, t("ranking.global"), () => this.fetchRanking(null), { width: 280, height: 56, fontSize: 22, testId: "btn-rank-global" });
    button(this, FIELD_W / 2 + 160, 130, t("ranking.country"), () => this.fetchRanking(api.cached()?.country ?? null, true), {
      width: 280,
      height: 56,
      fontSize: 22,
      color: 0x9d4edd,
      testId: "btn-rank-country",
    });
    this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => this.scroll(dy));
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (p.isDown && p.y > 170) this.scroll(-(p.y - p.prevPosition.y));
    });
    if (!api.cached()) void api.me().catch(() => undefined);
    this.fetchRanking(null);
  }

  private scroll(dy: number): void {
    const max = Math.max(0, ((this.list.getData("rows") as number | undefined) ?? 0) * 58 - 480);
    this.scrollY = Math.max(0, Math.min(max, this.scrollY + dy));
    this.list.y = -this.scrollY;
  }

  private fetchRanking(country: string | null, byCountry = false): void {
    this.country = country;
    this.list.removeAll(true);
    this.scrollY = 0;
    this.list.y = 0;
    if (byCountry && !country) {
      this.list.add(this.add.text(FIELD_W / 2, 360, t("ranking.setCountry"), textStyle(28)).setOrigin(0.5));
      return;
    }
    this.list.add(this.add.text(FIELD_W / 2, 360, t("common.loading"), textStyle(28)).setOrigin(0.5));
    api
      .leaderboard(country)
      .then((r) => this.scene.isActive() && this.country === country && this.render(r.entries))
      .catch(() => {
        if (!this.scene.isActive()) return;
        this.list.removeAll(true);
        this.list.add(this.add.text(FIELD_W / 2, 360, t("online.error"), textStyle(28)).setOrigin(0.5));
      });
  }

  private render(entries: LeaderboardEntry[]): void {
    this.list.removeAll(true);
    this.list.setData("rows", entries.length);
    const me = api.cached()?.id;
    if (!entries.length) this.list.add(this.add.text(FIELD_W / 2, 360, t("ranking.empty"), textStyle(28)).setOrigin(0.5));
    entries.forEach((e, i) => {
      const y = 200 + i * 58;
      const bg = this.add.rectangle(FIELD_W / 2, y, 900, 52, e.userId === me ? 0xffd23f : 0x1d3557, e.userId === me ? 0.35 : 0.7);
      const rank = this.add.text(FIELD_W / 2 - 420, y, `#${e.rank}`, textStyle(24, e.rank <= 3 ? "#ffd23f" : "#ffffff")).setOrigin(0, 0.5);
      const badge = leagueBadge(this, FIELD_W / 2 - 320, y, e.trophies, 20);
      const name = this.add.text(FIELD_W / 2 - 285, y, `${flag(e.country)}  ${e.displayName}`, textStyle(24)).setOrigin(0, 0.5).setName(`rank-row-${i}`);
      const tr = this.add.text(FIELD_W / 2 + 420, y, `🏆 ${e.trophies}`, textStyle(24)).setOrigin(1, 0.5);
      this.list.add([bg, rank, badge, name, tr]);
    });
    // Recorte para que la lista no tape el título.
    const mask = this.make.graphics({}, false);
    mask.fillRect(0, 165, FIELD_W, 555);
    this.list.setMask(mask.createGeometryMask());
  }
}
