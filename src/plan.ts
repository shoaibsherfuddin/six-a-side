/**
 * Plans who plays when.
 *
 * 1. Fill every shift with a legal lineup.
 * 2. As long as somebody has more than one shift more than somebody else, pass a shift from the
 *    first to the second, if needed through other players. When no such chain exists, no other
 *    plan is fairer.
 * 3. Without touching anybody's minutes, trade shifts so that fewer substitutions are needed.
 */
import type { Match, Plan, Shift } from "./types.js";

export function minutesOf(match: Match, shifts: readonly Shift[]): number[] {
  const minutes = match.players.map(() => 0);
  for (const s of shifts) for (const id of s.on) minutes[id]! += s.end - s.start;
  return minutes;
}

export interface Change {
  minute: number;
  off: number[];
  on: number[];
  keeper: number;
}

/** What happens between each shift and the next. */
export function changes(shifts: readonly Shift[]): Change[] {
  return shifts.slice(1).map((next, i) => {
    const before = shifts[i]!.on;
    return {
      minute: next.start,
      off: before.filter((id) => !next.on.includes(id)),
      on: next.on.filter((id) => !before.includes(id)),
      keeper: next.keeper,
    };
  });
}

type Slot = { start: number; end: number; on: Set<number> };

class Board {
  readonly slots: Slot[];

  constructor(
    readonly match: Match,
    /** Minutes that are already fixed. */
    readonly fixed: number[],
    start: number,
  ) {
    this.slots = [];
    for (let t = start; t < match.minutes; t += match.shift) {
      this.slots.push({ start: t, end: t + match.shift, on: new Set() });
    }
  }

  can(id: number, slot: { start: number; end: number }): boolean {
    const player = this.match.players[id]!;
    return player.from <= slot.start && player.until >= slot.end;
  }

  total(id: number): number {
    return this.fixed[id]! + this.match.shift * this.shifts(id);
  }

  shifts(id: number): number {
    return this.slots.filter((slot) => slot.on.has(id)).length;
  }

  fill(): void {
    for (const slot of this.slots) {
      const here = this.match.players
        .map((_, id) => id)
        .filter((id) => this.can(id, slot))
        .sort((a, b) => this.total(a) - this.total(b));
      const keeper = here.find((id) => this.match.players[id]!.keeper)!;
      slot.on = new Set([keeper, ...here.filter((id) => id !== keeper)].slice(0, this.match.size));
    }
  }

  /** May `inside` take the place of `outside` in this shift? */
  legal(slot: Slot, inside: number, outside: number): boolean {
    if (slot.on.has(inside) || !slot.on.has(outside) || !this.can(inside, slot)) return false;
    const keeps = (id: number) => this.match.players[id]!.keeper;
    return keeps(inside) || [...slot.on].some((id) => id !== outside && keeps(id));
  }

  swap(slot: Slot, inside: number, outside: number): void {
    slot.on.delete(outside);
    slot.on.add(inside);
  }

  /** Everybody who could give a shift to this player, directly or through others. */
  givers(id: number): Map<number, { to: number; slot: Slot }> {
    const found = new Map<number, { to: number; slot: Slot }>();
    const queue = [id];
    for (const to of queue) {
      for (const slot of this.slots) {
        for (const from of slot.on) {
          if (from !== id && !found.has(from) && this.legal(slot, to, from)) {
            found.set(from, { to, slot });
            queue.push(from);
          }
        }
      }
    }
    return found;
  }

  balance(): void {
    const everyone = this.match.players.map((_, id) => id);
    for (let moved = true; moved; ) {
      moved = false;
      for (const id of everyone.sort((a, b) => this.total(a) - this.total(b))) {
        const givers = this.givers(id);
        // Breadth first, so the first one found also has the shortest chain.
        const giver = [...givers.keys()].find((g) => this.total(g) - this.total(id) > this.match.shift);
        if (giver === undefined) continue;
        for (let from = giver; from !== id; ) {
          const { to, slot } = givers.get(from)!;
          this.swap(slot, to, from);
          from = to;
        }
        moved = true;
        break;
      }
    }
  }

