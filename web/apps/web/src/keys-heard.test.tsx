// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { KeysHeard } from "./keys-heard.tsx";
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
