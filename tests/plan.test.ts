import assert from "node:assert/strict";
import { test } from "node:test";
import { violations } from "../src/check.js";
import { changes, minutesOf, plan } from "../src/plan.js";
import { simpleRotation } from "../src/simple.js";
import type { Match, Shift } from "../src/types.js";
import { dice, player, team } from "./helpers.js";

function legal(match: Match, shifts: Shift[]): void {
  assert.deepEqual(violations(match, shifts), []);
}

function out(match: Match, name: string, minute: number): Match {
  const players = match.players.map((p) => (p.name === name ? { ...p, until: minute } : p));
  return { ...match, players };
}

test("nine players share the match within one shift of each other", () => {
  const match = team();
  const { shifts, impossible, missed } = plan(match);
  legal(match, shifts);
  assert.deepEqual([impossible, missed], [[], []]);
  const minutes = minutesOf(match, shifts);
  assert.equal(Math.max(...minutes) - Math.min(...minutes), 5);
  assert.ok(shifts.every((s) => s.start >= 12 || !s.on.includes(8)), "Ravi is not there yet");
});

test("a player who gets hurt is replaced, and nothing before that changes", () => {
  const match = team();
  const before = plan(match).shifts;
  const current = before.find((s) => s.start <= 17 && s.end > 17)!;
  const hurt = current.on.find((id) => id !== current.keeper)!;
  const after = out(match, match.players[hurt]!.name, 17);
  const { shifts } = plan(after, before, 17);
  legal(after, shifts);
  const cut = before.filter((s) => s.start < 17).map((s) => ({ ...s, end: Math.min(17, s.end) }));
  assert.deepEqual(shifts.slice(0, cut.length), cut);
  const rest = shifts[cut.length]!;
  assert.deepEqual([rest.start, rest.end], [17, 20]);
  const stayed = rest.on.filter((id) => current.on.includes(id));
  assert.equal(stayed.length, 5, "only the hurt player is replaced in the middle of a shift");
});

test("two players hurt in the same minute", () => {
  const match = team();
  const before = plan(match).shifts;
  const [first, second] = before.find((s) => s.start === 15)!.on.filter((id) => id > 1);
  const one = out(match, match.players[first!]!.name, 17);
  const two = out(one, match.players[second!]!.name, 17);
  const { shifts } = plan(two, plan(one, before, 17).shifts, 17);
  legal(two, shifts);
  assert.deepEqual(
    shifts.map((s) => s.start),
    [0, 5, 10, 15, 17, 20, 25, 30, 35],
  );
});

test("a hurt player on the bench does not stop the current shift", () => {
  const match = team();
  const before = plan(match).shifts;
  const current = before.find((s) => s.start === 15)!;
  const hurt = match.players.findIndex((_, id) => !current.on.includes(id));
  const after = out(match, match.players[hurt]!.name, 17);
  const { shifts } = plan(after, before, 17);
  legal(after, shifts);
  assert.deepEqual(shifts.slice(0, 4), before.slice(0, 4));
});

test("the only keeper left is found when the other one is hurt in goal", () => {
  const match = team();
  const before = plan(match).shifts;
  const current = before.find((s) => s.start === 15)!;
  const after = out(match, match.players[current.keeper]!.name, 17);
  const { shifts } = plan(after, before, 17);
  legal(after, shifts);
  const other = current.keeper === 0 ? 1 : 0;
  assert.ok(shifts.filter((s) => s.start >= 17).every((s) => s.keeper === other));
});

test("too few players is explained, with the minutes and the names", () => {
  const match = team({ players: team().players.slice(0, 6) });
  const before = plan(match).shifts;
  const { shifts, impossible } = plan(out(match, "Dev", 23), before, 23);
  assert.deepEqual(impossible, [
    "From minute 23 to 40, 5 players are there (Ana, Ben, Chloe, Elif, Finn), but 6 are needed.",
  ]);
  assert.equal(shifts.at(-1)!.end, 23, "what was played stays");
});

test("the match goes on when somebody turns up in the minute it got stuck", () => {
  const match = team({ players: team().players.slice(0, 6) });
  const five = out(match, "Dev", 23);
  const stuck = plan(five, plan(match).shifts, 23);
  const again = { ...five, players: [...five.players, player("Sam", { from: 23 })] };
  const { shifts } = plan(again, stuck.shifts, 23);
  legal(again, shifts);
  assert.deepEqual(shifts.find((s) => s.start === 23)!.on, [0, 1, 2, 4, 5, 6]);
});

