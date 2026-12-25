/** Plays the same matches with the planner and with the simple rotation. */
import { violations } from "../src/check.js";
import { changes, minutesOf, plan } from "../src/plan.js";
import { simpleRotation } from "../src/simple.js";
import type { Match, Shift } from "../src/types.js";
import { dice, team } from "../tests/helpers.js";

const MATCHES = 2000;
type Planner = (match: Match, played: Shift[], now: number) => Shift[];
const planners: Record<string, Planner> = {
  planner: (match, played, now) => plan(match, played, now).shifts,
  simple: simpleRotation,
};

type Fixture = { match: Match; hurt?: { id: number; minute: number } };

/** One late arrival is known before kick-off. The injury is not. */
function fixture(kind: string, seed: number): Fixture {
  const roll = dice(seed);
  const match = team();
  const keepers = [roll(9), roll(9), roll(9)];
  match.players.forEach((p, id) => {
    p.from = 0;
    p.keeper = keepers.includes(id);
  });
  if (kind !== "everybody there") match.players[roll(9)]!.from = 1 + roll(20);
  return kind === "late and injured" ? { match, hurt: { id: roll(9), minute: 1 + roll(38) } } : { match };
}

/** Nothing if the match cannot be played, whoever plans it. */
function play(planner: Planner, { match, hurt }: Fixture): { spread: number; subs: number } | undefined {
  if (plan(match).impossible.length > 0) return undefined;
  let shifts = planner(match, [], 0);
  if (hurt) {
    const players = match.players.map((p, id) => (id === hurt.id ? { ...p, until: hurt.minute } : p));
    match = { ...match, players };
    if (plan(match, shifts, hurt.minute).impossible.length > 0) return undefined;
    shifts = planner(match, shifts, hurt.minute);
  }
  const broken = violations(match, shifts);
  if (broken.length > 0) throw new Error(broken.join("; "));
  // The injured player could not play on, so their minutes say nothing about fairness.
  const minutes = minutesOf(match, shifts).filter((_, id) => id !== hurt?.id);
  return {
    spread: Math.max(...minutes) - Math.min(...minutes),
    subs: changes(shifts).reduce((sum, c) => sum + c.on.length, 0),
  };
}

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
console.log("| 40 minutes, 9 players | Matches | Spread, planner | Spread, simple | Planner fairer / same / less fair | Substitutions, planner | Substitutions, simple |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const kind of ["everybody there", "one late", "late and injured"]) {
  const both = Array.from({ length: MATCHES }, (_, seed) => {
    const a = play(planners["planner"]!, fixture(kind, seed));
    const b = play(planners["simple"]!, fixture(kind, seed));
    return a && b ? [[a, b] as const] : [];
  }).flat();
  const fairer = both.filter(([a, b]) => a.spread < b.spread).length;
  const less = both.filter(([a, b]) => a.spread > b.spread).length;
  const cells = [
    kind,
    `${both.length}`,
    `${mean(both.map(([a]) => a.spread)).toFixed(1)} min`,
    `${mean(both.map(([, b]) => b.spread)).toFixed(1)} min`,
    `${fairer} / ${both.length - fairer - less} / ${less}`,
    mean(both.map(([a]) => a.subs)).toFixed(1),
    mean(both.map(([, b]) => b.subs)).toFixed(1),
  ];
  console.log(`| ${cells.join(" | ")} |`);
}
