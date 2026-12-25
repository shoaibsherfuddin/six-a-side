# Six a side

**Who comes off next, and is it fair?** A page for the coach of a small-sided team: six on the field, one of them in goal, three waiting, somebody late, and then somebody gets hurt.

<p>
<img src="docs/match.png" width="260" alt="The match at 12:00. The next change is at 15:00: Ben off, Ravi on. Below, the six players on the field with their minutes so far and in total.">
&nbsp;&nbsp;
<img src="docs/hurt.png" width="260" alt="The match at 17:00, right after Ravi got hurt. Change now: Ravi off, Goran on. The next change is at 20:00: Finn off, Hana on.">
</p>

Right: Ravi got hurt in minute 17. Only Ravi is replaced at once. What was played stays as it was, and everything from minute 20 is planned again.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer.

```console
$ git clone https://github.com/shoaibsherfuddin/six-a-side && cd six-a-side
$ npm ci
$ npm run build
Open dist/index.html in a browser.
```

Tap **Try an example team**, then **Make the plan**, and move the clock with **+1**. The page is one 20 KB file. It needs no server and no network. The match is saved on the device, and a running clock still has the right time after the page was closed.

## Is it better than doing it by hand?

Not always. The comparison is a careful coach without a computer: whoever has gone longest without sitting out sits next, and the last keeper stays on. Both plan the same invented matches of 40 minutes with nine players. "Spread" is the difference between the most and the fewest minutes in a team.

| | Matches | Spread, this planner | Spread, by hand | Fairer / same / less fair | Substitutions |
| --- | --- | --- | --- | --- | --- |
| Everybody there | 2,000 | 5.1 min | 5.1 min | 18 / 1,982 / 0 | 9 instead of 21 |
| One arrives late | 1,998 | 6.4 min | 10.2 min | 1,509 / 489 / 0 | 8 instead of 20 |
| One late, one hurt | 1,996 | 6.8 min | 9.8 min | 1,209 / 700 / **87** | 8 instead of 17 |

- **If all nine are there, going down the list is just as fair.** The planner only saves substitutions.
- It helps when someone is late, because it knows that before kick-off.
- In 87 matches it was *less* fair. Nobody knows in advance who gets hurt, and sometimes the simple order happens to fit better.

`npm run compare` repeats this in about half a minute. A few matches are left out because nobody could keep goal at some point.

## How it plans

1. Fill every shift with a legal lineup.
2. While somebody has over a shift more than somebody else, pass a shift from one to the other. If they cannot swap directly, it goes through other players. When no such chain is left, no other plan is fairer.
3. Trade shifts between players, without changing anybody's total, as long as that saves substitutions.

The second step is the core. The tests compare it with **every possible plan** in 1,795 small matches, 1,022 of them after a player dropped out.

**When it cannot work, it says why.** Counting places turns "impossible" into something a coach can check:

> 30 minutes for everyone is out of reach: all 9 players together have 48 places of 5 minutes, and need 54.

> From minute 23 to 40, 5 players are there (Ana, Ben, Chloe, Elif, Finn), but 6 are needed.

## Choices and limits

- **Fair means equal minutes in total.** Somebody who comes late therefore plays more of what is left. A coach may prefer an equal share of the time somebody was there. That would be another rule.
- Time in goal counts like time on the field.
- The planner knows nothing about positions, skill or tiredness.
- The number of substitutions is low, but not proven to be the lowest.
- "Fairest" after an injury assumes that the other five stay on until the next regular change.
- Events count from the last full minute.
- The screen was tested in Chromium at 320, 360 and 1000 pixels, not on a real phone or at a real match.

## Tests

```console
$ npm test                                # planner
$ npx playwright install chromium-headless-shell
$ npm run test:screen                     # the page, at phone size
```

[`src/check.ts`](src/check.ts) checks each lineup and shares no code with the planner: six different players, all of them there, one keeper who can keep goal, no gap in the match. It passes for all 1,452 of 2,000 random matches with late arrivals and up to three injuries that can be played to the end. For the others the planner has to say why not. The screen tests cover an injury, undo, closing the page with the clock running, ending a match by mistake, a damaged save, too few players, one tap right after typing, the keyboard and the size of the buttons. All names are invented. MIT license.
