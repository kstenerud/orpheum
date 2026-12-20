// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { heldUpright } from "./test-castee.tsx";

import { openPlaybackSession, tellOfferedRungs } from "@orpheum/player";
import { act } from "react";
import type { PlaybackDecision } from "@orpheum/sdk/playback-request";

import { dataCapsKey } from "./data-cap.ts";
import { DebugToolsContext } from "./debug-tools.tsx";
import { OriginalTries, OriginalTriesContext } from "./original-waits.ts";
import { Play, PlayView } from "./play.tsx";
import { resumes } from "./router.ts";
import {
  debugPanelIf,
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
/** The Debug drawer's panel of the page last drawn, where its person shows debug tools (R72). */
let drawer: HTMLElement | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  drawer = undefined;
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
  drawer = debugPanelIf(showsDebugTools);
  return await mount(
    withServices(
      <DebugToolsContext value={drawer}>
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
  drawer = debugPanelIf(showsDebugTools);
  return await mount(
    withServices(
      <DebugToolsContext value={drawer}>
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
  it("is offered in the Debug drawer alone, never under the film even held upright, nor in ⁝, and asks how the film plays again when pressed (R72)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const heard: Heard[] = [];
    mounted = await onItsLadder(true, heard);
    expect(mounted.container.textContent).not.toContain("Play the original file");
    const button = inTheDrawer("Play the original file");
    expect(button).toBeDefined();
    await fire(button, new MouseEvent("click", { bubbles: true }));
    await settleAnswers();
    expect(playbackCauses(heard).slice(1)).toEqual(["originalChosen"]);
  });

  it("is not offered under the film on a device under a data cap, which plays a rung (D488)", async () => {
    window.localStorage.setItem(dataCapsKey, JSON.stringify({ unknown: 796 }));
    try {
      mounted = await onItsLadder(true);
      expect(mounted.container.textContent).not.toContain("Play the original file");
      expect(inTheDrawer("Play the original file")).toBeUndefined();
    } finally {
      window.localStorage.removeItem(dataCapsKey);
    }
  });

  it("is offered in the Debug drawer where the device's cap is at or above its file's rate (D491)", async () => {
    window.localStorage.setItem(dataCapsKey, JSON.stringify({ unknown: 2400 })); // the file's own
    try {
      mounted = await onItsLadder(true);
      // The drawer's, told the file's rate by the page.
      expect(inTheDrawer("Play the original file")).toBeDefined();
    } finally {
      window.localStorage.removeItem(dataCapsKey);
    }
  });

  it("is a debug tool, offered only to a person who shows them (the owner, 2026-10-29)", async () => {
    mounted = await onItsLadder(false);
    expect(document.body.textContent).not.toContain("Play the original file");
  });

  it("is not offered for a film already playing its own file, which may play in the bare player", async () => {
    drawer = debugPanelIf(true);
    mounted = await mount(
      withServices(
        <DebugToolsContext value={drawer}>
          <Play fileId={2} start={resumes} />
        </DebugToolsContext>,
        servedBy({
          "POST /playback": [200, directDecision()],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    expect(document.body.textContent).not.toContain("Play the original file");
    // The bare player is a debug tool, in the drawer (R72; D754 §7).
    expect(mounted.container.textContent).not.toContain("Play in a bare player");
    await fire(inTheDrawer("Play in a bare player"), new MouseEvent("click", { bubbles: true }));
    // The video alone, the browser's own controls, nothing over it (bare-player.tsx).
    const video = mounted.container.querySelector("video.bare-player");
    expect(video?.getAttribute("src")).toBe("/api/v1/bytes/media/direct/abc");
    expect(video?.hasAttribute("controls")).toBe(true);
    expect(mounted.container.querySelector(".film-player__stage")).toBeNull();
  });
});

// The owner, 2026-11-15: the original chosen on a link too slow for it starts on a lower rung, and
// ⋯ says so.
describe("the original chosen, waiting on the ladder for a link short of it", () => {
  const waits = "Plays 480p until the link carries the original file"; // its rung (D501 §3)

  it("says so in the Debug drawer, in place of offering it again", async () => {
    mounted = await onItsLadder(true, [], { isOriginalWaiting: true });
    expect(drawer?.querySelector(".play__original-waits")?.textContent).toBe(waits);
    expect(drawer?.textContent).not.toContain("Play the original file");
  });

  it("is a debug tool, as the button it answers is", async () => {
    mounted = await onItsLadder(false, [], { isOriginalWaiting: true });
    expect(document.body.textContent).not.toContain(waits);
  });

  it("offers the original again in the Debug drawer once the playback's try at it failed (D501 §2)", async () => {
    const tries = new OriginalTries();
    tries.movedUp();
    tries.movedDown(); // within its two minutes
    mounted = await withTries(true, tries, { isOriginalWaiting: true });
    expect(drawer?.textContent).not.toContain(waits);
    expect(inTheDrawer("Play the original file")).toBeDefined();
  });
});

// D501 §3: once moved up, ⋯ says the film plays the original.
describe("the original moved up to once the link carried it", () => {
  const movedTo = "Plays the original file, which the link now carries";

  it("says so in the Debug drawer, a debug tool as the word that it waited is", async () => {
    const tries = new OriginalTries();
    tries.movedUp();
    mounted = await withTries(true, tries, { isDirect: true });
    expect(drawer?.querySelector(".play__original-moved-to")?.textContent).toBe(movedTo);
    mounted.unmount();
    mounted = await withTries(false, tries, { isDirect: true });
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(document.body.textContent).not.toContain(movedTo);
  });

  it("says nothing of it for a film playing its own file as chosen, or once moved down from it", async () => {
    const tries = new OriginalTries();
    mounted = await withTries(true, tries, { isDirect: true });
    expect(drawer?.textContent).not.toContain(movedTo);
    mounted.unmount();
    tries.movedUp();
    tries.movedDown();
    mounted = await withTries(true, tries, { isDirect: true });
    expect(drawer?.textContent).not.toContain(movedTo);
  });
});

describe("the player's How it plays (D444)", () => {
  it("says in the Debug drawer that a film on its ladder plays converted, from this page's own player, and nowhere to a person without debug tools (R72)", async () => {
    mounted = await onItsLadder(true);
    expect(drawer?.querySelector(".how-it-plays")?.textContent).toMatch(/^Playing: Converted/u);
    mounted.unmount();
    mounted = await onItsLadder(false);
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".how-it-plays")).toBeNull();
  });
});

// R63: Quality's row says what plays, its height the one the film's quality line names.
describe("⚙'s Quality row on the Play page", () => {
  it("names the height the film's ladder plays at", async () => {
    mounted = await onItsLadder(false);
    rungsToldTo(mounted);
    await fire(moreButton(mounted), new MouseEvent("click", { bubbles: true }));
    const row = [...menuOpen(mounted).querySelectorAll(".list-box__submenu-entry")].find((each) =>
      each.textContent.startsWith("Quality"),
    );
    expect(row?.textContent).toBe("Quality: Automatic · 480p›");
  });
});

/** Tells the page's video the rungs its ladder offers, as hls.js does once it reads the playlist. */
function rungsToldTo(on: Mounted): void {
  const video = on.container.querySelector("video");
  if (video === null) {
    throw new Error("no video on the page");
  }
  let parsed: (() => void) | undefined = undefined;
  tellOfferedRungs(
    {
      levels: [400, 1200].map((kbps) => ({
        bitrate: kbps * 1500,
        averageBitrate: (kbps + 96) * 1000,
        uri: `q${String(kbps)}k/stream.m3u8`,
      })),
      on: (_, listener) => {
        parsed = listener;
      },
    },
    video,
  );
  act(() => {
    parsed?.();
  });
}

/** The button named text in the Debug drawer of the page last drawn, if there. */
function inTheDrawer(text: string): Element | undefined {
  return [...(drawer?.querySelectorAll('button, [role="button"]') ?? [])].find(
    (each) => each.textContent === text,
  );
}

/** The player's ⁝ (player-menus.tsx). */
function moreButton(on: Mounted): Element | null {
  return on.container.querySelector('[aria-haspopup][aria-label="Settings"]');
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
    // Its notes, every one kept (the frame timing's beside the start's).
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
