// SPDX-License-Identifier: MPL-2.0

/**
 * Local devices' rows as drawn (local-devices.css; plans/local-devices.md §10): darker than the sheet,
 * this device's darker still and its name strong; a pointer's hover and a television's focus fill
 * showing over both, the focused row's State in the text's colour.
 */

import "./tokens.css";
import "./base.css";
import "./local-devices.css";

import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { keepLayoutOnRoot } from "./layout-decision.ts";
import { computedAs } from "./test-parts.ts";
import { animationsSettled } from "./test-at-rest";

const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

const drawn: HTMLElement[] = [];

afterEach(() => {
  for (const each of drawn.splice(0)) {
    each.remove();
  }
  vi.restoreAllMocks();
  keepLayoutOnRoot();
});

/**
 * The browser named a television, the root's form written from it: the root is written again as the
 * device changes and at each focusout (layout-decision.ts), so a form set on it by hand is lost at
 * the first move of focus.
 */
function onATelevision(): void {
  vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
  keepLayoutOnRoot();
}

/** A pressable row as local-devices-list.tsx draws one, this device's where isThisDevice. */
function pressableRow(isThisDevice: boolean): HTMLButtonElement {
  const row = document.createElement("button");
  row.type = "button";
  row.className = isThisDevice
    ? "local-devices__row local-devices__row--this-device"
    : "local-devices__row";
  row.innerHTML =
    '<span class="local-devices__words"><span class="local-devices__name">Name</span>' +
    '<span class="local-devices__state">Idle</span></span><span class="local-devices__more">›</span>';
  const sheet = document.createElement("div");
  sheet.style.background = "var(--color-surface-raised)";
  sheet.append(row);
  document.body.append(sheet);
  drawn.push(sheet);
  return row;
}

/** Find Chromecast… as local-devices-list.tsx draws it, in its place on the sheet. */
function searchButton(): HTMLButtonElement {
  const search = document.createElement("div");
  search.className = "local-devices__search";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Find Chromecast…";
  search.append(button);
  const sheet = document.createElement("div");
  sheet.style.background = "var(--color-surface-raised)";
  sheet.append(search);
  document.body.append(sheet);
  drawn.push(sheet);
  return button;
}

/** A details card as local-device-details.tsx draws one, a button in it; this device's where isThisDevice. */
function detailsCard(isThisDevice: boolean): HTMLElement {
  const card = document.createElement("section");
  card.className = isThisDevice
    ? "local-details__card local-details__card--this-device"
    : "local-details__card";
  card.innerHTML =
    '<div class="local-details__head"><span class="local-devices__picture"></span>' +
    '<div class="local-devices__words"><h2><span class="local-devices__name">Name</span></h2>' +
    '<span class="local-devices__state">Idle</span></div></div>' +
    '<ul class="local-details__buttons"><li><button type="button" class="local-details__button">' +
    '<span class="local-details__label">Move here</span>' +
    '<span class="local-details__line">Stops there.</span></button></li></ul>';
  const sheet = document.createElement("div");
  sheet.style.background = "var(--color-surface-raised)";
  sheet.append(card);
  document.body.append(sheet);
  drawn.push(sheet);
  return card;
}

const colourOf = (token: string): string => computedAs("color", `var(${token})`);
const fillOf = (element: Element): string => getComputedStyle(element).backgroundColor;
const partOf = (row: Element, part: string): Element =>
  row.querySelector(`.local-devices__${part}`)!;

/** The row's fill once its easing (base.css's transition) has finished. */
async function settledFill(row: HTMLElement): Promise<string> {
  await animationsSettled(row);
  return fillOf(row);
}

it("draws each row darker than the sheet, and this device's darker still with its name strong", async () => {
  await page.viewport(1024, 768);
  keepLayoutOnRoot();
  const other = pressableRow(false);
  const mine = pressableRow(true);
  expect([fillOf(other), fillOf(mine)]).toEqual([
    colourOf("--color-surface"),
    colourOf("--color-background"),
  ]);
  const weightOf = (row: Element): string => getComputedStyle(partOf(row, "name")).fontWeight;
  expect([weightOf(other), weightOf(mine)]).toEqual([
    getComputedStyle(other).fontWeight,
    computedAs("font-weight", "var(--font-weight-strong)"),
  ]);
  expect(weightOf(other)).not.toBe(weightOf(mine));
});

