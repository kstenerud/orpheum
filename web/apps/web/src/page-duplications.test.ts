// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { rulesOf, sourcesHere, writtenBeside, writtenTwice } from "./test-sources.ts";

type Sources = readonly (readonly [string, string])[];

/** Every source here that is not a test. */
function shipped(): Sources {
  return [...sourcesHere(".ts"), ...sourcesHere(".tsx")];
}

/** A row marked as the one the person is at, by its class. */
const rowMarked = /--current\b/gu;
const rowsMarkedInSheets: Readonly<Record<string, number>> = {
  // The rail's item, three rules, and the one row of a list, a panel's and a frame's, four.
  "navigation-rail.css": 7,
  // A phone's tab, which is marked by a bar over it.
  "navigation-tabs.css": 2,
};
const rowsMarkedInCode: Readonly<Record<string, number>> = {
  // Each form's class of the place the person is at (placeLooks): an item's, a tab's and a row's.
  // You and the list of libraries add their own class to it (placeClassOf).
  "navigation-place-items.tsx": 3,
  // A page of a frame's list, drawn by the panel's row's rules.
  "listed-page.tsx": 1,
  // Where a television's panel opens: the row marked.
  "navigation-behaviour.ts": 1,
};

/** The words of the question Sign out asks, by their keys. */
const signOutAsked = /"nav\.signOut(?:Asked|Consequence)"/gu;
const signOutAskedIn: Readonly<Record<string, number>> = {
  // signOutQuestion, which both that ask it spread.
  "sign-out-question.ts": 2,
};
const signOutNamed = /"nav\.signOut"/gu;
const signOutNamedIn: Readonly<Record<string, number>> = {
  // The shell's question's own Sign out, written where the list of dangerous actions reads it.
  "app-shell.tsx": 1,
  // The one Sign out of the app, You's last row (D838 K70); it asks the shell's question.
  "account-menu.tsx": 1,
  // A client that did not start has no shell and no such page: its own button, and its confirm's.
  "client-failed.tsx": 2,
  // A signed-in guest's seat on another device shows no shell (D867 §14): its own, asking the shell's question.
  "together-seat.tsx": 2,
};

/** A row told whether focus arrives at it by anything but the one rule (isArrivalRow). */
const arrivalDecidedApart = /\bisArrival=\{(?!isArrivalRow\()/gu;

describe("a page's parts are written once (the forms audit's §4, items 12, 14 and 15)", () => {
  it("draws a list's row, and marks the one the person is at, in one set of rules", () => {
    const sheets = sourcesHere(".css");
    expect(writtenBeside(sheets, rowMarked, rowsMarkedInSheets)).toEqual([]);
    expect(writtenBeside(shipped(), rowMarked, rowsMarkedInCode)).toEqual([]);
    const lists = sheets.filter(([name]) =>
      ["listed-pages-frame.css", "navigation-rail.css"].includes(name),
    );
    expect(lists).toHaveLength(2);
    expect(writtenTwice(rulesOf(lists))).toEqual([]);
  });

  it("says the question Sign out asks in one place, and offers Sign out where it is allowed", () => {
    expect(writtenBeside(shipped(), signOutAsked, signOutAskedIn)).toEqual([]);
    expect(writtenBeside(shipped(), signOutNamed, signOutNamedIn)).toEqual([]);
  });

  it("decides where focus arrives on a page of settings by one rule, a setting's and a key's", () => {
    const settings = shipped().filter(([name]) => /^(?:server-)?settings/u.test(name));
    expect(writtenBeside(settings, arrivalDecidedApart, {})).toEqual([]);
    expect(writtenBeside(settings, /\bisArrival=\{/gu, {})).toEqual([
      "server-settings.tsx: 1",
      "settings-keys.tsx: 1",
    ]);
  });

  it("finds each of them written again, so the checks above can fail", () => {
    const copied: Sources = [
      ["own-list.tsx", 'className="own-list__row own-list__row--current"'],
      ["leave.tsx", 'question={t("nav.signOutAsked")} confirmLabel={t("nav.signOut")}'],
      ["keys.tsx", "<KeyRow isArrival={secret.name === props.arrival} />"],
    ];
    expect(writtenBeside(copied, rowMarked, rowsMarkedInCode)).toEqual(["own-list.tsx: 1"]);
    expect(writtenBeside(copied, signOutAsked, signOutAskedIn)).toEqual(["leave.tsx: 1"]);
    expect(writtenBeside(copied, signOutNamed, signOutNamedIn)).toEqual(["leave.tsx: 1"]);
    expect(writtenBeside(copied, arrivalDecidedApart, {})).toEqual(["keys.tsx: 1"]);
    const sheet: Sources = [
      [
        "own-list.css",
        `.navigation__row { width: 100%; min-height: 3rem; padding: 0; color: red; }
         .own-list__row { width: 100%; min-height: 3rem; padding: 0; color: red; }`,
      ],
    ];
    expect(writtenTwice(rulesOf(sheet))).toEqual([".navigation__row | .own-list__row: 4"]);
  });
});
