/** What the coach typed and tapped, and the plan that follows from it. */
import { plan } from "./plan.js";
import type { Match, Plan, Player } from "./types.js";

export interface Entry {
  name: string;
  keeper: boolean;
  /** Minute in which the player is expected. */
  from: number;
}

/** Somebody dropped out, or somebody turned up. */
export interface Happening {
  kind: "out" | "here";
  id: number;
  minute: number;
}

export interface State {
  screen: "setup" | "match";
  minutes: number;
  shift: number;
  target: number;
  players: Entry[];
  events: Happening[];
  seconds: number;
  /** While the clock runs: the time of day, in milliseconds, at which it would have shown 0:00. */
  started?: number;
}

export const empty = (): State => ({
  screen: "setup",
  minutes: 40,
  shift: 5,
  target: 25,
  players: [],
  events: [],
  seconds: 0,
});

export const example = (): State => ({
  ...empty(),
  players: ["Ana", "Ben", "Chloe", "Dev", "Elif", "Finn", "Goran", "Hana", "Ravi"].map((name) => ({
    name,
    keeper: name === "Ana" || name === "Ben",
    from: name === "Ravi" ? 12 : 0,
  })),
});

/** Plans the match, and plans again from the minute of each event. */
export function follow(state: State): { match: Match; plan: Plan } {
  const { minutes, shift, target } = state;
  let players: Player[] = state.players.map((p) => ({ ...p, until: Infinity }));
  const match = (): Match => ({ minutes, shift, size: 6, target, players });
  let result = plan(match());
  for (const { kind, id, minute } of state.events) {
    players = players.map((p, i) =>
      i !== id ? p : kind === "out" ? { ...p, until: minute } : { ...p, from: minute, until: Infinity },
    );
    result = plan(match(), result.shifts, minute);
  }
  return { match: match(), plan: result };
}

const whole = (x: unknown, low: number, high: number): x is number =>
  Number.isInteger(x) && (x as number) >= low && (x as number) <= high;

/** Reads a saved match. Anything unexpected makes it undefined. */
export function restore(text: string): State | undefined {
  try {
    const s = JSON.parse(text) as State;
    const fine =
      (s.screen === "setup" || s.screen === "match") &&
      whole(s.minutes, 1, 120) &&
      whole(s.shift, 1, 60) &&
      whole(s.target, 0, 120) &&
      whole(s.seconds, 0, s.minutes * 60) &&
      (s.started === undefined || Number.isInteger(s.started)) &&
      s.players.length <= 20 &&
      s.players.every(
        (p) => typeof p.name === "string" && typeof p.keeper === "boolean" && whole(p.from, 0, 120),
      ) &&
      s.events.every(
        (e) =>
          (e.kind === "out" || e.kind === "here") &&
          whole(e.id, 0, s.players.length - 1) &&
          whole(e.minute, 0, s.minutes),
      );
    if (!fine) return undefined;
    if (s.screen === "match") follow(s); // Throws if the events do not fit together.
    return s;
  } catch {
    return undefined;
  }
}
