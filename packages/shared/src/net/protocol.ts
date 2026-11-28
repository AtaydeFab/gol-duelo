import type { MatchConfig, MatchEvent, MatchState, Side } from "../sim/types";

/** Mensajes entre cliente y servidor (los comparten el cliente y las pruebas). */
export const MSG = {
  /** Cliente → servidor: entrada de un tick. */
  INPUT: "i",
  /** Servidor → cliente: inicio del partido. */
  START: "start",
  /** Servidor → cliente: instantánea autoritativa. */
  SNAPSHOT: "s",
  /** Servidor → cliente: fin del partido con resultado. */
  END: "end",
  /** Servidor → cliente: el rival se desconectó / volvió. */
  OPPONENT: "opp",
  /** Cliente → servidor: ping para medir latencia. */
  PING: "ping",
  PONG: "pong",
} as const;

export interface InputMessage {
  /** Número de secuencia creciente del cliente. */
  s: number;
  /** Máscara de entrada (0..31). */
  i: number;
}

export interface StartMessage {
  side: Side;
  config: MatchConfig;
  characters: [string, string];
  names: [string, string];
  trophies: [number, number];
  /** Cosméticos equipados de cada lado (solo visuales). */
  cosmetics?: [Record<string, string>, Record<string, string>];
  ranked: boolean;
  vsBot: boolean;
  code?: string;
}

export interface SnapshotMessage {
  state: Omit<MatchState, "events">;
  /** Última secuencia de entrada procesada de cada lado. */
  ack: [number, number];
  /** Última entrada aplicada de cada lado (para predecir al rival). */
  last: [number, number];
  events: MatchEvent[];
  /** Pausado por desconexión del rival. */
  paused: boolean;
}

export type EndReason = "finished" | "forfeit" | "abandoned";

export interface EndMessage {
  winner: Side | null;
  score: [number, number];
  reason: EndReason;
  /** Recompensas otorgadas por el servidor (si hay backend configurado). */
  rewards?: unknown;
}

export interface OpponentMessage {
  connected: boolean;
}
