// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { heldUpright } from "./test-castee.tsx";

import { openPlaybackSession } from "@orpheum/player";
import type { PlaybackDecision } from "@orpheum/sdk";

import { dataCapsKey } from "./data-cap.ts";
import { DebugToolsContext } from "./debug-tools.tsx";
import { OriginalTries, OriginalTriesContext } from "./original-waits.ts";
import { Play, PlayView } from "./play.tsx";
import { resumes } from "./router.ts";
import {
  fire,
  mount,
  playbackCauses,
  servedBy,
  settleAnswers,
  settleUntil,
  unanswered,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
});

const onLadder = {
  url: "/api/v1/bytes/media/chunks/t/master.m3u8",
  startAtBps: 1_896_000,
  qualityKbps: 1200,
  height: 480,
  isBelowTheLowest: false,
  isStartHeldByNodeSpeed: false,
  soundCarriedGainDb: 0,
  isReady: true,
  filmPictureKbps: 4000,
  linkSharePercent: 70,
  steadiness: 0,
};

/**
 * The Play page of a film on its ladder, its person's debug tools shown or not; given
 * isOriginalWaiting, the original its person chose waiting there for the link to carry it; given
 * isDirect, the film playing its own file in place of the ladder. What it asks for is heard.
 */
async function onItsLadder(
  showsDebugTools: boolean,
  heard: Heard[] = [],
  by: { readonly isOriginalWaiting?: boolean; readonly isDirect?: boolean } = {},
): Promise<Mounted> {
  return await mount(
    withServices(
      <DebugToolsContext value={{ isShown: showsDebugTools, onChanged: () => undefined }}>
        <Play fileId={2} start={resumes} />
      </DebugToolsContext>,
      servedBy(
        {
          "POST /playback": [[200, decisionOf(by)], unanswered],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/availability": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "POST /playback/t/report": [200, {}],
          "PUT /playback/t/wants": [204, null],
          "DELETE /playback/t": [204, null],
        },
        heard,
      ),
    ),
  );
}

/**
 * onItsLadder's page with the film's try at the original as tries stands (D501 §2): its view
 * mounted alone, on a session of its own, as the page cannot be given a try its film has not made.
 */
async function withTries(
  showsDebugTools: boolean,
  tries: OriginalTries,
  by: { readonly isOriginalWaiting?: boolean; readonly isDirect?: boolean } = {},
): Promise<Mounted> {
  const decision = decisionOf(by);
  const services = servedBy({
    "GET /files/2/waits": [200, {}],
    "GET /files/2/availability": [200, {}],
    "GET /files/2/up-next": [200, {}],
    "GET /files/2/trickplay": [404, {}],
    "POST /playback/t/report": [200, {}],
    "DELETE /playback/t": [204, null],
  });
  const session = openPlaybackSession({
    api: services.api,
    ask: { kind: "own", fileId: 2, cause: "playPage" },
    formats: services.playableFormats(),
    media: {},
    rules: {
      shouldReopenWhenGone: false,
      shouldSendInterest: false,
      shouldLetGoAtEnd: false,
      shouldReopenWhenCopyGivenUp: false,
      shouldReportUntilItsVideoGoes: false,
      shouldSeekToTheStart: false,
    },
    nowMs: () => 0,
    startAtMs: () => decision.resumePositionMs,
    asks: async () => await Promise.resolve(decision),
  });
  await settleUntil(() => session.state.phase === "playing");
  return await mount(
    withServices(
      <DebugToolsContext value={{ isShown: showsDebugTools, onChanged: () => undefined }}>
        <OriginalTriesContext value={tries}>
          <PlayView
            fileId={2}
            decision={decision}
            session={session}
            onDecideAgain={() => undefined}
          />
        </OriginalTriesContext>
      </DebugToolsContext>,
      services,
    ),
  );
}

/** The decision onItsLadder plays. */
function decisionOf(by: {
  readonly isOriginalWaiting?: boolean;
  readonly isDirect?: boolean;
}): PlaybackDecision {
  return directDecision({
    ...(by.isDirect === true ? {} : { onLadder }),
    ...(by.isOriginalWaiting === true ? { isOriginalWaitingForTheLink: true } : {}),
  });
}

