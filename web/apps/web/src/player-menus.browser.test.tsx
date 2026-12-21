// SPDX-License-Identifier: MPL-2.0

// The overlay's pop-ups laid out by a real browser (D408 §2): what they hold decides their size.

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { act, createRef, useMemo, useRef, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { startInput } from "./input-commands.ts";
import { IsAdminContext } from "./is-admin.ts";
import type { PlayerSound } from "./playback-target.ts";
import { PlayerMenus, PlayerMenusContext, type PlayerMenusWays } from "./player-menus.tsx";
import { forgetSoundOffsetSetInThisTab } from "./sound-delay.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import type { SubtitleTrack } from "./subtitle-choice.ts";
import type { AudioTrack } from "./audio-track.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** A film's sound at half, which the test never sets. */
const sound: PlayerSound = {
  volume: 0.5,
  isMuted: false,
  canSetVolume: true,
  setVolume: () => undefined,
  setMuted: () => undefined,
};

/** How far layout's rounding may put a box. */
const roundingPx = 1;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("the overlay's pop-ups, laid out by a real browser", () => {
  // The owner, 2026-11-02: "The volume control popup is far too wide."
  it("draws 🔈's pop-up as wide as its slider and mute, with no Close", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      withInputLayer(
        <div style={{ position: "fixed", right: "16px", bottom: "16px" }}>
          <PlayerMenus
            videoRef={createRef()}
            shown={["sound"]}
            sound={sound}
            onOpenChange={() => undefined}
          />
        </div>,
      ),
    );
    // Opened as the mouse that would press it comes to rest on it (R53); its mute is then laid over
    // the button, so a click after would press the mute. Forced, as popover.browser.test.tsx's:
    // once it opens under the mouse, the mute over the button fails the hover's check that nothing
    // covers its target, and the hover retries until it times out (Firefox, 2026-12-19).
    await userEvent.hover(page.getByRole("button", { name: "Volume" }), { force: true });
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    const popUp = document.querySelector("dialog");
    const controls = popUp?.querySelector(".player-controls__sound") ?? null;
    const [slider, mute] = [
      controls?.querySelector(".volume-range") ?? null,
      controls?.querySelector(":is(button, [role=button])") ?? null,
    ];
    expect(popUp?.querySelector(':is(button, [role=button])[aria-label="Close"]')).toBeNull();
    // The pop-up no wider than what it holds, and that no wider than the slider standing upright or
    // mute under it.
    expect(boxOf(popUp).width).toBeLessThanOrEqual(
      boxOf(controls).width + sidesOf(popUp, "border") + sidesOf(popUp, "padding") + roundingPx,
    );
    expect(boxOf(controls).width).toBeLessThanOrEqual(
      Math.max(
        boxOf(slider).width + sidesOf(slider, "margin"),
        boxOf(mute).width + sidesOf(mute, "margin"),
      ) +
        sidesOf(controls, "padding") +
        roundingPx,
    );
    // The slider upright, and a fingertip wide, as mute is: no wider than its button.
    expect(boxOf(slider).width).toBeLessThan(boxOf(slider).height);
    expect(boxOf(slider).width).toBeLessThanOrEqual(boxOf(mute).width + roundingPx);
  });

  // D407 §8: the timing's parts beside what they move, its label in line with the choices' text. The
  // timing is the Subtitles menu's, no longer ⁝'s (the owner, 2026-11-23).
  it("sets the Subtitles menu's timing in one row, its label in line with the choices' text", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      withInputLayer(
        <PlayerTracksContext value={subtitledTracks}>
          <PlayerMenusContext value={ways}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["subtitles"]}
              onOpenChange={() => undefined}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>,
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Audio & subtitles", exact: true }));
    const find = [...document.querySelectorAll("dialog .list-box__option")].find(
      (each) => each.textContent === "Find subtitles…",
    );
    const label = [...document.querySelectorAll("dialog .stepper__label")].find(
      (each) => each.textContent === "Subtitle timing",
    );
    const earlier = page.getByRole("button", { name: "Subtitles earlier" }).element();
    const later = page.getByRole("button", { name: "Subtitles later" }).element();
    const field = page.getByRole("textbox", { name: /^Subtitle timing, in seconds/u }).element();
    expect(find).toBeDefined();
    const choiceTextLeft = boxOf(find).left + sidesOf(find ?? null, "padding") / 2;
    expect(boxOf(label).left).toBeCloseTo(choiceTextLeft, 0);
    const middle = (box: DOMRect): number => box.top + box.height / 2;
    for (const part of [field, later]) {
      expect(middle(boxOf(part))).toBeCloseTo(middle(boxOf(earlier)), 0);
    }
    // In seconds, as the spec's Timing row shows it.
    expect((field as HTMLInputElement).value).toBe("0.0");
  });

  // The plan's "A video's own sound offset": ⁝'s Later was out of a remote's reach, three buttons
  // with no row; a stepper's row takes Left and Right along it (D538 §9). The timing is the
  // Subtitles menu's now (the owner, 2026-11-23).
  it("reaches the Subtitles menu's timing's Later by a remote's Right, and steps it by OK, at 360, 1280 and 1920 wide", async () => {
    const input = startInput({ goBack: () => false });
    try {
      for (const width of [360, 1280, 1920]) {
        await page.viewport(width, 800);
        mounted = await mount(withInputLayer(<LiveSubtitleOffset />));
        await userEvent.click(page.getByRole("button", { name: "Audio & subtitles", exact: true }));
        const field = page
          .getByRole("textbox", { name: /^Subtitle timing, in seconds/u })
          .element() as HTMLInputElement;
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
        await userEvent.keyboard("{ArrowRight}");
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Subtitles later");
        expect(document.activeElement?.matches(":focus-visible")).toBe(true);
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => field.value).toBe("+0.1");
        await expect
          .poll(() => document.querySelector("dialog .stepper__caption")?.textContent)
          .toBe("Subtitles show 0.1 s later");
        // The menu stays open for the next press, focus where it was.
        expect(document.querySelector("dialog[open]")).not.toBeNull();
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Subtitles later");
        // Down leaves the stepper's row for Reset, from its field and from its +, stepping nothing.
        const row = field.closest("fieldset");
        for (const from of [field, document.activeElement as HTMLElement]) {
          from.focus();
          await userEvent.keyboard("{ArrowDown}");
          expect(row?.contains(document.activeElement)).toBe(false);
          expect(document.activeElement?.textContent).toBe("Reset subtitle timing");
        }
        expect(field.value).toBe("+0.1");
        mounted.unmount();
        mounted = undefined;
      }
    } finally {
      input.stop();
    }
  });

  // The owner, 2026-11-22: a sound timing is a text label with the stepper right beside it, in the
  // menu's row itself (D538 §8), not a button that opens a pop-up; and, on the owner's TCL TV
  // (2026-11-06), its − and + stay where they are as it steps (D538 §9). The device's timing is This
  // device's page's now (R62), so ⚙ › Sound's This file, an admin's, is the row (D754 §3).
  it("is ⚙ › Sound's row This file, its label with the stepper beside it, which stays put as it steps", async () => {
    await page.viewport(960, 480);
    await openSound();
    const label = [...document.querySelectorAll("dialog span")].find(
      (each) => each.textContent === "This file",
    );
    const field = soundField();
    const earlier = page.getByRole("button", { name: "This file earlier" }).element();
    const middle = (box: DOMRect): number => box.top + box.height / 2;
    for (const part of [field, earlier]) {
      expect(middle(boxOf(part))).toBeCloseTo(middle(boxOf(label)), 0);
    }
    expect(boxOf(label).right).toBeLessThanOrEqual(boxOf(earlier).left + roundingPx);
    expect(boxOf(earlier).right).toBeLessThanOrEqual(boxOf(field).left + roundingPx);
    const before = boxOf(earlier);
    for (const press of [1, 2, 3]) {
      await userEvent.click(earlier);
      // Below zero with the minus sign, as the stepper shows it.
      await expect.poll(() => field.value).toBe(`−${String(press * 50)}`);
      expect(boxOf(earlier).top).toBeCloseTo(before.top, 0);
      expect(boxOf(earlier).left).toBeCloseTo(before.left, 0);
    }
    // With no server to keep it, the timing is said not kept, under the row: that moves the stepper
    // neither, the menu no wider for it.
    await expect
      .poll(() => document.querySelector("dialog")?.textContent.includes("timing was not kept"))
      .toBe(true);
    expect(boxOf(earlier).top).toBeCloseTo(before.top, 0);
    expect(boxOf(earlier).left).toBeCloseTo(before.left, 0);
    // Its caption spells the value out under the control, where it moves nothing in the row, and a
    // screen reader hears each value (D538 §9).
    const said = [...document.querySelectorAll("dialog output")].find((each) =>
      each.textContent.startsWith("Sound plays"),
    );
    expect(said?.textContent).toBe("Sound plays 150 ms earlier in this file");
    expect(boxOf(said).top).toBeGreaterThanOrEqual(boxOf(earlier).bottom);
  });

  it("reaches ⚙ › Sound's file timing by a remote: Left and Right from its field to − and +, OK steps, Up leaves its row (the owner, 2026-11-22)", async () => {
    await page.viewport(960, 480);
    const input = startInput({ goBack: () => false });
    try {
      await openSound();
      forgetSoundOffsetSetInThisTab();
      let field = soundField();
      const focusAtEnd = (): void => {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      };
      // In step again, drawn before the caret is put at the start, which a new value would move.
      await expect.poll(() => field.value).toBe("0");
      field.focus();
      field.setSelectionRange(0, 0);
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement?.getAttribute("aria-label")).toBe("This file earlier");
      await userEvent.keyboard("{ArrowRight}");
      focusAtEnd();
      await userEvent.keyboard("{ArrowRight}");
      expect(document.activeElement?.getAttribute("aria-label")).toBe("This file later");
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => field.value).toBe("50");
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement).toBe(field);
      // Past the row's end, Right closes the menu, as it does from any of its places.
      page.getByRole("button", { name: "This file later" }).element().focus();
      await userEvent.keyboard("{ArrowRight}");
      await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
      await soundOpened();
      field = soundField();
      const row = field.closest("fieldset");
      // This file is Sound's last row, so Up alone has a row to leave for, the boost's; Down leaving
      // a stepper's row is checked on the subtitles' timing, which has Reset under it.
      focusAtEnd();
      await userEvent.keyboard("{ArrowUp}");
      expect(drawnIn("dialog").contains(document.activeElement)).toBe(true);
      expect(row?.contains(document.activeElement)).toBe(false);
      page.getByRole("button", { name: "This file later" }).element().focus();
      await userEvent.keyboard("{ArrowUp}");
      expect(row?.contains(document.activeElement)).toBe(false);
      expect(field.value).toBe("50");
    } finally {
      input.stop();
    }
  });
});

