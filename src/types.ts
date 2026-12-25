/** Times are minutes since kick-off. A player can play in [from, until). */
export interface Player {
  name: string;
  keeper: boolean;
  from: number;
  until: number;
}

export interface Match {
  minutes: number;
  /** Length of a shift. Substitutions happen between shifts, except after an injury. */
  shift: number;
  /** Players on the field, with the goalkeeper. */
  size: number;
  /** Minutes that everybody should get. */
  target: number;
  players: Player[];
}

/** `on` holds positions in `Match.players`, and `keeper` is one of them. */
export interface Shift {
  start: number;
  end: number;
  on: number[];
  keeper: number;
}

export interface Plan {
  /** The whole match, or only what was already played if the rest is impossible. */
  shifts: Shift[];
  /** Why there is no plan. */
  impossible: string[];
  /** Why somebody stays below the target. */
  missed: string[];
}
