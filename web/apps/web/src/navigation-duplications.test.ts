// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { sourcesHere, writtenBeside } from "./test-sources.ts";

type Sources = readonly (readonly [string, string])[];

/** Every source here that is not a test. */
function shipped(): Sources {
  return [...sourcesHere(".ts"), ...sourcesHere(".tsx")].filter(
    ([name]) => !name.includes(".test."),
  );
}

/** The navigation's own sources: its forms, its behaviour and the list of libraries. */
function isOfTheNavigation(name: string): boolean {
  return name.startsWith("navigation") || name.startsWith("libraries-list");
}

/** A press heard on the document after what the press itself does: no capture, no options. */
const pressHeardLate = /document\.addEventListener\(\s*"click",\s*[^,()]+,?\s*\)/gu;
const latePresses: Readonly<Record<string, number>> = {
  // The one listener a panel, the list of libraries and a pop-up close by.
  "press-heard.ts": 1,
  // The player counts taps on the picture, single against double: nothing closes by it.
  "player-taps.ts": 1,
};

const sizeWatched = /new ResizeObserver\(/gu;
const sizesWatched: Readonly<Record<string, number>> = {
  // The room for favorites, a rail's and a panel's: one watcher, two ways of counting places.
  "navigation-behaviour.ts": 1,
};

const backHeld = /\bholdBack\(/gu;
const backHolds: Readonly<Record<string, number>> = {
  // useBrowserBackAnswered: an open part's and the television panel's browser Back.
  "navigation-behaviour.ts": 1,
};

const commandsHeard = /\buseCommands\(/gu;

const focusHeardEverywhere = /document\.addEventListener\(\s*"focusin"/gu;
const focusHearings: Readonly<Record<string, number>> = {
  // useLastFocusOnPage: where focus last stood on the page, every form's memory of it.
  "navigation-behaviour.ts": 1,
  // The television's panel closes as focus lands on the page: a close, not a memory.
  "navigation-television-input.ts": 1,
};

describe("the navigation's behaviour is written once (the forms audit's §4, 2026-12-16)", () => {
  it("hears a press after its own handling in one place", () => {
    const sources = shipped();
    expect(sources.length).toBeGreaterThan(300);
    expect(writtenBeside(sources, pressHeardLate, latePresses)).toEqual([]);
  });

  it("watches a size in one place", () => {
    const sources = shipped().filter(([name]) => isOfTheNavigation(name));
    expect(sources.length).toBeGreaterThan(8);
    expect(writtenBeside(sources, sizeWatched, sizesWatched)).toEqual([]);
  });

  it("holds the browser's Back in one place", () => {
    const sources = shipped().filter(([name]) => isOfTheNavigation(name));
    expect(writtenBeside(sources, backHeld, backHolds)).toEqual([]);
  });

  it("answers a command through useCommandAnswered, never a listener of its own", () => {
    const sources = shipped().filter(([name]) => isOfTheNavigation(name));
    expect(writtenBeside(sources, commandsHeard, {})).toEqual([]);
  });

  it("follows focus across the document in the two places listed", () => {
    const sources = shipped().filter(([name]) => isOfTheNavigation(name));
    expect(writtenBeside(sources, focusHeardEverywhere, focusHearings)).toEqual([]);
  });

  it("finds each of them written again, so the checks above can fail", () => {
    const again: Sources = [
      [
        "navigation-new.ts",
        [
          'document.addEventListener("click", pressed);',
          'document.addEventListener(\n  "click",\n  pressed,\n);',
          "const watch = new ResizeObserver(measure);",
          "return navigation.holdBack(() => {});",
          "useCommands(ref, heard);",
          'document.addEventListener("focusin", focused);',
        ].join("\n"),
      ],
      [
        "quiet.ts",
        [
          'document.addEventListener("click", pressed, true);',
          'window.addEventListener("click", pressed);',
          'rail.addEventListener("focusin", show);',
          "useCommandAnswered(ref, isBack, close);",
        ].join("\n"),
      ],
    ];
    expect(writtenBeside(again, pressHeardLate, latePresses)).toEqual(["navigation-new.ts: 2"]);
    expect(writtenBeside(again, sizeWatched, sizesWatched)).toEqual(["navigation-new.ts: 1"]);
    expect(writtenBeside(again, backHeld, backHolds)).toEqual(["navigation-new.ts: 1"]);
    expect(writtenBeside(again, commandsHeard, {})).toEqual(["navigation-new.ts: 1"]);
    expect(writtenBeside(again, focusHeardEverywhere, focusHearings)).toEqual([
      "navigation-new.ts: 1",
    ]);
  });
});