// R53: on a computer the speaker is a button whose slider opens as a mouse rests on it.
describe("🔈 under a mouse (R53)", () => {
  /** Draws 🔈 at the window's bottom right, and a place far from it a mouse can go to. */
  async function speakerDrawn(): Promise<void> {
    await page.viewport(1280, 800);
    // The mouse taken far first, so a mouse left where 🔈 is drawn by an earlier case opens nothing.
    const far = <p style={{ position: "fixed", left: "16px", top: "16px" }}>far</p>;
    const before = await mount(withInputLayer(far));
    await userEvent.hover(page.getByText("far"));
    before.unmount();
    mounted = await mount(
      withInputLayer(
        <>
          {far}
          <div style={{ position: "fixed", right: "16px", bottom: "16px" }}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["sound"]}
              sound={sound}
              onOpenChange={() => undefined}
            />
          </div>
        </>,
      ),
    );
  }

  /** Whether 🔈's pop-up is open. */
  function isOpen(): boolean {
    return document.querySelector("dialog[open] .player-controls__sound") !== null;
  }

  /** A mouse moved to the window's top left corner, far from 🔈 and its pop-up. */
  function mouseMovedAway(): void {
    document.body.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerType: "mouse",
        clientX: 4,
        clientY: 4,
      }),
    );
  }

  it("opens its slider as a mouse rests on it, and closes it as the mouse leaves", async () => {
    await speakerDrawn();
    await userEvent.hover(page.getByRole("button", { name: "Volume" }));
    await expect.poll(isOpen).toBe(true);
    mouseMovedAway();
    await expect.poll(isOpen).toBe(false);
  });

  it("keeps its slider open once pressed, the mouse leaving", async () => {
    await speakerDrawn();
    await userEvent.hover(page.getByRole("button", { name: "Volume" }));
    await expect.poll(isOpen).toBe(true);
    // Dispatched on the button itself, as a press that lands before the pop-up is drawn over it, and
    // drawn before the mouse moves, as a hand's press and move are apart.
    act(() => {
      page
        .getByRole("button", { name: "Volume" })
        .element()
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    mouseMovedAway();
    // eslint-disable-next-line no-restricted-syntax -- proves the slider stays open: a frame for a close to land in
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(isOpen()).toBe(true);
  });

  it("opens nothing at a finger's touch resting on it", async () => {
    await speakerDrawn();
    page
      .getByRole("button", { name: "Volume" })
      .element()
      .dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "touch" }));
    // eslint-disable-next-line no-restricted-syntax -- proves nothing opens: a frame for an open to land in
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(isOpen()).toBe(false);
  });

  // The owner, 2026-12-19: 🔈 keeps opening under a resting mouse where a press or a tap opens it too.
  it("opens its slider at a finger's tap, which no resting opened first", async () => {
    await speakerDrawn();
    const button = page.getByRole("button", { name: "Volume" }).element();
    act(() => {
      button.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "touch" }),
      );
      button.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }),
      );
      button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" }));
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await expect.poll(isOpen).toBe(true);
  });
});