it("edges each pressable row in the control's edge colour, its only boundary (D890 §2)", async () => {
  await page.viewport(1024, 768);
  keepLayoutOnRoot();
  const edgeOf = (row: Element): string => getComputedStyle(row).borderTopColor;
  expect([edgeOf(pressableRow(false)), edgeOf(pressableRow(true))]).toEqual([
    colourOf("--color-control-edge"),
    colourOf("--color-control-edge"),
  ]);
});

it("shows a pointer's hover on this device's row as on any", async () => {
  await page.viewport(1024, 768);
  keepLayoutOnRoot();
  const mine = pressableRow(true);
  await userEvent.hover(mine);
  await expect.poll(async () => await settledFill(mine)).toBe(colourOf("--color-border"));
  await userEvent.unhover(mine);
});

it("fills a television's focused row, this device's too, its State and › in the text's colour", async () => {
  await page.viewport(1024, 768);
  onATelevision();
  for (const row of [pressableRow(false), pressableRow(true)]) {
    // Out of the pointer's reach, so a pointer resting where it lands cannot :hover it.
    row.style.pointerEvents = "none";
    row.focus({ focusVisible: true });
    await expect.poll(() => row.matches(":focus-visible")).toBe(true);
    expect(await settledFill(row)).toBe(colourOf("--color-focus-fill"));
    expect(getComputedStyle(row).outlineStyle).not.toBe("none");
    expect([
      getComputedStyle(partOf(row, "state")).color,
      getComputedStyle(partOf(row, "more")).color,
    ]).toEqual([colourOf("--color-text"), colourOf("--color-text")]);
  }
});

it("draws the search buttons on the rows' ground, hovered and a television's focus filled as any", async () => {
  await page.viewport(1024, 768);
  keepLayoutOnRoot();
  const search = searchButton();
  expect(fillOf(search)).toBe(colourOf("--color-surface"));
  await userEvent.hover(search);
  await expect.poll(async () => await settledFill(search)).toBe(colourOf("--color-border"));
  await userEvent.unhover(search);

  onATelevision();
  search.style.pointerEvents = "none";
  search.focus({ focusVisible: true });
  await expect.poll(() => search.matches(":focus-visible")).toBe(true);
  expect(await settledFill(search)).toBe(colourOf("--color-focus-fill"));
});

it("draws details' cards on the rows' grounds, their buttons edged and raised, a line lighter than its label", async () => {
  await page.viewport(1024, 768);
  keepLayoutOnRoot();
  const other = detailsCard(false);
  const mine = detailsCard(true);
  expect([fillOf(other), fillOf(mine)]).toEqual([
    colourOf("--color-surface"),
    colourOf("--color-background"),
  ]);
  expect(getComputedStyle(other).borderTopColor).toBe(colourOf("--color-border"));
  const button = other.querySelector<HTMLElement>(".local-details__button")!;
  expect(fillOf(button)).toBe(colourOf("--color-surface-raised"));
  expect(getComputedStyle(button).borderTopColor).toBe(colourOf("--color-control-edge"));
  const weight = (part: string): number =>
    Number(getComputedStyle(button.querySelector(`.local-details__${part}`)!).fontWeight);
  expect([weight("label"), weight("line")]).toEqual([
    Number(computedAs("font-weight", "var(--font-weight-strong)")),
    400,
  ]);
  await userEvent.hover(button);
  await expect.poll(async () => await settledFill(button)).toBe(colourOf("--color-border"));
  await userEvent.unhover(button);
});

it("fills a television's focused details button in either card, its line in the text's colour", async () => {
  await page.viewport(1024, 768);
  onATelevision();
  for (const card of [detailsCard(false), detailsCard(true)]) {
    const button = card.querySelector<HTMLElement>(".local-details__button")!;
    button.style.pointerEvents = "none";
    button.focus({ focusVisible: true });
    await expect.poll(() => button.matches(":focus-visible")).toBe(true);
    expect(await settledFill(button)).toBe(colourOf("--color-focus-fill"));
    expect(getComputedStyle(button).outlineStyle).not.toBe("none");
    const line = button.querySelector(".local-details__line")!;
    expect(getComputedStyle(line).color).toBe(colourOf("--color-text"));
  }
});