  /** Substitutions between neighbouring shifts, and from the lineup before the first one. */
  substitutions(before: readonly number[] | undefined): number {
    let count = 0;
    let previous = before && new Set(before);
    for (const { on } of this.slots) {
      if (previous) for (const id of on) count += previous.has(id) ? 0 : 1;
      previous = on;
    }
    return count;
  }

  /** Trades shifts between two players as long as that saves substitutions. */
  calm(before: readonly number[] | undefined): void {
    let count = this.substitutions(before);
    for (let better = true; better; ) {
      better = false;
      for (const one of this.slots) {
        for (const two of this.slots) {
          for (const a of [...one.on]) {
            for (const b of [...two.on]) {
              if (a === b || !this.legal(one, b, a) || !this.legal(two, a, b)) continue;
              this.swap(one, b, a);
              this.swap(two, a, b);
              const now = this.substitutions(before);
              if (now < count) {
                count = now;
                better = true;
                break;
              }
              this.swap(one, a, b);
              this.swap(two, b, a);
            }
          }
        }
      }
    }
  }

  /** Why players miss the target, by counting the places that a group can get at most. */
  explain(now: number): string[] {
    const { players, target, shift } = this.match;
    const messages = new Set<string>();
    players.forEach((player, id) => {
      if (this.total(id) >= target || player.until <= now) return;
      // Nobody outside this group can give a shift to anybody in it, so it has all it can get.
      const group = [id, ...this.givers(id).keys()].sort((a, b) => a - b);
      const has = group.reduce((sum, g) => sum + this.shifts(g), 0);
      const needs = group.reduce(
        (sum, g) => sum + Math.max(0, Math.ceil((target - this.fixed[g]!) / shift)),
        0,
      );
      const places = `${has} ${has === 1 ? "place" : "places"} of ${shift} minutes`;
      const names = group.map((g) => players[g]!.name).join(", ");
      messages.add(
        group.length === 1
          ? `${target} minutes is out of reach for ${names}: ${places} ${has === 1 ? "is" : "are"} left, and ${needs} are needed.`
          : group.length === players.length
            ? `${target} minutes for everyone is out of reach: all ${group.length} players together have ${places}, and need ${needs}.`
            : `${target} minutes is out of reach for the group ${names}: together they have ${places}, and need ${needs}.`,
      );
    });
    return [...messages];
  }
}

/** Stretches in which no legal lineup exists. */
function gaps(match: Match, slots: readonly { start: number; end: number }[]): string[] {
  const found: { start: number; end: number; why: string }[] = [];
  for (const { start, end } of slots) {
    const here = match.players.filter((p) => p.from <= start && p.until >= end);
    let why = "";
    if (here.length < match.size) {
      const names = here.length > 0 ? ` (${here.map((p) => p.name).join(", ")})` : "";
      why = `${here.length} ${here.length === 1 ? "player is" : "players are"} there${names}, but ${match.size} are needed.`;
    } else if (!here.some((p) => p.keeper)) {
      why = "nobody who can keep goal is there.";
    }
    const last = found.at(-1);
    if (last && last.why === why && last.end === start) last.end = end;
    else found.push({ start, end, why });
  }
  return found.filter((g) => g.why).map((g) => `From minute ${g.start} to ${g.end}, ${g.why}`);
}

/** Names a keeper for each lineup and changes as rarely as possible. */
function withKeepers(match: Match, played: readonly Shift[], lineups: readonly Omit<Shift, "keeper">[]): Shift[] {
  const shifts = [...played];
  lineups.forEach((lineup, i) => {
    const lasts = (id: number) => {
      const until = lineups.slice(i).findIndex((later) => !later.on.includes(id));
      return until < 0 ? lineups.length : until;
    };
    const before = shifts.at(-1)?.keeper;
    const keepers = lineup.on.filter((id) => match.players[id]!.keeper);
    const keeper =
      before !== undefined && keepers.includes(before)
        ? before
        : keepers.reduce((best, id) => (lasts(id) > lasts(best) ? id : best));
    shifts.push({ ...lineup, keeper });
  });
  return shifts;
}

