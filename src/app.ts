import { changes, minutesOf } from "./plan.js";
import { empty, example, follow, restore, type Happening, type State } from "./match.js";

const KEY = "six-a-side";
const app = document.querySelector<HTMLElement>("#app")!;
let state = empty();
let notice = "";
let problems: string[] = [];
let running: { since: number; seconds: number } | undefined;

type Child = Node | string | false | undefined;

/** Makes an element. Text is always added as text, so a name can never become markup. */
function h(tag: string, set: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(set)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value as EventListener);
    else if (name in node && typeof value === "boolean") Object.assign(node, { [name]: value });
    else if (value !== undefined) node.setAttribute(name, String(value));
  }
  node.append(...children.filter((c): c is Node | string => !!c));
  return node;
}

function button(id: string, label: string, act: () => void, set: Record<string, unknown> = {}, ...inside: Child[]) {
  return h("button", { type: "button", id, "aria-label": inside.length ? label : undefined, onclick: act, ...set }, ...(inside.length ? inside : [label]));
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    notice = "This browser does not let the page save, so do not close it during the match.";
  }
}

function update(change: Partial<State>): void {
  state = { ...state, ...change };
  save();
  render();
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// --- Before the match

function field(label: string, id: string, value: number, choices: number[], set: (value: number) => void) {
  const select = h("select", { id, onchange: (e: Event) => set(Number((e.target as HTMLSelectElement).value)) });
  for (const c of [...new Set([...choices, value])].sort((a, b) => a - b)) {
    select.append(h("option", { value: c, selected: c === value }, `${c} min`));
  }
  return h("label", { class: "setting" }, label, select);
}

function setup(): Node[] {
  const entry = (i: number, change: Partial<State["players"][number]>) => {
    problems = [];
    update({ players: state.players.map((p, j) => (j === i ? { ...p, ...change } : p)) });
  };
  const rows = state.players.map((p, i) =>
    h(
      "li",
      {},
      h("input", {
        id: `name-${i}`,
        value: p.name,
        maxlength: 24,
        autocomplete: "off",
        "aria-label": `Name of player ${i + 1}`,
        onchange: (e: Event) => entry(i, { name: (e.target as HTMLInputElement).value.trim() }),
      }),
      h(
        "label",
        { class: "keeper" },
        h("input", { id: `keeper-${i}`, type: "checkbox", checked: p.keeper, onchange: (e: Event) => entry(i, { keeper: (e.target as HTMLInputElement).checked }) }),
        "Goal",
      ),
      h(
        "label",
        { class: "from" },
        "From",
        h("input", {
          id: `from-${i}`,
          type: "number",
          inputmode: "numeric",
          min: 0,
          max: state.minutes,
          value: p.from,
          "aria-label": `Minute in which ${p.name || `player ${i + 1}`} arrives`,
          onchange: (e: Event) => {
            const minute = Math.round(Number((e.target as HTMLInputElement).value));
            entry(i, { from: Math.min(120, Math.max(0, minute || 0)) });
          },
        }),
      ),
      button(`remove-${i}`, `Remove ${p.name || `player ${i + 1}`}`, () => update({ players: state.players.filter((_, j) => j !== i) }), { class: "quiet" }, "✕"),
    ),
  );
  const start = () => {
    const names = state.players.map((p) => p.name.toLowerCase());
    problems = [];
    if (names.some((name) => !name)) problems.push("Every player needs a name.");
    if (new Set(names).size < names.length) problems.push("Two players have the same name.");
    if (state.minutes % state.shift !== 0) problems.push("The match must last a whole number of shifts.");
    if (problems.length === 0) problems = follow({ ...state, events: [] }).plan.impossible;
    if (problems.length > 0) render();
    else update({ screen: "match", events: [], seconds: 0 });
  };
  return [
    h("h1", {}, "Six a side"),
    h("p", {}, "Who plays when, so that everybody gets a fair share. Six on the field, one of them in goal."),
    h("ol", { class: "team", "aria-label": "Players" }, ...rows),
    state.players.length === 0 && h("p", { class: "nobody" }, "No players yet."),
    h(
      "div",
      { class: "actions" },
      state.players.length < 20 &&
        button("add", "Add a player", () => {
          update({ players: [...state.players, { name: "", keeper: false, from: 0 }] });
          document.getElementById(`name-${state.players.length - 1}`)?.focus();
        }),
      state.players.length === 0 && button("example", "Try an example team", () => update(example())),
    ),
    h(
      "div",
      { class: "settings" },
      field("Match", "minutes", state.minutes, [30, 40, 50, 60], (minutes) => update({ minutes })),
      field("Shift", "shift", state.shift, [4, 5, 8, 10], (shift) => update({ shift })),
      field("Target each", "target", state.target, [10, 15, 20, 25, 30], (target) => update({ target })),
    ),
    problems.length > 0 && h("div", { role: "alert" }, ...problems.map((p) => h("p", {}, p))),
    button("start", "Make the plan", start, { class: "main" }),
  ].filter((n): n is HTMLElement => !!n);
}

// --- During the match

function happen(kind: Happening["kind"], id: number): void {
  const last = state.events.at(-1)?.minute ?? 0;
  const minute = Math.max(last, Math.floor(state.seconds / 60));
  update({ events: [...state.events, { kind, id, minute }] });
  scrollTo(0, 0); // The change to make now is at the top.
}

function move(minutes: number): void {
  const last = (state.events.at(-1)?.minute ?? 0) * 60;
  const seconds = Math.min(state.minutes * 60, Math.max(last, state.seconds + minutes * 60));
  if (running) running = { since: Date.now(), seconds };
  update({ seconds });
}

function toggle(): void {
  running = running ? undefined : { since: Date.now(), seconds: state.seconds };
  render();
}

function match(): Node[] {
  const { match, plan } = follow(state);
  const { shifts, impossible, missed } = plan;
  const now = Math.floor(state.seconds / 60);
  const over = now >= state.minutes;
  const stuck = impossible.length > 0;
  if ((stuck || over) && running) running = undefined;
  const name = (id: number) => match.players[id]!.name;
  const at = shifts.findIndex((s) => s.start <= now && s.end > now);
  const current = over || stuck ? shifts.at(-1) : shifts[at];
  const all = changes(shifts);
  const total = minutesOf(match, shifts);
  const played = minutesOf(
    match,
    shifts.filter((s) => s.start < now).map((s) => ({ ...s, end: Math.min(s.end, now) })),
  );

  const card = (title: string, when: string, i: number) => {
    const change = all[i]!;
    const moves = change.off.map((off, k) =>
      h(
        "div",
        { class: "move" },
        h("p", { class: "off" }, h("span", { class: "way" }, "Off"), h("span", { class: "name" }, name(off))),
        h("p", { class: "on" }, h("span", { class: "way" }, "On"), h("span", { class: "name" }, name(change.on[k]!))),
      ),
    );
    const goal = change.keeper !== shifts[i]!.keeper;
    return h(
      "section",
      { class: "change", "aria-label": title, "aria-live": "polite" },
      h("h2", {}, title, h("span", {}, when)),
      ...moves,
      goal && h("p", { class: "goal" }, `${name(change.keeper)} goes in goal`),
    );
  };
  const hasChange = (i: number) =>
    all[i]!.on.length > 0 || all[i]!.keeper !== shifts[i]!.keeper;
  const cards: Child[] = [];
  if (!stuck && !over) {
    if (at > 0 && shifts[at]!.start % state.shift !== 0 && hasChange(at - 1)) {
      cards.push(card("Change now", `since ${shifts[at]!.start}:00`, at - 1));
    }
    const next = all.findIndex((_, i) => i >= at && hasChange(i));
    cards.push(
      next < 0
        ? h("section", { class: "change", "aria-label": "Next change" }, h("h2", {}, "No more changes"))
        : card("Next change", `At ${all[next]!.minute}:00`, next),
    );
  }

  const row = (id: number) => {
    const player = match.players[id]!;
    const away = player.from > now || player.until <= now;
    const share = (m: number) => `${(100 * m) / state.minutes}%`;
    return h(
      "li",
      { class: away ? "away" : undefined },
      h("span", { class: "name" }, player.name),
      current?.keeper === id && current.on.includes(id) && h("span", { class: "tag" }, "In goal"),
      h(
        "span",
        { class: "minutes" },
        player.until <= now ? `out, ${total[id]} min` : player.from > now ? `from ${player.from}:00` : `${played[id]} of ${total[id]} min`,
      ),
      h(
        "span",
        { class: "bar", "aria-hidden": "true" },
        h("span", { class: "total", style: `width:${share(total[id]!)}` }),
        h("span", { class: "played", style: `width:${share(played[id]!)}` }),
      ),
      !over && (away
        ? button(`here-${id}`, `${player.name} is here`, () => happen("here", id), {}, "Here")
        : button(`out-${id}`, `${player.name} is out`, () => happen("out", id), { class: "quiet" }, "Out")),
    );
  };
  const ids = match.players.map((_, id) => id);
  const on = current?.on.filter((id) => match.players[id]!.until > now || over) ?? [];
  const list = (title: string, who: number[]) => [h("h2", {}, title), h("ul", { "aria-label": title }, ...who.map(row))];

  return [
    h(
      "header",
      {},
      button("back", "1 minute back", () => move(-1), { disabled: now <= (state.events.at(-1)?.minute ?? 0) }, "−1"),
      h("div", { id: "clock", role: "timer" }, clock(state.seconds)),
      button("forward", "1 minute forward", () => move(1), { disabled: over || stuck }, "+1"),
      button("run", running ? "Pause the clock" : "Start the clock", toggle, { class: "main", disabled: over || stuck }, running ? "Pause" : "Start"),
    ),
    stuck && h("div", { role: "alert" }, h("h2", {}, "This cannot go on"), ...impossible.map((p) => h("p", {}, p)), h("p", {}, "Undo it, or tap Here for somebody who turned up.")),
    over && h("section", { class: "change" }, h("h2", {}, "Full time")),
    ...cards,
    state.events.length > 0 && button("undo", "Undo", () => update({ events: state.events.slice(0, -1) })),
    ...list("On the field", on),
    ...list("Off the field", ids.filter((id) => !on.includes(id))),
    missed.length > 0 && h("section", { class: "missed" }, h("h2", {}, "Target not reached"), ...missed.map((m) => h("p", {}, m))),
    h(
      "details",
      { id: "whole" },
      h("summary", {}, "The whole plan"),
      h(
        "div",
        { class: "scroll", tabindex: 0, role: "region", "aria-label": "The whole plan" },
        h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "From"), ...shifts.map((s) => h("th", { scope: "col" }, `${s.start}`)))),
          h(
            "tbody",
            {},
            ...ids.map((id) =>
              h("tr", {}, h("th", { scope: "row" }, name(id)), ...shifts.map((s) => {
                const what = s.keeper === id ? "G" : s.on.includes(id) ? "●" : "";
                return h("td", { class: what ? "plays" : undefined, "aria-label": what === "G" ? "in goal" : what ? "plays" : "sits" }, what);
              })),
            ),
          ),
        ),
      ),
    ),
    button("again", "Change the team or start again", () => {
      running = undefined;
      update({ screen: "setup", events: [], seconds: 0 });
    }, { class: "quiet wide" }),
  ].filter((n): n is HTMLElement => !!n);
}