test("no keeper is explained", () => {
  const match = team();
  match.players[0]!.until = 20;
  match.players[1]!.from = 30;
  assert.deepEqual(plan(match).impossible, [
    "From minute 20 to 30, nobody who can keep goal is there.",
  ]);
});

test("a target nobody can meet is explained by counting places", () => {
  const { shifts, missed } = plan(team({ target: 30 }));
  assert.equal(shifts.at(-1)!.end, 40, "there is still a plan");
  assert.deepEqual(missed, [
    "30 minutes for everyone is out of reach: all 9 players together have 48 places of 5 minutes, and need 54.",
    "30 minutes is out of reach for Ravi: 5 places of 5 minutes are left, and 6 are needed.",
  ]);
});

test("a target one late player cannot meet names that player", () => {
  const match = team({ target: 20 });
  match.players[8]!.from = 26;
  assert.deepEqual(plan(match).missed, [
    "20 minutes is out of reach for Ravi: 2 places of 5 minutes are left, and 4 are needed.",
  ]);
});

test("a target between two shifts needs the longer one", () => {
  const match = team({ target: 27 });
  match.players[8]!.from = 0;
  assert.deepEqual(plan(match).missed, [
    "27 minutes for everyone is out of reach: all 9 players together have 48 places of 5 minutes, and need 54.",
  ]);
});

test("few substitutions, and the keeper only changes when leaving the field", () => {
  const { shifts } = plan(team());
  assert.ok(changes(shifts).reduce((sum, c) => sum + c.on.length, 0) <= 10);
  shifts.slice(1).forEach((shift, i) => {
    const before = shifts[i]!.keeper;
    if (shift.on.includes(before)) assert.equal(shift.keeper, before);
  });
});

test("wrong settings are refused", () => {
  assert.throws(() => plan(team({ shift: 7 })), /whole number of shifts/);
  assert.throws(() => plan(team({ shift: 0 })), /whole number of shifts/);
  assert.throws(() => plan(team(), [], 41), /minute/);
  assert.throws(() => plan(team(), [], 5), /gap/);
});

/** Every way to fill the rest of the match, as sorted lists of minutes. */
function best(match: Match, sofar = match.players.map(() => 0), now = 0): { spread: number[]; feasible: boolean } | undefined {
  const count = match.minutes / match.shift;
  let totals = new Map<string, number[]>([["", sofar]]);
  for (let i = now / match.shift; i < count; i++) {
    const [start, end] = [i * match.shift, (i + 1) * match.shift];
    const next = new Map<string, number[]>();
    for (let mask = 0; mask < 1 << match.players.length; mask++) {
      const on = match.players.map((_, id) => id).filter((id) => mask & (1 << id));
      if (on.length !== match.size || !on.some((id) => match.players[id]!.keeper)) continue;
      if (on.some((id) => match.players[id]!.from > start || match.players[id]!.until < end)) continue;
      for (const total of totals.values()) {
        const sum = total.map((m, id) => m + (on.includes(id) ? match.shift : 0));
        next.set(sum.join(), sum);
      }
    }
    totals = next;
  }
  const all = [...totals.values()];
  if (all.length === 0) return undefined;
  const sorted = all.map((t) => [...t].sort((a, b) => a - b));
  sorted.sort((a, b) => b.map((m, i) => m - a[i]!).find((d) => d !== 0) ?? 0);
  return {
    spread: sorted[0]!,
    feasible: all.some((t) => t.every((m) => m >= match.target)),
  };
}

test("no other plan is fairer: compared with every possible plan of 1,500 small matches", () => {
  const roll = dice(11);
  let impossible = 0;
  let missed = 0;
  for (let round = 0; round < 1500; round++) {
    const size = 2 + roll(2);
    const players = Array.from({ length: size + roll(4) }, (_, i) =>
      player(`P${i}`, {
        keeper: roll(2) === 0,
        from: roll(3) === 0 ? roll(16) : 0,
        until: roll(4) === 0 ? 5 + roll(16) : Infinity,
      }),
    );
    const match = { minutes: 20, shift: 5, size, target: 5 * (1 + roll(4)), players };
    const result = plan(match);
    const reference = best(match);
    assert.equal(result.impossible.length === 0, reference !== undefined);
    if (!reference) {
      impossible++;
      continue;
    }
    legal(match, result.shifts);
    const minutes = minutesOf(match, result.shifts).sort((a, b) => a - b);
    assert.deepEqual(minutes, reference.spread);
    assert.equal(result.missed.length === 0, reference.feasible, "says when the target fails");
    missed += result.missed.length > 0 ? 1 : 0;
  }
  assert.ok(impossible > 100 && missed > 100, `${impossible} ${missed}`);
});