// The owner, 2026-11-04: Sound track and Subtitles are two menus, not one panel, "each opens on its current
// value, with at least one choice above it and one below it in view where there are any".
describe("Subtitles and Sound track, opened by a remote's OK", () => {
  /** Draws the two menus for a film of many tracks, the one named opener focused, and opens it. */
  async function openedByOk(opener: string, tracks: PlayerTracks): Promise<void> {
    await page.viewport(960, 480);
    mounted = await mount(
      withInputLayer(
        <div style={{ position: "fixed", right: "16px", bottom: "16px" }}>
          <PlayerTracksContext value={tracks}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["subtitles", "audio"]}
              onOpenChange={() => undefined}
            />
          </PlayerTracksContext>
        </div>,
      ),
    );
    const button = document.querySelector<HTMLElement>(`[aria-haspopup][aria-label^="${opener}"]`);
    button?.focus();
    expect(document.activeElement).toBe(button);
    // A remote's OK is Enter on the focused opener, whose click Firefox under load can drop
    // (idiosyncrasies.md); the click Enter makes on a button is what the test gives it.
    button?.click();
    await expect.poll(() => document.querySelector("dialog .list-box") !== null).toBe(true);
  }

  it("opens the Subtitles menu's Subtitles on its current choice, a choice above and below it in view", async () => {
    await openedByOk("Audio & subtitles", manyTracks({ subtitleKey: "s19", audioStreamId: 80 }));
    // The menu holds the tracks in its Subtitles submenu, beside the timing (the owner, 2026-11-23).
    const subtitles = [...document.querySelectorAll<HTMLElement>("dialog .list-box li")].find(
      (place) => place.textContent.startsWith("Subtitles") && place.querySelector("li") === null,
    );
    (subtitles?.querySelector<HTMLElement>('[role="button"], button') ?? subtitles)?.click();
    await expect.poll(() => document.activeElement?.textContent).toBe("English · Track 19");
    const shown = focusedAndNeighbours();
    expect(shown.text).toBe("English · Track 19");
    expect(shown.isCurrent).toBe(true);
    // The list is cut by the screen, so the test shows its scrolling, not a list wholly in view.
    expect(shown.isListCut).toBe(true);
    expect(shown.showsNeighbours).toBe(true);
  });

  // ui.md §10: a current choice has a ✓ as well as the accent, colour never alone.
  it("marks 💬's current subtitle, and it alone, with a ✓ at its row's end, in the accent, its row no taller for it", async () => {
    await openedByOk("Audio & subtitles", manyTracks({ subtitleKey: "s19", audioStreamId: 80 }));
    const subtitles = [...document.querySelectorAll<HTMLElement>("dialog .list-box li")].find(
      (place) => place.textContent.startsWith("Subtitles") && place.querySelector("li") === null,
    );
    (subtitles?.querySelector<HTMLElement>('[role="button"], button') ?? subtitles)?.click();
    await expect.poll(() => document.activeElement?.textContent).toBe("English · Track 19");
    const choices = [
      ...document.querySelectorAll<HTMLElement>(
        "dialog .list-box__submenu .list-box__option:not(.list-box__submenu-back)",
      ),
    ];
    const marked = choices.filter((option) =>
      getComputedStyle(option, "::after").content.includes("✓"),
    );
    expect(marked.map((option) => option.textContent)).toEqual(["English · Track 19"]);
    const [current] = marked;
    const other = choices.find((option) => option !== current);
    if (current === undefined || other === undefined) {
      throw new Error("no current and other choice");
    }
    const accent = document.createElement("span");
    accent.style.color = "var(--color-accent)";
    current.append(accent);
    expect(getComputedStyle(current).color).toBe(getComputedStyle(accent).color);
    accent.remove();
    expect(getComputedStyle(other).color).not.toBe(getComputedStyle(current).color);
    expect(Math.abs(boxOf(current).height - boxOf(other).height)).toBeLessThanOrEqual(roundingPx);
  });

  it("opens the Sound menu's Sound track on its current choice, a choice above and below it in view", async () => {
    await openedByOk(
      "Audio & subtitles",
      manyTracks({ subtitleKey: undefined, audioStreamId: 89 }),
    );
    const soundTrack = [...document.querySelectorAll<HTMLElement>("dialog .list-box li")].find(
      (place) => place.textContent.startsWith("Sound track") && place.querySelector("li") === null,
    );
    (soundTrack?.querySelector<HTMLElement>('[role="button"], button') ?? soundTrack)?.click();
    await expect.poll(() => document.activeElement?.textContent).toBe("English · Track 9");
    const shown = focusedAndNeighbours();
    expect(shown.text).toBe("English · Track 9");
    expect(shown.isCurrent).toBe(true);
    // The list is cut by the screen, so the test shows its scrolling, not a list wholly in view.
    expect(shown.isListCut).toBe(true);
    expect(shown.showsNeighbours).toBe(true);
  });
});

