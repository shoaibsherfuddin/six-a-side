/**
 * The comparison baseline: what a careful coach does without a computer. Whoever has gone longest
 * without sitting out is next to sit, and the last keeper on the field stays on.
 */
import type { Match, Shift } from "./types.js";

export function simpleRotation(match: Match, played: readonly Shift[] = [], now = 0): Shift[] {
  const { players, shift, size, minutes } = match;
  const shifts: Shift[] = [];
  for (const s of played) {
    if (s.end <= now) shifts.push(s);
    else if (s.start < now) shifts.push({ ...s, end: now });
  }
  const present = (id: number, start: number, end: number) =>
    players[id]!.from <= start && players[id]!.until >= end;
  const lastSat = (id: number) =>
    shifts.filter((s) => !s.on.includes(id)).reduce((latest, s) => Math.max(latest, s.end), 0);

  for (let start = now; start < minutes; ) {
    const end = (Math.floor(start / shift) + 1) * shift;
    const here = players.map((_, id) => id).filter((id) => present(id, start, end));
    here.sort((a, b) => lastSat(a) - lastSat(b) || a - b);
    const keeps = (id: number) => players[id]!.keeper;
    let on = [...here];
    const last = shifts.at(-1);
    if (start % shift !== 0 && last) {
      // In the middle of a shift, only fill the gap, with whoever has sat the longest.
      const stay = last.on.filter((id) => here.includes(id));
      const bench = here.filter((id) => !stay.includes(id));
      if (!stay.some(keeps)) bench.sort((a, b) => Number(keeps(b)) - Number(keeps(a)));
      on = [...stay, ...bench.slice(0, size - stay.length)];
    } else {
      for (const id of here) {
        if (on.length === size) break;
        if (on.some((other) => other !== id && keeps(other))) on = on.filter((o) => o !== id);
      }
    }
    shifts.push({ start, end, on, keeper: on.find(keeps) ?? -1 });
    start = end;
  }
  return shifts;
}