test("after somebody drops out, no other way to go on is fairer: 1,500 small matches", () => {
  const roll = dice(23);
  let compared = 0;
  for (let round = 0; round < 1500; round++) {
    const size = 2 + roll(2);
    const players = Array.from({ length: size + 1 + roll(3) }, (_, i) =>
      player(`P${i}`, { keeper: roll(2) === 0, from: roll(3) === 0 ? roll(11) : 0 }),
    );
    const match = { minutes: 25, shift: 5, size, target: 10, players };
    const first = plan(match);
    if (first.impossible.length > 0) continue;
    const now = 5 * (1 + roll(3));
    const later = out(match, `P${roll(players.length)}`, now);
    const result = plan(later, first.shifts, now);
    const sofar = minutesOf(later, first.shifts.filter((s) => s.end <= now));
    const reference = best(later, sofar, now);
    assert.equal(result.impossible.length === 0, reference !== undefined);
    if (!reference) continue;
    compared++;
    legal(later, result.shifts);
    assert.deepEqual(minutesOf(later, result.shifts).sort((a, b) => a - b), reference.spread);
  }
  assert.ok(compared > 500, String(compared));
});

test("2,000 matches with late arrivals and injuries stay legal to the end", () => {
  const roll = dice(5);
  let finished = 0;
  for (let round = 0; round < 2000; round++) {
    let match = team({ target: 20 });
    for (const p of match.players) p.keeper = roll(3) === 0;
    match.players[roll(9)]!.from = roll(30);
    let shifts = plan(match).shifts;
    let now = 0;
    for (let event = 0; event < 3 && shifts.at(-1)?.end === 40; event++) {
      now += roll(16);
      if (now >= 40) break;
      const history = shifts.filter((s) => s.end <= now);
      match = out(match, match.players[roll(9)]!.name, now);
      const result = plan(match, shifts, now);
      shifts = result.shifts;
      assert.deepEqual(shifts.slice(0, history.length), history);
      assert.equal(result.impossible.length > 0, shifts.at(-1)?.end !== 40);
    }
    if (shifts.at(-1)?.end === 40) {
      finished++;
      legal(match, shifts);
    }
  }
  assert.ok(finished > 1000, String(finished));
});

test("the checker finds every kind of broken plan", () => {
  const match = team();
  const good = plan(match).shifts;
  const broken = (change: (shifts: Shift[]) => void) => {
    const copy = structuredClone(good);
    change(copy);
    return violations(match, copy).join("; ");
  };
  assert.match(broken((s) => s.pop()), /ends at 35/);
  assert.match(broken((s) => s.splice(2, 1)), /does not follow/);
  assert.match(broken((s) => s[0]!.on.pop()), /5 players/);
  assert.match(broken((s) => (s[0]!.on[1] = s[0]!.on[0]!)), /twice/);
  assert.match(broken((s) => (s[0]!.keeper = 5)), /cannot keep/);
  assert.match(broken((s) => (s[0]!.on = [0, 2, 3, 4, 5, 8])), /Ravi is not there/);
  assert.match(broken((s) => ((s[0]!.on = [0, 2, 3, 4, 5, 6]), (s[0]!.keeper = 1))), /not on the field/);
});

test("the simple rotation is legal too, so the comparison is fair", () => {
  const match = team();
  legal(match, simpleRotation(match));
  const later = out(match, "Chloe", 17);
  legal(later, simpleRotation(later, simpleRotation(match), 17));
});

test("substitutions are listed as who goes off and who comes on", () => {
  const { shifts } = plan(team());
  for (const [i, change] of changes(shifts).entries()) {
    const [a, b] = [shifts[i]!, shifts[i + 1]!];
    assert.equal(change.minute, b.start);
    assert.equal(change.off.length, change.on.length);
    assert.deepEqual(new Set([...a.on.filter((id) => !change.off.includes(id)), ...change.on]), new Set(b.on));
  }
});
