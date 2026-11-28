import Phaser from "phaser";
import { FIELD_H, FIELD_W, GAME_NAME } from "@gol/shared";
import { BootScene } from "./scenes/BootScene";
import { MenuScene } from "./scenes/MenuScene";
import { MatchScene } from "./scenes/MatchScene";
import { TutorialScene } from "./scenes/TutorialScene";
import { OnlineScene } from "./scenes/OnlineScene";
import { ProfileScene } from "./scenes/ProfileScene";
import { RankingScene } from "./scenes/RankingScene";
import { FriendsScene } from "./scenes/FriendsScene";
import { ChestScene } from "./scenes/ChestScene";
import { CharactersScene } from "./scenes/CharactersScene";
import { ShopScene } from "./scenes/ShopScene";
import { PassScene } from "./scenes/PassScene";
import { SettingsScene } from "./scenes/SettingsScene";
import { installTestHooks } from "./testHooks";
import { initAds, setNoAds } from "./monetization/ads";
import { restorePending } from "./monetization/billing";
import { onProfile } from "./net/api";

document.title = GAME_NAME;

const params = new URLSearchParams(location.search);
const game = new Phaser.Game({
  // ?renderer=canvas fuerza Canvas 2D (más rápido en navegadores sin GPU, como las pruebas E2E).
  type: params.get("renderer") === "canvas" ? Phaser.CANVAS : Phaser.AUTO,
  parent: "game",
  width: FIELD_W,
  height: FIELD_H,
  backgroundColor: "#0b3d2e",
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 4 },
  // El sonido lo genera game/audio.ts con Web Audio; Phaser no necesita el suyo.
  audio: { noAudio: true },
  render: { antialias: true },
  scene: [BootScene, MenuScene, MatchScene, TutorialScene, OnlineScene, ProfileScene, RankingScene, FriendsScene, ChestScene, CharactersScene, ShopScene, PassScene, SettingsScene],
});

installTestHooks(game);

// Monetización (solo en la app nativa): consentimiento + anuncios y compras pendientes.
void initAds();
void restorePending();
onProfile((p) => setNoAds(p.noAds));
