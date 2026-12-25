/** Checks a finished plan against the rules. It shares no code with the planner. */
import type { Match, Shift } from "./types.js";

export function violations(match: Match, shifts: readonly Shift[]): string[] {
  const found: string[] = [];
  let clock = 0;
  for (const shift of shifts) {
    const where = `${shift.start}-${shift.end}`;
    if (shift.start !== clock) found.push(`${where}: does not follow minute ${clock}`);
    if (!(shift.end > shift.start)) found.push(`${where}: has no length`);
    if (shift.end - shift.start > match.shift) found.push(`${where}: longer than a shift`);
    clock = shift.end;
    if (shift.on.length !== match.size) found.push(`${where}: ${shift.on.length} players`);
    if (new Set(shift.on).size !== shift.on.length) found.push(`${where}: a player twice`);
    if (!shift.on.includes(shift.keeper)) found.push(`${where}: keeper is not on the field`);
    if (match.players[shift.keeper]?.keeper !== true) found.push(`${where}: keeper cannot keep`);
    for (const id of shift.on) {
      const player = match.players[id];
      if (!player) found.push(`${where}: unknown player ${id}`);
      else if (player.from > shift.start || player.until < shift.end) {
        found.push(`${where}: ${player.name} is not there`);
      }
    }
  }
  if (clock !== match.minutes) found.push(`ends at ${clock}, not ${match.minutes}`);
  return found;
}