/**
 * The open list's focused choice: its text, whether it is marked current, whether the list is cut
 * by the screen, and whether the choices either side of it are wholly within the list's view.
 */
function focusedAndNeighbours(): {
  text: string | null | undefined;
  isCurrent: boolean;
  isListCut: boolean;
  showsNeighbours: boolean;
} {
  const focused = document.activeElement;
  const list = drawnIn("dialog .list-box");
  const place = focused?.closest("li");
  const view = boxOf(list);
  const isInView = (neighbour: Element | null | undefined): boolean =>
    boxOf(neighbour).top >= view.top - roundingPx &&
    boxOf(neighbour).bottom <= view.bottom + roundingPx;
  return {
    text: focused?.textContent,
    isCurrent: focused?.getAttribute("aria-current") === "true",
    isListCut: list.scrollHeight > list.clientHeight,
    showsNeighbours: isInView(place?.previousElementSibling) && isInView(place?.nextElementSibling),
  };
}

/** Audio and subtitle tracks enough to cut the lists, each English and titled "Track n". */
function manyTracks(chosen: {
  subtitleKey: string | undefined;
  audioStreamId: number;
}): PlayerTracks {
  const count = 30;
  const numbers = Array.from({ length: count }, (_, index) => index + 1);
  return {
    ...subtitledTracks,
    subtitles: {
      ...subtitledTracks.subtitles,
      tracks: numbers.map((n) => ({ ...subtitleTrack(n), containerTitle: `Track ${String(n)}` })),
      chosenTrackKey: chosen.subtitleKey,
    },
    audio: {
      tracks: numbers.map((n): AudioTrack => ({
        streamId: 80 + n,
        audioTrackIndex: n,
        language: "en",
        kind: "plain",
        containerTitle: `Track ${String(n)}`,
      })),
      chosenStreamId: chosen.audioStreamId,
      choose: () => undefined,
      problem: undefined,
    },
  };
}

