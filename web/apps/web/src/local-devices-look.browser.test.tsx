// SPDX-License-Identifier: MPL-2.0

/**
 * Local devices' rows as drawn (local-devices.css; plans/local-devices.md §10): darker than the sheet,
 * this device's darker still and its name strong; a pointer's hover and a television's focus fill
 * showing over both, the focused row's State in the text's colour.
 */

import "./tokens.css";
import "./base.css";
import "./local-devices.css";

import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { formAttribute, keepDeviceOnRoot } from "./device-on-root.ts";
import { computedAs } from "./test-parts.ts";

const drawn: HTMLElement[] = [];

afterEach(() => {
  for (const each of drawn.splice(0)) {
    each.remove();
  }
  keepDeviceOnRoot();
});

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

const colourOf = (token: string): string => computedAs("color", `var(${token})`);
const fillOf = (element: Element): string => getComputedStyle(element).backgroundColor;
const partOf = (row: Element, part: string): Element =>
  row.querySelector(`.local-devices__${part}`)!;

/** The row's fill once its easing (base.css's transition) has finished. */
async function settledFill(row: HTMLElement): Promise<string> {
  await Promise.all(row.getAnimations().map(async (easing) => await easing.finished));
  return fillOf(row);
}

it("draws each row darker than the sheet, and this device's darker still with its name strong", async () => {
  await page.viewport(1024, 768);
  keepDeviceOnRoot();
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

it("shows a pointer's hover on this device's row as on any", async () => {
  await page.viewport(1024, 768);
  keepDeviceOnRoot();
  const mine = pressableRow(true);
  await userEvent.hover(mine);
  await expect.poll(async () => await settledFill(mine)).toBe(colourOf("--color-border"));
  await userEvent.unhover(mine);
});

it("fills a television's focused row, this device's too, its State and › in the text's colour", async () => {
  await page.viewport(1024, 768);
  document.documentElement.setAttribute(formAttribute, "television");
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
  keepDeviceOnRoot();
  const search = searchButton();
  expect(fillOf(search)).toBe(colourOf("--color-surface"));
  await userEvent.hover(search);
  await expect.poll(async () => await settledFill(search)).toBe(colourOf("--color-border"));
  await userEvent.unhover(search);

  document.documentElement.setAttribute(formAttribute, "television");
  search.style.pointerEvents = "none";
  search.focus({ focusVisible: true });
  await expect.poll(() => search.matches(":focus-visible")).toBe(true);
  expect(await settledFill(search)).toBe(colourOf("--color-focus-fill"));
});
