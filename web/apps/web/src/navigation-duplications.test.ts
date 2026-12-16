// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { declarationsOf, sourcesHere, writtenBeside } from "./test-sources.ts";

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

const navElement = /<nav\b/gu;
const navElements: Readonly<Record<string, number>> = {
  // NavigationFrame: the one element every form is drawn in.
  "navigation-frame.tsx": 1,
};

const librariesListDrawn = /<LibrariesList\b/gu;
const librariesLists: Readonly<Record<string, number>> = {
  // NavigationLibrariesList: the list as every form shows it.
  "navigation-frame.tsx": 1,
};

const placeNamed = /\bt\("nav\.(?:home|libraries|admin|manage)"\)/gu;
const placesNamed: Readonly<Record<string, number>> = {
  // The places themselves, a bar's items and a panel's rows alike: one of each.
  "navigation-place-items.tsx": 4,
  // serverSaid: Server's name, with what needs the admin and without.
  "navigation-parts.tsx": 2,
  // The heading of the list of libraries: a heading, no place.
  "libraries-list.tsx": 1,
  // The name of Server's frame, the head of its list of pages: no place of the navigation.
  "app-shell.tsx": 1,
  // The name of Manage's frame, likewise.
  "own-frame.tsx": 1,
};

const currentClass = /navigation__[a-z-]+--current/gu;
const currentClasses: Readonly<Record<string, number>> = {
  // placeLooks: an item's, a tab's and a row's, and who is signed in as an item and as a row.
  "navigation-place-items.tsx": 5,
  // currentRowIn: the selector a panel's row for where the person is is found by.
  "navigation-behaviour.ts": 1,
};

describe("the navigation's drawing is written once (the forms audit's §4, items 6 and 7)", () => {
  it("draws the nav element in one place", () => {
    const sources = shipped().filter(([name]) => isOfTheNavigation(name));
    expect(sources.length).toBeGreaterThan(8);
    expect(writtenBeside(sources, navElement, navElements)).toEqual([]);
  });

  it("draws the list of libraries in one place", () => {
    expect(writtenBeside(shipped(), librariesListDrawn, librariesLists)).toEqual([]);
  });

  it("names Home, Libraries, Server and Manage as places in one component, a bar's and a panel's", () => {
    expect(writtenBeside(shipped(), placeNamed, placesNamed)).toEqual([]);
  });

  it("writes the class of the place the person is at in one table", () => {
    expect(writtenBeside(shipped(), currentClass, currentClasses)).toEqual([]);
  });

  it("finds each of them written again, so the checks above can fail", () => {
    const again: Sources = [
      [
        "navigation-new.tsx",
        [
          '<nav className="navigation">',
          "<LibrariesList isOpen />",
          '<Row name={t("nav.manage")} />',
          'className={isCurrent ? "navigation__row navigation__row--current" : "navigation__row"}',
        ].join("\n"),
      ],
      ["quiet.tsx", '<navigation /> <LibrariesListHead /> t("nav.label") "navigation__row"'],
    ];
    expect(writtenBeside(again, navElement, navElements)).toEqual(["navigation-new.tsx: 1"]);
    expect(writtenBeside(again, librariesListDrawn, librariesLists)).toEqual([
      "navigation-new.tsx: 1",
    ]);
    expect(writtenBeside(again, placeNamed, placesNamed)).toEqual(["navigation-new.tsx: 1"]);
    expect(writtenBeside(again, currentClass, currentClasses)).toEqual(["navigation-new.tsx: 1"]);
  });
});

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

/** A rule of a stylesheet as these checks read it: its selector, and what it declares. */
type Rules = ReadonlyMap<string, readonly string[]>;

/**
 * The rules of some stylesheets by selector, each with the at-rules around it, so a rule for a
 * narrow window is no second copy of the one it adjusts; a selector written twice is one rule.
 */