/**
 * Draws ⚙ over the subtitled film's tracks, an admin's, so its Sound holds the file's timing (D754
 * §3) below the boost, and opens Sound (D538 §8, R61).
 */
async function openSound(): Promise<void> {
  mounted = await mount(
    withInputLayer(
      <IsAdminContext value>
        <PlayerTracksContext value={{ ...subtitledTracks, boost: boostOff }}>
          <PlayerMenusContext value={{ ...ways, fileSoundOffset: { soundOffsetMs: 0 } }}>
            <PlayerMenus videoRef={createRef()} shown={["more"]} onOpenChange={() => undefined} />
          </PlayerMenusContext>
        </PlayerTracksContext>
      </IsAdminContext>,
    ),
  );
  await soundOpened();
}

/** Opens ⚙, then its Sound. */
async function soundOpened(): Promise<void> {
  await userEvent.click(page.getByRole("button", { name: "Settings", exact: true }));
  const entry = [
    ...document.querySelectorAll<HTMLElement>("dialog[open] .list-box__submenu-entry"),
  ].find((each) => each.textContent.startsWith("Sound:"));
  if (entry === undefined) {
    throw new Error("no Sound in ⚙");
  }
  await userEvent.click(entry);
}

/** A dialogue boost that is off, so ⚙ › Sound has a row above its timing. */
const boostOff: PlayerTracks["boost"] = {
  isOn: false,
  switchTo: () => undefined,
  problem: undefined,
};