function render(): void {
  // Everything is drawn again, so remember what the coach was doing.
  const focused = document.activeElement?.id;
  const whole = document.querySelector<HTMLDetailsElement>("#whole")?.open ?? false;
  const nodes = state.screen === "setup" ? setup() : match();
  app.replaceChildren(...(notice ? [h("p", { role: "status" }, notice)] : []), ...nodes);
  document.querySelector<HTMLDetailsElement>("#whole")?.toggleAttribute("open", whole);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

setInterval(() => {
  if (!running) return;
  // Taken from the time of day, because a phone slows timers down when its screen is off.
  const seconds = Math.min(state.minutes * 60, running.seconds + Math.floor((Date.now() - running.since) / 1000));
  const minute = Math.floor(state.seconds / 60);
  if (seconds === state.seconds) return;
  state = { ...state, seconds };
  if (Math.floor(seconds / 60) !== minute) update({});
  else document.getElementById("clock")!.textContent = clock(seconds);
}, 250);

try {
  const saved = localStorage.getItem(KEY);
  const restored = saved === null ? empty() : restore(saved);
  if (!restored) notice = "The saved match could not be read, so this is a fresh start.";
  state = restored ?? empty();
} catch {
  notice = "This browser does not let the page save, so do not close it during the match.";
}
render();
