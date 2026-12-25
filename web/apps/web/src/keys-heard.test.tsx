// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ControllersSeen, KeysHeard } from "./keys-heard.tsx";
import { fire, keyEvent, mount, settleUntil, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;
const listeners: ((event: KeyboardEvent) => void)[] = [];

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  for (const listener of listeners.splice(0)) {
    document.removeEventListener("keydown", listener);
  }
});

/** The lines of the list, newest first. */
function lines(): string[] {
  return [...document.querySelectorAll(".keys-heard li")].map((line) => line.textContent);
}

/** Listens on the document as the app's keys layer does (input-commands.ts). */
function appListens(listener: (event: KeyboardEvent) => void): void {
  listeners.push(listener);
  document.addEventListener("keydown", listener);
}

describe("the Debug drawer's Keys heard (the owner, 2026-12-25)", () => {
  it("says no key is heard until one is", async () => {
    mounted = await mount(<KeysHeard />);
    expect(mounted.container.textContent).toContain("No key heard since this page opened.");
  });

  it("lists a key with its code and key code, left to the browser when the app does nothing", async () => {
    mounted = await mount(<KeysHeard />);
    await fire(
      document.body,
      keyEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true }),
    );
    await settleUntil(() => lines().length === 1);
    expect(lines()[0]).toContain("ArrowDown (ArrowDown, 40): left to the browser");
  });

  it("says the app acted on a key whose default it prevented", async () => {
    appListens((event) => {
      event.preventDefault();
    });
    mounted = await mount(<KeysHeard />);
    await fire(
      document.body,
      keyEvent("keydown", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      }),
    );
    await settleUntil(() => lines().length === 1);
    expect(lines()[0]).toContain("Enter (Enter, 13): the app acted");
  });

  it("says a key stopped on its way never reached the page's end", async () => {
    appListens((event) => {
      event.stopPropagation();
    });
    mounted = await mount(<KeysHeard />);
    await fire(
      document.body,
      keyEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }),
    );
    await settleUntil(() => lines().length === 1);
    expect(lines()[0]).toContain("stopped on its way");
  });

  it("keeps the latest eight, newest first", async () => {
    mounted = await mount(<KeysHeard />);
    for (const key of ["a", "b", "c", "d", "e", "f", "g", "h", "i"]) {
      await fire(
        document.body,
        keyEvent("keydown", { key, code: `Key${key.toUpperCase()}`, bubbles: true }),
      );
    }
    await settleUntil(() => lines()[0]?.startsWith("i ") === true);
    expect(lines().map((line) => line.charAt(0))).toEqual(["i", "h", "g", "f", "e", "d", "c", "b"]);
  });
});

/** A controller as a remote Chromium counts a joystick gives it: no mapping, buttons alone. */
interface FakeRemote {
  readonly index: number;
  readonly id: string;
  readonly mapping: string;
  readonly buttons: Pick<GamepadButton, "pressed">[];
  readonly axes: number[];
}

describe("the Debug drawer's Controllers seen (the owner, 2026-12-25)", () => {
  let pads: FakeRemote[] = [];
  beforeEach(() => {
    pads = [];
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => pads });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "getGamepads");
  });

  /** The text of the section's lines: the controllers, then their inputs. */
  function padLines(selector: string): string[] {
    return [...document.querySelectorAll(`${selector} li`)].map((line) => line.textContent);
  }

  it("says no controller is seen while the page's Gamepad API gives none", async () => {
    mounted = await mount(<ControllersSeen />);
    expect(mounted.container.textContent).toContain("No controller seen since this page opened.");
  });

  // TV Bro's Direct navigation on the TCL: the arrows never reached Keys heard, as Chromium hands a
  // page using the Gamepad API a joystick remote's arrows as its buttons.
  it("names a controller and lists its button presses, newest first", async () => {
    const remote: FakeRemote = {
      index: 0,
      id: "TV remote",
      mapping: "",
      buttons: Array.from({ length: 4 }, () => ({ pressed: false })),
      axes: [],
    };
    pads = [remote];
    mounted = await mount(<ControllersSeen />);
    await settleUntil(() => padLines(".controllers-seen").length === 1);
    expect(padLines(".controllers-seen")[0]).toBe(
      "Controller 0: TV remote; mapping none; 0 axes; holding nothing",
    );
    remote.buttons[2] = { pressed: true };
    await settleUntil(() => padLines(".controller-inputs-heard").length === 1);
    expect(padLines(".controllers-seen")[0]).toContain("holding 2");
    remote.buttons[2] = { pressed: false };
    remote.buttons[3] = { pressed: true };
    await settleUntil(() => padLines(".controller-inputs-heard").length === 2);
    expect(padLines(".controller-inputs-heard")).toEqual([
      "Controller 0: button 3",
      "Controller 0: button 2",
    ]);
  });
});