describe("the original file, chosen over the ladder (web-client.md: playback is never a black box)", () => {
  it("is offered in ⁝ alone, never under the film even held upright, and asks how the film plays again when pressed (the owner, 2026-11-26: choices only in the menus)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const heard: Heard[] = [];
    mounted = await onItsLadder(true, heard);
    expect(mounted.container.textContent).not.toContain("Play the original file");
    const button = [
      ...(await qualityOpen(mounted)).querySelectorAll('button, [role="button"]'),
    ].find((each) => each.textContent === "Play the original file");
    expect(button).toBeDefined();
    await fire(button ?? null, new MouseEvent("click", { bubbles: true }));
    await settleAnswers();
    expect(playbackCauses(heard).slice(1)).toEqual(["originalChosen"]);
  });

  it("is not offered under the film on a device under a data cap, which plays a rung (D488)", async () => {
    window.localStorage.setItem(dataCapsKey, JSON.stringify({ unknown: 796 }));
    try {
      mounted = await onItsLadder(true);
      expect(mounted.container.textContent).not.toContain("Play the original file");
    } finally {
      window.localStorage.removeItem(dataCapsKey);
    }
  });

  it("is offered in ⁝ where the device's cap is at or above its file's rate (D491)", async () => {
    window.localStorage.setItem(dataCapsKey, JSON.stringify({ unknown: 2400 })); // the file's own
    try {
      mounted = await onItsLadder(true);
      // ⁝'s Quality, told the file's rate by the page.
      const inTheMenu = [
        ...(await qualityOpen(mounted)).querySelectorAll('button, [role="button"]'),
      ].map((each) => each.textContent);
      expect(inTheMenu).toContain("Play the original file");
    } finally {
      window.localStorage.removeItem(dataCapsKey);
    }
  });

  it("is a debug tool, offered only to a person who shows them (the owner, 2026-10-29)", async () => {
    mounted = await onItsLadder(false);
    expect(mounted.container.textContent).not.toContain("Play the original file");
  });

  it("is not offered for a film already playing its own file, which may play in the bare player", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [200, directDecision()],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    expect(mounted.container.textContent).not.toContain("Play the original file");
    const bare = [...mounted.container.querySelectorAll("button")].find(
      (each) => each.textContent === "Play in a bare player",
    );
    await fire(bare ?? null, new MouseEvent("click", { bubbles: true }));
    // The video alone, the browser's own controls, nothing over it (bare-player.tsx).
    const video = mounted.container.querySelector("video.bare-player");
    expect(video?.getAttribute("src")).toBe("/api/v1/bytes/media/direct/abc");
    expect(video?.hasAttribute("controls")).toBe(true);
    expect(mounted.container.querySelector(".film-player__stage")).toBeNull();
  });

  it("is the quality entry of the player's ⁝ (D418 §4)", async () => {
    const heard: Heard[] = [];
    mounted = await onItsLadder(true, heard);
    const original = [
      ...(await qualityOpen(mounted)).querySelectorAll('button, [role="button"]'),
    ].find((each) => each.textContent === "Play the original file");
    await fire(original ?? null, new MouseEvent("click", { bubbles: true }));
    await settleAnswers();
    expect(playbackCauses(heard).slice(1)).toEqual(["originalChosen"]);
  });
});

// The owner, 2026-11-15: the original chosen on a link too slow for it starts on a lower rung, and
// ⋯ says so.
describe("the original chosen, waiting on the ladder for a link short of it", () => {
  const waits = "Plays 480p until the link carries the original file"; // its rung (D501 §3)

  it("says so in ⁝, in place of offering it again", async () => {
    mounted = await onItsLadder(true, [], { isOriginalWaiting: true });
    const inTheMenu = await qualityOpen(mounted);
    expect(inTheMenu.querySelector(".list-box__note .play__original-waits")?.textContent).toBe(
      waits,
    );
    expect(inTheMenu.textContent).not.toContain("Play the original file");
  });

  it("is a debug tool, as the button it answers is", async () => {
    mounted = await onItsLadder(false, [], { isOriginalWaiting: true });
    expect(mounted.container.textContent).not.toContain(waits);
  });

  it("offers the original again in ⁝ once the playback's try at it failed (D501 §2)", async () => {
    const tries = new OriginalTries();
    tries.movedUp();
    tries.movedDown(); // within its two minutes
    mounted = await withTries(true, tries, { isOriginalWaiting: true });
    const inTheMenu = await qualityOpen(mounted);
    expect(inTheMenu.textContent).not.toContain(waits);
    expect(inTheMenu.textContent).toContain("Play the original file");
  });
});