function choose(from: readonly number[], count: number): number[][] {
  if (count === 0) return [[]];
  return from.flatMap((id, i) => choose(from.slice(i + 1), count - 1).map((rest) => [id, ...rest]));
}

/**
 * Plans the match from minute `now`. What was played before stays as it was, and in the middle of
 * a shift only players who are gone are replaced.
 */
export function plan(match: Match, played: readonly Shift[] = [], now = 0): Plan {
  const { minutes, shift, size, players } = match;
  if (!(shift > 0) || !(minutes > 0) || !Number.isInteger(minutes / shift)) {
    throw new RangeError("the match must last a whole number of shifts");
  }
  if (!(now >= 0 && now <= minutes)) throw new RangeError("the minute is not in the match");

  const past = played.filter((s) => s.end <= now);
  // On a regular change there is no current shift, and the next one can still be planned.
  let current: Shift | undefined;
  if (now % shift !== 0) {
    current = played.find((s) => s.start <= now && s.end > now);
    // The match was stuck at this minute. Go on with those who were playing.
    const last = past.at(-1);
    if (!current && last) current = { ...last, start: now, end: Math.ceil(now / shift) * shift };
  }
  if ((current?.start ?? now) !== (past.at(-1)?.end ?? 0)) {
    throw new RangeError("the minutes played so far have a gap");
  }
  const here = (id: number, start: number, end: number) =>
    players[id]!.from <= start && players[id]!.until >= end;

  // The rest of the current shift: one entry for every way to replace those who are gone.
  let rests: (number[] | undefined)[] = [undefined];
  let start = now;
  let replacing = false;
  if (current) {
    start = current.end;
    const stay = current.on.filter((id) => here(id, now, start));
    if (stay.length === size) {
      past.push(current);
    } else {
      replacing = true;
      if (current.start < now) past.push({ ...current, end: now });
      const bench = players.map((_, id) => id).filter((id) => !stay.includes(id) && here(id, now, start));
      rests = choose(bench, size - stay.length)
        .map((extra) => [...stay, ...extra])
        .filter((on) => on.some((id) => players[id]!.keeper));
    }
  }

  const slots: { start: number; end: number }[] = [];
  if (replacing) slots.push({ start: now, end: start });
  for (let t = start; t < minutes; t += shift) slots.push({ start: t, end: t + shift });
  const impossible = gaps(match, slots);
  if (impossible.length > 0) {
    const last = past.at(-1);
    if (last && last.end > now) past[past.length - 1] = { ...last, end: now };
    return { shifts: past, impossible, missed: [] };
  }

  let best: { score: number[]; plan: Plan } | undefined;
  for (const rest of rests) {
    const fixed = rest ? [{ start: now, end: start, on: rest }] : [];
    const base = minutesOf(match, [...past, ...fixed.map((f) => ({ ...f, keeper: -1 }))]);
    const board = new Board(match, base, start);
    board.fill();
    board.balance();
    const before = rest ?? past.at(-1)?.on;
    board.calm(before);
    const totals = players.map((_, id) => board.total(id));
    const score = [
      totals.filter((m, id) => m < match.target && players[id]!.until > now).length,
      totals.reduce((sum, m) => sum + m * m, 0),
      board.substitutions(before),
    ];
    const difference = best ? score.map((s, i) => s - best!.score[i]!).find((d) => d !== 0) : -1;
    if (difference === undefined || difference >= 0) continue;
    const lineups = [...fixed, ...board.slots.map((s) => ({ ...s, on: [...s.on] }))];
    for (const lineup of lineups) lineup.on.sort((a, b) => a - b);
    const shifts = withKeepers(match, past, lineups);
    best = { score, plan: { shifts, impossible: [], missed: board.explain(now) } };
  }
  return best!.plan;
}
