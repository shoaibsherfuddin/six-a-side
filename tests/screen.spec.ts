import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const url = new URL("../dist/index.html", import.meta.url).href;

/** The pictures in the README. They are only taken again on request: PICTURES=1. */
async function picture(page: Page, name: string): Promise<void> {
  if (!process.env["PICTURES"]) return;
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: fileURLToPath(new URL(`../docs/${name}.png`, import.meta.url)) });
}

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  return errors;
}

async function example(page: Page): Promise<string[]> {
  const errors = await open(page);
  await page.getByRole("button", { name: "Try an example team" }).click();
  await page.getByRole("button", { name: "Make the plan" }).click();
  return errors;
}

async function forward(page: Page, minutes: number): Promise<void> {
  for (let i = 0; i < minutes; i++) await page.getByRole("button", { name: "1 minute forward" }).click();
}

const names = (page: Page, list: string) =>
  page.getByRole("list", { name: list }).getByRole("listitem").locator(".name").allTextContents();

test("shows who goes off and on next, and does it when the time comes", async ({ page }) => {
  const errors = await example(page);
  const next = page.getByRole("region", { name: "Next change" });
  await expect(next).toContainText("At 5:00");
  const off = await next.locator(".off .name").allTextContents();
  const on = await next.locator(".on .name").allTextContents();
  expect(off.length).toBeGreaterThan(0);
  expect(await names(page, "On the field")).toHaveLength(6);
  await forward(page, 5);
  const field = await names(page, "On the field");
  expect(field).toEqual(expect.arrayContaining(on));
  for (const name of off) expect(field).not.toContain(name);
  expect(errors).toEqual([]);
});

test("a hurt player is replaced at once, and undo brings them back", async ({ page }) => {
  await example(page);
  await forward(page, 17);
  const before = await names(page, "On the field");
  const hurt = before.at(-1)!;
  await page.getByRole("button", { name: `${hurt} is out` }).click();
  const now = page.getByRole("region", { name: "Change now" });
  await expect(now.locator(".off .name")).toHaveText(hurt);
  await expect(now, "without scrolling, whoever was tapped").toBeInViewport({ ratio: 1 });
  const after = await names(page, "On the field");
  expect(after).toHaveLength(6);
  expect(before.filter((name) => !after.includes(name))).toEqual([hurt]);
  await picture(page, "hurt");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await names(page, "On the field")).toEqual(before);
});

test("a match survives closing the page", async ({ page }) => {
  await example(page);
  await forward(page, 7);
  const field = await names(page, "On the field");
  await page.reload();
  await expect(page.getByRole("timer")).toHaveText("7:00");
  expect(await names(page, "On the field")).toEqual(field);
});

test("a damaged save starts fresh and says so", async ({ page }) => {
  await open(page);
  for (const bad of ["{", "null", '{"players":[{}]}', '{"screen":"match","players":[],"events":[]}']) {
    await page.evaluate((text) => localStorage.setItem("six-a-side", text), bad);
    await page.reload();
    await expect(page.getByRole("status")).toContainText("could not be read");
    await expect(page.getByRole("button", { name: "Try an example team" })).toBeVisible();
  }
});

test("too few players and no keeper are explained before kick-off", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Make the plan" }).click();
  await expect(page.getByRole("alert")).toContainText("0 players are there, but 6 are needed");
  await page.getByRole("button", { name: "Try an example team" }).click();
  const keepers = page.getByRole("checkbox", { checked: true });
  while ((await keepers.count()) > 0) await keepers.first().click();
  await page.getByRole("button", { name: "Make the plan" }).click();
  await expect(page.getByRole("alert")).toContainText("nobody who can keep goal");
});

test("a match that cannot go on says why, and offers undo", async ({ page }) => {
  await example(page);
  await forward(page, 3);
  for (const name of ["Chloe", "Dev", "Elif"]) {
    await page.getByRole("button", { name: `${name} is out` }).click();
  }
  await expect(page.getByRole("alert")).toContainText("5 players are there");
  await expect(page.getByRole("button", { name: "1 minute forward" })).toBeDisabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("somebody who comes earlier than expected can be put into the plan", async ({ page }) => {
  await example(page);
  await forward(page, 3);
  await page.getByRole("button", { name: "Ravi is here" }).click();
  await expect(page.getByRole("button", { name: "Ravi is out" })).toBeVisible();
});

test("the clock runs, pauses, and stops at the end", async ({ page }) => {
  await page.clock.install();
  await example(page);
  await page.getByRole("button", { name: "Start the clock" }).click();
  await page.clock.runFor(61_000);
  await expect(page.getByRole("timer")).toHaveText("1:01");
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.clock.runFor(10_000);
  await expect(page.getByRole("timer")).toHaveText("1:01");
  await forward(page, 39);
  await expect(page.getByText("Full time")).toBeVisible();
});

test("works with the keyboard and keeps the focus", async ({ page }) => {
  await example(page);
  const forwardButton = page.getByRole("button", { name: "1 minute forward" });
  await forwardButton.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("Enter");
  await expect(page.getByRole("timer")).toHaveText("6:00");
  await expect(forwardButton).toBeFocused();
});

test("names are shown as text, never run", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Try an example team" }).click();
  await page.getByRole("textbox", { name: "Name of player 1" }).fill("<img src=x onerror=alert(1)>");
  await page.getByRole("button", { name: "Make the plan" }).click();
  await expect(page.locator("img")).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const width of [320, 360, 1000]) {
  test(`fits a screen ${width} wide, with buttons big enough for a thumb`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await open(page);
    const check = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const button of await page.getByRole("button").all()) {
        const box = (await button.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
    };
    await check();
    await page.getByRole("button", { name: "Try an example team" }).click();
    await check();
    if (width === 360) await picture(page, "setup");
    await page.getByRole("button", { name: "Make the plan" }).click();
    await forward(page, 12);
    await check();
    if (width === 360) await picture(page, "match");
  });
}
