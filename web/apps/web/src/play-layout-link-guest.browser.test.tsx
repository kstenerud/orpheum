// SPDX-License-Identifier: MPL-2.0

// D816: a guest by link's Play page on a computer fills the space above the bar as everyone's does
// (D774 §9), the picture edge to edge, no frame and no band. Before, their page stood outside the
// shell's frame, in the session's own column, the bar drawn apart beneath it, and play.css's rules
// for a computer's player, written for the frame, did not reach it.

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";

import { linkGuest, welcome } from "./test-group-guest.tsx";
import { mountApp, type Walking } from "./test-walk.tsx";

let walking: Walking | undefined;

afterEach(() => {
  walking?.unmount();
  walking = undefined;
  window.localStorage.clear();
});

/** What session 1 says as it plays film 5, the group's. */
const playing = { ...welcome, group: { state: "playing", positionMs: 0, rate: 1, fileId: 5 } };

/** The button whose words are text, once the page draws it. */
async function buttonSaying(text: string): Promise<HTMLButtonElement> {
  const found = (): HTMLButtonElement | undefined =>
    [...document.querySelectorAll("button")].find((each) => each.textContent === text);
  await expect.poll(() => found()).toBeDefined();
  return found()!;
}

/**
 * A guest by link alone on the Play page of the group's film at a computer's window size, tapped in,
 * once its load has failed and the page has heard it, the notes of the failure put away, as playing.
 */
async function aLinkGuestPlayingAt(width: number, height: number): Promise<HTMLElement> {
  await page.viewport(width, height);
  const { services, server } = linkGuest("/play/5");
  const mounted = await mountApp(services);
  walking = mounted;
  await expect.poll(() => server.openedCount()).toBeGreaterThan(0);
  await server.acceptEach();
  await server.say(playing);
  (await buttonSaying("Tap to continue")).click();
  await server.acceptEach();
  await server.say(playing);
  await expect.poll(() => mounted.isVideoFailureHeard()).toBe(true);
  const put = document.createElement("style");
  put.textContent = ".play > .status-line { display: none; }";
  document.head.append(put);
  onTestFinished(() => {
    put.remove();
  });
  const stage = document.querySelector<HTMLElement>(".film-player__stage");
  if (stage === null) {
    throw new Error("no stage drawn");
  }
  return stage;
}

/** Where the page draws part (a selector); it fails the test when there is none. */
function boxOf(part: string): DOMRect {
  const element = document.querySelector(part);
  if (element === null) {
    throw new Error(`no ${part}`);
  }
  return element.getBoundingClientRect();
}

describe("a guest by link's Play page on a computer (D816)", () => {
  it("fills the space above the bar with the picture, edge to edge, no frame and no band, as everyone's does", async () => {
    const stage = await aLinkGuestPlayingAt(1280, 800);
    const root = document.documentElement;
    await expect
      .poll(() => boxOf(".now-playing").top - stage.getBoundingClientRect().bottom)
      .toBe(0);
    const box = stage.getBoundingClientRect();
    expect(box.top).toBe(0);
    expect(box.left).toBe(0);
    expect(box.right).toBe(root.clientWidth);
    expect(boxOf(".now-playing").bottom).toBe(root.clientHeight);
    expect(boxOf("video").toJSON()).toEqual(box.toJSON());
    expect(getComputedStyle(document.querySelector("video")!).borderRadius).toBe("0px");
    expect(document.querySelector(".navigation")).toBeNull();
    expect(getComputedStyle(document.querySelector(".app-shell")!).backgroundColor).toBe(
      "rgb(0, 0, 0)",
    );
    expect(root.scrollHeight).toBe(root.clientHeight);
  });
});