// D501 §3: once moved up, ⋯ says the film plays the original.
describe("the original moved up to once the link carried it", () => {
  const movedTo = "Plays the original file, which the link now carries";

  it("says so in ⁝, a debug tool as the word that it waited is", async () => {
    const tries = new OriginalTries();
    tries.movedUp();
    mounted = await withTries(true, tries, { isDirect: true });
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(
      menuOpen(mounted).querySelector(".list-box__note .play__original-moved-to")?.textContent,
    ).toBe(movedTo);
    mounted.unmount();
    mounted = await withTries(false, tries, { isDirect: true });
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(menuOpen(mounted).textContent).not.toContain(movedTo);
  });

  it("says nothing of it for a film playing its own file as chosen, or once moved down from it", async () => {
    const tries = new OriginalTries();
    mounted = await withTries(true, tries, { isDirect: true });
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(menuOpen(mounted).textContent).not.toContain(movedTo);
    mounted.unmount();
    tries.movedUp();
    tries.movedDown();
    mounted = await withTries(true, tries, { isDirect: true });
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(menuOpen(mounted).textContent).not.toContain(movedTo);
  });
});

describe("the player's How it plays (D444)", () => {
  it("says in ⁝ that a film on its ladder plays converted, from this page's own player", async () => {
    mounted = await onItsLadder(false);
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(menuOpen(mounted).querySelector(".how-it-plays")?.textContent).toMatch(
      /^Playing: Converted/u,
    );
  });
});

/** The player's ⁝ (player-menus.tsx). */
function moreButton(on: Mounted): Element | null {
  return on.container.querySelector('[aria-haspopup][aria-label="Settings"]');
}

/** ⁝ opened over the film, and its Quality, where the original is chosen (D538 §10). */
async function qualityOpen(on: Mounted): Promise<Element> {
  await fire(moreButton(on), new MouseEvent("click", { bubbles: true }));
  const quality = [...menuOpen(on).querySelectorAll('[role="button"], button')].find((each) =>
    each.textContent.startsWith("Quality"),
  );
  await fire(quality, new MouseEvent("click", { bubbles: true }));
  return menuOpen(on);
}

/** The menu or dialog open over the film. */
function menuOpen(on: Mounted): Element {
  const open = on.container.querySelector("dialog[open]");
  if (open === null) {
    throw new Error("nothing open over the film");
  }
  return open;
}

// Item 9 of ui-audit-2026-11-04.md: the notes under the film, hidden once it fills the window
// (D418 §1), are ⁝'s For testers, still kept as it plays, nothing removed for testers.
describe("the player's For testers", () => {
  const quality = "Starting at 480p";

  it("keeps the notes the film hides out of view until ⁝'s For testers shows them, and again after", async () => {
    mounted = await onItsLadder(true);
    const note = (): Element | undefined =>
      [...mounted!.container.querySelectorAll(".for-testers p")].find((each) =>
        each.textContent.startsWith(quality),
      );
    expect(note()?.closest("[hidden]")).not.toBeNull();
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    const entry = [...menuOpen(mounted).querySelectorAll(".list-box__option")].find(
      (each) => each.textContent === "For testers",
    );
    await fire(entry ?? null, new MouseEvent("click", { bubbles: true }));
    const dialog = menuOpen(mounted);
    expect(dialog.getAttribute("aria-label") ?? dialog.textContent).toContain("For testers");
    expect(note()?.closest("dialog")).toBe(dialog);
    expect(note()?.closest("[hidden]")).toBeNull();
    // Its tools too: the debug link's, kept beside the notes (play.tsx's UnderThePlayer).
    expect(dialog.querySelector(".for-testers")?.childElementCount).toBeGreaterThan(1);
    // Done is a button by role (DialogClose; the owner, 2026-12-13).
    const close = [...dialog.querySelectorAll("button, [role=button]")].find(
      (each) => each.textContent === "Done",
    );
    await fire(close ?? null, new MouseEvent("click", { bubbles: true }));
    expect(mounted.container.querySelector("dialog[open]")).toBeNull();
    expect(note()?.closest("[hidden]")).not.toBeNull();
  });
});