/** ⚙ › Sound's field of the file's sound timing. */
function soundField(): HTMLInputElement {
  const field = page
    .getByRole("textbox", { name: "This file, in ms: more is later, less is earlier" })
    .element();
  if (!(field instanceof HTMLInputElement)) {
    throw new Error("no sound timing field");
  }
  return field;
}

/** The first element the selector finds, or a failure where none is drawn. */
function drawnIn(selector: string): Element {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`nothing drawn matches ${selector}`);
  }
  return element;
}

/**
 * A film's tracks with two subtitle tracks, the first on, so 💬 holds their offset, drawn only while
 * a subtitle is on (R61); it chooses nothing.
 */
const subtitledTracks: PlayerTracks = {
  subtitles: {
    tracks: [subtitleTrack(5), subtitleTrack(7)],
    chosenTrackKey: "s5",
    choose: () => undefined,
    offsetMs: 0,
    shiftOffset: () => undefined,
    style: "automatic",
    chooseStyle: () => undefined,
    failure: undefined,
  },
  audio: { tracks: [], chosenStreamId: undefined, choose: () => undefined, problem: undefined },
  level: { levelling: { isMeasured: true, gainDb: -2 }, carriedGainDb: 0 },
  boost: undefined,
};

/** Subtitles over subtitled tracks whose offset moves as the person steps it, as the player's does. */
function LiveSubtitleOffset(): JSX.Element {
  const [offsetMs, setOffsetMs] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const tracks: PlayerTracks = useMemo(
    () => ({
      ...subtitledTracks,
      subtitles: {
        ...subtitledTracks.subtitles,
        offsetMs,
        shiftOffset: (stepMs) => {
          setOffsetMs((now) => now + stepMs);
        },
      },
    }),
    [offsetMs],
  );
  return (
    <PlayerTracksContext value={tracks}>
      <PlayerMenusContext value={ways}>
        <PlayerMenus videoRef={videoRef} shown={["subtitles"]} onOpenChange={() => undefined} />
      </PlayerMenusContext>
    </PlayerTracksContext>
  );
}

/** The page's ways for ⁝: a file, no sound timing kept. */
const ways: PlayerMenusWays = { fileId: 3, soundOffsetMs: 0, onSubtitleFetched: () => undefined };

/** An English subtitle track, its stream streamId. */
function subtitleTrack(streamId: number): SubtitleTrack {
  return {
    streamId,
    language: "en",
    isDefault: false,
    isForced: false,
    isHearingImpaired: false,
    assUrl: `/api/v1/bytes/media/sub/t/${String(streamId)}.ass`,
    vttUrl: `/api/v1/bytes/media/sub/t/${String(streamId)}.vtt`,
  };
}

/** An element's box, or a failure where it is not drawn. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

/** An element's border, padding or margin on its left and right together, in pixels. */
function sidesOf(element: Element | null, edge: "border" | "padding" | "margin"): number {
  if (element === null) {
    throw new Error("an element the test measures is not drawn");
  }
  const its = getComputedStyle(element);
  const sides = {
    border: [its.borderLeftWidth, its.borderRightWidth],
    padding: [its.paddingLeft, its.paddingRight],
    margin: [its.marginLeft, its.marginRight],
  } as const;
  const [left, right] = sides[edge];
  return Number.parseFloat(left) + Number.parseFloat(right);
}