function rulesOf(sheets: Sources): Rules {
  const rules = new Map<string, string[]>();
  for (const [, sheet] of sheets) {
    for (const declaration of declarationsOf(sheet)) {
      const rule = [...declaration.within, declaration.selector].join(" / ");
      rules.set(rule, [...(rules.get(rule) ?? []), declaration.text.replaceAll(/\s+/gu, " ")]);
    }
  }
  return rules;
}

/** How many declarations two rules may both write before they are one rule written twice. */
const sharedAllowed = 3;

/** Each pair of rules that write more of the same declarations than is allowed, and how many. */
function writtenTwice(rules: Rules): string[] {
  const all = [...rules];
  return all.flatMap(([selector, declared], at) =>
    all.slice(at + 1).flatMap(([other, declaredToo]) => {
      const shared = declared.filter((text) => declaredToo.includes(text)).length;
      return shared > sharedAllowed ? [`${selector} | ${other}: ${String(shared)}`] : [];
    }),
  );
}

/** The property a declaration sets. */
function propertyOf(declaration: string): string {
  return declaration.slice(0, declaration.indexOf(":")).trim();
}

/** Whether one property sets what another does: itself, or the shorthand it is a part of. */
function setsTheSame(property: string, other: string): boolean {
  return property === other || property.startsWith(`${other}-`) || other.startsWith(`${property}-`);
}

/** What marks a rule as a television's own, written before the part it adjusts. */
const ofTelevision = ".navigation--television ";

/**
 * Each property a television's rule sets over the rule it adjusts, which is every rule naming a
 * class the television's rule names. A custom property is no such thing: it is how a television
 * says its sizes (navigation-television.css).
 */
function setAgainForTelevision(rules: Rules): string[] {
  const classesOf = (selector: string): readonly string[] =>
    selector.replaceAll(ofTelevision, "").match(/\.[\w-]+/gu) ?? [];
  return [...rules]
    .filter(([selector]) => selector.includes(ofTelevision))
    .flatMap(([selector, declared]) => {
      const adjusted = [...rules].filter(
        ([other]) =>
          !other.includes(ofTelevision) &&
          classesOf(selector).some((name) => classesOf(other).includes(name)),
      );
      return declared
        .map(propertyOf)
        .filter((property) => !property.startsWith("--"))
        .filter((property) =>
          adjusted.some(([, base]) =>
            base.some((declaration) => setsTheSame(propertyOf(declaration), property)),
          ),
        )
        .map((property) => `${selector} { ${property} }`);
    });
}

describe("the navigation's stylesheets say each thing once (the forms audit's §4, item 8)", () => {
  const sheets = sourcesHere(".css").filter(([name]) => isOfTheNavigation(name));

  it("reads the four sheets of the navigation", () => {
    expect(sheets.map(([name]) => name)).toEqual([
      "libraries-list.css",
      "navigation-rail.css",
      "navigation-tabs.css",
      "navigation-television.css",
    ]);
  });

  it("writes no rule a second time: what two parts share is one rule naming both", () => {
    expect(writtenTwice(rulesOf(sheets))).toEqual([]);
  });

  it("sets nothing again for a television: its sizes are custom properties the one rule reads", () => {
    expect(setAgainForTelevision(rulesOf(sheets))).toEqual([]);
  });

  it("finds a rule written twice and a property set again, so the checks above can fail", () => {
    const copied: Sources = [
      [
        "copied.css",
        `.navigation__item { display: flex; align-items: center; border: 0; cursor: pointer; }
         .navigation__tab { display: flex; align-items: center; border: 0; cursor: pointer; }
         .navigation__rail { padding: 1rem; gap: 1rem; }
         .navigation--television .navigation__rail { --navigation-gap: 1vw; padding-block: 5vh; gap: 1vw; }`,
      ],
    ];
    expect(writtenTwice(rulesOf(copied))).toEqual([".navigation__item | .navigation__tab: 4"]);
    expect(setAgainForTelevision(rulesOf(copied))).toEqual([
      ".navigation--television .navigation__rail { padding-block }",
      ".navigation--television .navigation__rail { gap }",
    ]);
  });
});
