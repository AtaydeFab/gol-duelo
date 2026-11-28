import { TICK_RATE } from "@gol/shared";

export function formatClock(ticks: number): string {
  const secs = Math.max(0, Math.ceil(ticks / TICK_RATE));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}
