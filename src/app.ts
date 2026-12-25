import { changes, minutesOf } from "./plan.js";
import { empty, example, follow, restore, type Happening, type State } from "./match.js";

const KEY = "six-a-side";
const app = document.querySelector<HTMLElement>("#app")!;
let state = empty();
let notice = "";
let problems: string[] = [];
/** Whether the page is asking if the match may be ended. */
let asking = false;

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
  const who = (i: number) => state.players[i]!.name || `player ${i + 1}`;
  const removing = (i: number) => `Remove ${who(i)}`;
  const arriving = (i: number) => `Minute in which ${who(i)} arrives`;
  const entry = (i: number, change: Partial<State["players"][number]>) => {
    problems = [];
    state = { ...state, players: state.players.map((p, j) => (j === i ? { ...p, ...change } : p)) };
    save();
  };
  // Typing never draws the page again: that would replace whatever the coach is about to tap or Tab to.
  const typed = (i: number, change: Partial<State["players"][number]>) => {
    entry(i, change);
    document.querySelector('[role="alert"]')?.remove();
    document.getElementById(`remove-${i}`)!.setAttribute("aria-label", removing(i));
    document.getElementById(`from-${i}`)!.setAttribute("aria-label", arriving(i));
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
        oninput: (e: Event) => typed(i, { name: (e.target as HTMLInputElement).value.trim() }),
      }),
      h(
        "label",
        { class: "keeper" },
        h("input", {
          id: `keeper-${i}`,
          type: "checkbox",
          checked: p.keeper,
          onchange: (e: Event) => {
            entry(i, { keeper: (e.target as HTMLInputElement).checked });
            render();
          },
        }),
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
          "aria-label": arriving(i),
          oninput: (e: Event) => {
            const minute = Math.round(Number((e.target as HTMLInputElement).value));
            typed(i, { from: Math.min(120, Math.max(0, minute || 0)) });
          },
          // On leaving the box, it shows what was kept.
          onchange: (e: Event) => ((e.target as HTMLInputElement).value = String(state.players[i]!.from)),
        }),
      ),
      button(`remove-${i}`, removing(i), () => update({ players: state.players.filter((_, j) => j !== i) }), { class: "quiet" }, "✕"),
    ),
  );
  const start = () => {
    const names = state.players.map((p) => p.name.toLowerCase());
    problems = [];
    if (names.some((name) => !name)) problems.push("Every player needs a name.");
    if (new Set(names).size < names.length) problems.push("Two players have the same name.");
    if (state.minutes % state.shift !== 0) problems.push("The match must last a whole number of shifts.");
    if (problems.length === 0) problems = follow({ ...state, events: [] }).plan.impossible;
    if (problems.length > 0) return render();
    update({ screen: "match", events: [], seconds: 0, started: undefined });
    scrollTo(0, 0);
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

/** When a clock that now shows `seconds` would have shown 0:00. */
const startFor = (seconds: number) => Date.now() - seconds * 1000;

/** Taken from the time of day: a phone slows timers down when its screen is off, or closes the page. */
const sinceStart = (started: number) =>
  Math.min(state.minutes * 60, Math.max(state.seconds, Math.floor((Date.now() - started) / 1000)));

function move(minutes: number): void {
  const last = (state.events.at(-1)?.minute ?? 0) * 60;
  const seconds = Math.min(state.minutes * 60, Math.max(last, state.seconds + minutes * 60));
  update({ seconds, started: state.started === undefined ? undefined : startFor(seconds) });
}

function toggle(): void {
  update({ started: state.started === undefined ? startFor(state.seconds) : undefined });
}

function leave(): void {
  asking = false;
  update({ screen: "setup", events: [], seconds: 0, started: undefined });
  scrollTo(0, 0);
}

function startAgain(): Node {
  const ask = (answer: boolean) => {
    asking = answer;
    render();
    document.getElementById(answer ? "keep" : "again")!.focus();
  };
  if (!asking) {
    // Before anything has happened there is nothing to lose.
    const fresh = state.seconds === 0 && state.started === undefined && state.events.length === 0;
    return button("again", "Change the team or start again", () => (fresh ? leave() : ask(true)), { class: "quiet wide" });
  }
  return h(
    "div",
    { role: "group", "aria-labelledby": "sure" },
    h("p", { id: "sure", class: "sure" }, "End this match? The clock, and who got hurt or turned up, will be lost."),
    button("keep", "Keep this match", () => ask(false), { class: "main wide" }),
    button("end", "End it and change the team", leave, { class: "quiet wide" }),
  );
}

function match(): Node[] {
  const { match, plan } = follow(state);
  const { shifts, impossible, missed } = plan;
  const now = Math.floor(state.seconds / 60);
  const over = now >= state.minutes;
  const stuck = impossible.length > 0;
  if ((stuck || over) && state.started !== undefined) {
    state = { ...state, started: undefined };
    save();
  }
  const running = state.started !== undefined;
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
    startAgain(),
  ].filter((n): n is HTMLElement => !!n);
}

function render(): void {
  // Everything is drawn again, so remember what the coach was doing.
  const focused = document.activeElement?.id;
  const whole = document.querySelector<HTMLDetailsElement>("#whole")?.open ?? false;
  const nodes = state.screen === "setup" ? setup() : match();
  app.replaceChildren(...(notice ? [h("p", { role: "status" }, notice)] : []), ...nodes);
  document.querySelector<HTMLDetailsElement>("#whole")?.toggleAttribute("open", whole);
  if (!focused) return;
  const again = document.getElementById(focused);
  again?.focus({ preventScroll: true });
  if (again && document.activeElement === again) return;
  // It is gone or switched off. The first heading says what the screen now shows.
  const heading = app.querySelector<HTMLElement>("h1, h2")!;
  Object.assign(heading, { id: "heading", tabIndex: -1 });
  heading.focus({ preventScroll: true });
}

setInterval(() => {
  if (state.started === undefined) return;
  const seconds = sinceStart(state.started);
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
  if (state.started !== undefined) state.seconds = sinceStart(state.started);
} catch {
  notice = "This browser does not let the page save, so do not close it during the match.";
}
render();
