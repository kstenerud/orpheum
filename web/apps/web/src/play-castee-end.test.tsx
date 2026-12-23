// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, heldUpright } from "./test-castee.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";

/** The confirm open on the page, its question asked. */
function theQuestion(): HTMLElement {
  const asked = document.querySelector<HTMLElement>("dialog[open]");
  expect(asked).not.toBeNull();
  return asked!;
}

const ends = "POST /me/casts/9/end";

// The owner, 2026-12-23: "While casting, let's put a cast icon with a line through it, which brings
// up a requestor asking if they want to end the cast. Put this in the same place the fullscreen
// button would be in a local playback."
describe("the castee page's end of the cast, in full screen's place, asked first (D803)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  async function casting(heard: Heard[]): Promise<HTMLElement> {
    const answers = { [ends]: [200, { positionMs: 61_000, isPlaying: false }] } as const;
    const drawn = await castingRemote(answers, heard, { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    return drawn.mounted.container;
  }

  /** Presses end, keeps casting, then presses it again and ends the cast through the ending path. */
  async function keptThenEnded(end: HTMLElement | undefined, heard: Heard[]): Promise<void> {
    await click(end);
    const asked = theQuestion();
    expect(asked.textContent).toContain("End the cast?");
    expect(asked.textContent).toContain("Fire TV stops playing the film");
    await click(buttonWithText(asked, "Keep casting"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(heard.map((each) => each.methodAndPath)).not.toContain(ends);
    await click(end);
    await click(buttonWithText(theQuestion(), "End the cast"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === ends));
    expect(heard.filter((each) => each.methodAndPath === ends)).toHaveLength(1);
  }

  it("held upright, stands in ⤢'s cell of the pad's row, under forward 10 s, and ends the cast only from its confirm", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const heard: Heard[] = [];
    const page = await casting(heard);
    const row = page.querySelector<HTMLElement>(".phone-player__panel .remote-pad__menus");
    expect(row?.classList.contains("remote-pad__menus--split")).toBe(true);
    const cell = row!.querySelector<HTMLElement>(".remote-pad__end");
    const end = buttonNamed(cell!, "End the cast");
    expect(end).toBeDefined();
    expect(end!.querySelector("svg")).not.toBeNull();
    expect(buttonNamed(page, "Full screen")).toBeUndefined();
    await keptThenEnded(end, heard);
  });

  it("on a computer or a device on its side, stands where full screen stands in the overlay's row, after the line, and ends the cast only from its confirm", async () => {
    const heard: Heard[] = [];
    const page = await casting(heard);
    const trailing = page.querySelector<HTMLElement>(
      ".castee-play__stage > .player-overlay .player-controls__trailing",
    );
    const end = buttonNamed(trailing!, "End the cast");
    expect(end).toBeDefined();
    const line = trailing!.querySelector(".player-controls__divider");
    expect(line).not.toBeNull();
    expect(line!.compareDocumentPosition(end!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Last, as full screen is where the row has no sound of its own (the castee's is its 🔊 menu).
    expect(trailing!.lastElementChild).toBe(end);
    expect(buttonNamed(page, "Full screen")).toBeUndefined();
    await keptThenEnded(end, heard);
  });
});
