import type { Match, Player } from "../src/types.js";

export function player(name: string, more: Partial<Player> = {}): Player {
  return { name, keeper: false, from: 0, until: Infinity, ...more };
}

/** The acceptance scenario: nine players, two of them keepers, and Ravi arrives late. */
export function team(more: Partial<Match> = {}): Match {
  const names = ["Ana", "Ben", "Chloe", "Dev", "Elif", "Finn", "Goran", "Hana", "Ravi"];
  const players = names.map((name) => player(name, { keeper: name === "Ana" || name === "Ben" }));
  players[8]!.from = 12;
  return { minutes: 40, shift: 5, size: 6, target: 25, players, ...more };
}

/** A small seeded generator, so that every run tests the same matches. */
export function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * sides);
  };
}
