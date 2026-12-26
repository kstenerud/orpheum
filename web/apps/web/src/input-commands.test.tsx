// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { moveFocus } from "./focus-navigation.ts";
import type { Command } from "./input-buttons.ts";
import {
  hearMediaSeeks,
  mediaRepeatWithinMs,
  onCommand,
  onCommandRelease,
  startInput,
  type CommandDetail,
  type CommandHold,
  type CommandSource,
  type Input,
} from "./input-commands.ts";
import { hearMediaPlayPause } from "./player-commands.ts";
import { keyEvent, type KeyEventInit } from "./test-dom.tsx";

/** A page of a banner with a link, and a main content of three buttons, and a field outside it. */
function pageOfButtons(): { readonly main: HTMLElement; readonly field: HTMLInputElement } {
  const banner = document.createElement("header");
  const home = document.createElement("a");
  home.href = "/";
  home.textContent = "home";
  banner.append(home);
  const main = document.createElement("main");
  for (const name of ["first", "second", "third"]) {
    const button = document.createElement("button");
    button.textContent = name;
    main.append(button);
  }
  const field = document.createElement("input");
  document.body.append(banner, main, field);
  return { main, field };
}

/** Presses key on whatever has focus, as a remote's press reaches the page. */
function press(key: string, keyCode = 0): KeyboardEvent {
  const event = keyEvent("keydown", { key, keyCode, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

/** What a test reads of the input layer's ways: the Backs it went. */
interface Ways {
  readonly backs: number[];
}

/** The input layer running, with the Backs it went counted. */
function started(): { readonly input: Input; readonly ways: Ways } {
  const ways: Ways = { backs: [] };
  const input = startInput({
    goBack: () => {
      ways.backs.push(ways.backs.length + 1);
      return true;
    },
  });
  return { input, ways };
}

describe("the input layer", () => {
  let running: ReturnType<typeof started> | undefined;
  beforeEach(() => {
    running = started();
  });
  afterEach(() => {
    running?.input.stop();
    running = undefined;
    document.body.replaceChildren();
  });

  it("focuses the main content's first control on the first arrow, not the banner's", () => {
    pageOfButtons();
    const event = press("ArrowDown");
    expect(document.activeElement?.textContent).toBe("first");
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves an arrow inside a text field's value to the field", () => {
    const { field } = pageOfButtons();
    field.value = "abc";
    field.focus();
    field.setSelectionRange(1, 1);
    const event = press("ArrowLeft");
    expect(document.activeElement).toBe(field);
    expect(event.defaultPrevented).toBe(false);
  });

  // Silk's own spatial navigation, given an arrow the layer found nowhere to go by, laid out every
  // poster of a long list: 12.7 s (the owner, 2026-12-13; idiosyncrasies.md).
  it("keeps an arrow that finds nowhere to go from a television's browser, and leaves it to another's", () => {
    const lone = document.createElement("button");
    lone.textContent = "alone";
    document.body.append(lone);
    lone.focus();
    const elsewhere = press("ArrowUp");
    expect(document.activeElement).toBe(lone);
    expect(elsewhere.defaultPrevented).toBe(false);
    const agent = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue(
        "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36",
      );
    try {
      for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
        const onTelevision = press(key);
        expect(document.activeElement, key).toBe(lone);
        expect(onTelevision.defaultPrevented, key).toBe(true);
      }
    } finally {
      agent.mockRestore();
    }
  });

  // On a Mac, a window put in its own full screen left it at an Esc the home page found no Back for
  // (the owner's walk of VQ577, 2026-12-26; D865).
  it("keeps an Escape that finds no Back from the browser where the window fills the screen, and leaves it to one that does not", () => {
    running?.input.stop();
    running = undefined;
    const input = startInput({ goBack: () => false });
    try {
      const inAWindow = press("Escape", 27);
      expect(inAWindow.defaultPrevented).toBe(false);
      // Released, so the next Escape is a press of its own and not the held key's repeat, which the
      // layer keeps from the browser wherever the window is.
      document.body.dispatchEvent(keyEvent("keyup", { key: "Escape", keyCode: 27, bubbles: true }));
      const realMatchMedia = window.matchMedia.bind(window);
      // "all" matches everywhere: the display mode's query answered as a full-screen browser does.
      const media = vi
        .spyOn(window, "matchMedia")
        .mockImplementation((query) =>
          realMatchMedia(query === "(display-mode: fullscreen)" ? "all" : query),
        );
      try {
        expect(press("Escape", 27).defaultPrevented).toBe(true);
      } finally {
        media.mockRestore();
      }
    } finally {
      input.stop();
    }
  });

  it("never leaves Down to a range with nothing below it, which would step its value back (the Fire TV's scrub bar, 2026-10-29)", () => {
    const scrub = document.createElement("input");
    scrub.type = "range";
    document.body.append(scrub);
    scrub.focus();
    const event = press("ArrowDown");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(scrub);
  });

  it("leaves an arrow to a text field while it composes, even at the value's end", () => {
    const { main } = pageOfButtons();
    const field = document.createElement("input");
    main.append(field);
    field.focus();
    const composing = keyEvent("keydown", {
      key: "ArrowLeft",
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    field.dispatchEvent(composing);
    expect(composing.defaultPrevented).toBe(false);
    expect(press("ArrowLeft").defaultPrevented).toBe(true);
  });

  it("hears no arrow once stopped", () => {
    pageOfButtons();
    running?.input.stop();
    press("ArrowDown");
    expect(document.activeElement).toBe(document.body);
  });

  it("offers a command to what has focus first, and does nothing more with one it answered", () => {
    const { main } = pageOfButtons();
    const heard: CommandDetail[] = [];
    const stop = onCommand(main, (detail, event) => {
      heard.push(detail);
      event.preventDefault();
    });
    try {
      main.querySelector("button")?.focus();
      const event = press("Escape", 27);
      expect(heard).toEqual([{ command: "back", source: "key", hold: "start" }]);
      expect(event.defaultPrevented).toBe(true);
      expect(running?.ways.backs).toEqual([]);
    } finally {
      stop();
    }
  });

  it("goes back in the app's history on a platform's Back, Escape and Backspace outside a field", () => {
    const { field } = pageOfButtons();
    press("Unidentified", 461);
    press("XF86Back", 10_009);
    press("Escape", 27);
    expect(press("Backspace", 8).defaultPrevented).toBe(true);
    expect(running?.ways.backs).toEqual([1, 2, 3, 4]);
    field.focus();
    expect(press("Backspace", 8).defaultPrevented).toBe(false);
    expect(running?.ways.backs).toHaveLength(4);
  });

  it("leaves a shortcut with a modifier to the browser, as Alt+Left's back", () => {
    pageOfButtons();
    const event = keyEvent("keydown", {
      key: "ArrowLeft",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it("ticks a checkbox by Enter, which a browser's own Enter does not, and leaves a button's Enter to the browser", () => {
    const { main } = pageOfButtons();
    const box = document.createElement("input");
    box.type = "checkbox";
    main.append(box);
    box.focus();
    expect(press("Enter", 13).defaultPrevented).toBe(true);
    expect(box.checked).toBe(true);
    main.querySelector("button")?.focus();
    expect(press("Enter", 13).defaultPrevented).toBe(false);
  });

  it("presses what has focus by a controller's OK, a button as a click", () => {
    const { main } = pageOfButtons();
    const button = main.querySelector("button");
    let clicks = 0;
    button?.addEventListener("click", () => {
      clicks += 1;
    });
    button?.focus();
    expect(running?.input.dispatch("select", "pad")).toBe(true);
    expect(clicks).toBe(1);
  });

  it("moves focus for a controller so that the browser shows it, as it shows a key's", () => {
    // A gamepad's press is no key, so a browser draws no :focus-visible after it unless asked
    // (the owner, Firefox on a Mac, 2026-10-25).
    const { main } = pageOfButtons();
    const first = main.querySelector("button");
    if (first === null) {
      throw new Error("the page has no button");
    }
    const asked: unknown[] = [];
    first.focus = (options?: FocusOptions): void => {
      asked.push(options);
    };
    moveFocus("down", {}, true);
    expect(asked).toEqual([expect.objectContaining({ focusVisible: true })]);
  });

  it("opens a list's choices by OK, and chooses the next by a controller's OK, which cannot work them", () => {
    const { main } = pageOfButtons();
    const list = document.createElement("select");
    for (const name of ["aired", "dvd"]) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      list.append(option);
    }
    main.append(list);
    const opened: string[] = [];
    list.showPicker = (): void => {
      opened.push("picker");
    };
    list.focus();
    expect(press("Enter", 13).defaultPrevented).toBe(true);
    expect(opened).toEqual(["picker"]);
    const changes: string[] = [];
    list.addEventListener("change", () => {
      changes.push(list.value);
    });
    running?.input.dispatch("select", "pad");
    running?.input.dispatch("select", "pad");
    expect(changes).toEqual(["dvd", "aired"]);
    expect(opened).toEqual(["picker"]);
  });
});

/** A key pressed on whatever has focus, with init's code, modifiers and composing. */
function pressWith(init: KeyEventInit): KeyboardEvent {
  const event = keyEvent("keydown", { ...init, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

/** A key pressed with AltGr alone held, as a Mac's browser may send it: no Ctrl, no Alt. */
function pressWithAltGraph(init: KeyEventInit): KeyboardEvent {
  const event = keyEvent("keydown", { ...init, bubbles: true, cancelable: true });
  Object.defineProperty(event, "getModifierState", {
    value: (modifier: string) => modifier === "AltGraph",
  });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

describe("the volume keys, as the input layer takes them (D407 §10)", () => {
  let running: ReturnType<typeof started> | undefined;
  let heard: Command[] = [];
  let stopHearing: (() => void) | undefined;
  beforeEach(() => {
    running = started();
    heard = [];
    stopHearing = onCommand(document, (detail) => {
      heard.push(detail.command);
    });
  });
  afterEach(() => {
    stopHearing?.();
    running?.input.stop();
    running = undefined;
    document.body.replaceChildren();
  });

  it("offers +, = and the number pad's + as volume up, and - as volume down", () => {
    pageOfButtons();
    pressWith({ key: "+", code: "Equal", shiftKey: true });
    pressWith({ key: "=", code: "Equal" });
    pressWith({ key: "+", code: "NumpadAdd" });
    pressWith({ key: "-", code: "Minus" });
    pressWith({ key: "-", code: "NumpadSubtract" });
    expect(heard).toEqual(["volumeUp", "volumeUp", "volumeUp", "volumeDown", "volumeDown"]);
  });

  it.each<[string, KeyEventInit]>([
    ["with Ctrl, the browser's zoom", { key: "+", code: "Equal", ctrlKey: true }],
    ["with Meta, a Mac's zoom", { key: "-", code: "Minus", metaKey: true }],
    ["with Alt", { key: "-", code: "Minus", altKey: true }],
    [
      "with Ctrl and Alt, as Windows sends AltGr: Hungarian's +",
      { key: "+", code: "Digit3", ctrlKey: true, altKey: true },
    ],
    ["while an input method composes", { key: "+", code: "Equal", isComposing: true }],
    ["with keyCode 229, an old Android browser's composing", { key: "+", keyCode: 229 }],
  ])("leaves + and - alone %s", (_, init) => {
    pageOfButtons();
    const event = pressWith(init);
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves + alone with AltGr held alone, Turkish Q's +", () => {
    pageOfButtons();
    const event = pressWithAltGraph({ key: "+", code: "Digit4" });
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves + and - to a text field, a number field and editable content, which type them", () => {
    const { main, field } = pageOfButtons();
    const amount = document.createElement("input");
    amount.type = "number";
    const note = document.createElement("div");
    note.contentEditable = "true";
    note.tabIndex = 0;
    main.append(amount, note);
    for (const target of [field, amount, note]) {
      target.focus();
      expect(pressWith({ key: "+", code: "Equal", shiftKey: true }).defaultPrevented).toBe(false);
      expect(pressWith({ key: "-", code: "NumpadSubtract" }).defaultPrevented).toBe(false);
    }
    expect(heard).toEqual([]);
  });

  it("offers the media keys' next and previous track as next and previous", () => {
    pageOfButtons();
    pressWith({ key: "MediaTrackNext" });
    pressWith({ key: "MediaTrackPrevious" });
    expect(heard).toEqual(["next", "previous"]);
  });
});

/** A Media Session that keeps the handlers set on it, by action. */
function fakeMediaSession(): Map<MediaSessionAction, MediaSessionActionHandler | null> {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  Object.defineProperty(navigator, "mediaSession", {
    configurable: true,
    value: {
      setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        handlers.set(action, handler);
      },
    },
  });
  return handlers;
}

describe("the browser's media controls", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaSession");
  });

  it("takes the seeks alone unless asked for the tracks, whose buttons Chrome would show", () => {
    const handlers = fakeMediaSession();
    const stop = hearMediaSeeks(() => true);
    expect([...handlers.keys()]).toEqual(["seekbackward", "seekforward"]);
    stop();
    expect([...handlers.values()]).toEqual([null, null]);
  });

  // The owner's Fire TV, 2026-12-09: one press of its remote's rewind came as twelve seek actions,
  // each moving ten seconds, and the film went back two minutes.
  it("offers a seek's repeats as its hold, a press apart as a press, and tells the release a Media Session never does", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const handlers = fakeMediaSession();
    const offered: (readonly [Command, CommandHold | undefined])[] = [];
    const released: Command[] = [];
    const stopReleases = onCommandRelease(window, (release) => {
      if (release.source === "media") {
        released.push(release.command);
      }
    });
    const stop = hearMediaSeeks((command, _source, hold) => {
      offered.push([command, hold]);
      return true;
    });
    const back = (): void => handlers.get("seekbackward")?.({ action: "seekbackward" });
    back();
    vi.advanceTimersByTime(50);
    back();
    vi.advanceTimersByTime(mediaRepeatWithinMs - 1);
    back();
    expect(offered).toEqual([
      ["seekBack", "start"],
      ["seekBack", "continue"],
      ["seekBack", "continue"],
    ]);
    expect(released).toEqual([]);
    vi.advanceTimersByTime(mediaRepeatWithinMs);
    expect(released).toEqual(["seekBack"]);
    // A person's next press, and the other way at once: each a press of its own.
    back();
    handlers.get("seekforward")?.({ action: "seekforward" });
    expect(offered.slice(3)).toEqual([
      ["seekBack", "start"],
      ["seekForward", "start"],
    ]);
    expect(released).toEqual(["seekBack", "seekBack"]);
    stop();
    expect(released).toEqual(["seekBack", "seekBack", "seekForward"]);
    stopReleases();
    vi.useRealTimers();
  });

  it("offers previous and next track as commands where there is a video to go to", () => {
    const handlers = fakeMediaSession();
    const offered: Command[] = [];
    const stop = hearMediaSeeks(
      (command) => {
        offered.push(command);
        return true;
      },
      { hasPrevious: false, hasNext: true },
    );
    expect(handlers.has("previoustrack")).toBe(false);
    handlers.get("nexttrack")?.({ action: "nexttrack" });
    expect(offered).toEqual(["next"]);
    stop();
    expect(handlers.get("nexttrack")).toBeNull();
    const both = hearMediaSeeks(
      (command) => {
        offered.push(command);
        return true;
      },
      { hasPrevious: true, hasNext: true },
    );
    handlers.get("previoustrack")?.({ action: "previoustrack" });
    expect(offered).toEqual(["next", "previous"]);
    both();
  });

  it("offers play and pause as the play/pause command the player's own control gives", () => {
    const handlers = fakeMediaSession();
    const offered: (readonly [Command, CommandSource])[] = [];
    let showsPlay = false;
    let nowMs = 5000;
    const heard = hearMediaPlayPause(
      (command, source) => {
        offered.push([command, source]);
        return true;
      },
      { showsPlay: () => showsPlay, nowMs: () => nowMs },
    );
    expect([...handlers.keys()]).toEqual(["play", "pause"]);
    // A lock screen's pause while the film plays, then its play while it is paused.
    handlers.get("pause")?.({ action: "pause" });
    expect(offered).toEqual([["playPause", "media"]]);
    expect(heard.lastAction()).toBe("pause");
    showsPlay = true;
    handlers.get("play")?.({ action: "play" });
    expect(offered).toEqual([
      ["playPause", "media"],
      ["playPause", "media"],
    ]);
    expect(heard.lastAction()).toBe("play");
    nowMs += 1001;
    expect(heard.lastAction()).toBeUndefined();
    heard.stop();
    expect([...handlers.values()]).toEqual([null, null]);
  });

  it("asks nothing of an action that asks for what already is", () => {
    const handlers = fakeMediaSession();
    const offered: Command[] = [];
    let showsPlay = true;
    const heard = hearMediaPlayPause(
      (command) => {
        offered.push(command);
        return true;
      },
      { showsPlay: () => showsPlay, nowMs: () => 0 },
    );
    // A pause while paused, and a play while playing (a media key's keydown already toggled it).
    handlers.get("pause")?.({ action: "pause" });
    showsPlay = false;
    handlers.get("play")?.({ action: "play" });
    expect(offered).toEqual([]);
    heard.stop();
  });
});
