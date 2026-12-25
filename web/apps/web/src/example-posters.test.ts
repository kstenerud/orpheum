// SPDX-License-Identifier: MPL-2.0

/**
 * Each made-up film under Poster size is named as its picture names it (D838 K76): a name the
 * picture does not print reads as a mistake (the owner, 2026-12-25, eight of the fourteen crossed).
 */

import { describe, expect, it } from "vitest";

import { enDevices } from "./locales/en-devices.ts";

/** The title each picture in example-posters/ prints, read from the picture, by its catalogue key. */
const printedTitles: Readonly<Record<string, string>> = {
  poster01: "The Cusp of Midnight",
  poster02: "The Clockmaker of Vienna",
  poster03: "Midnight Protocol",
  poster04: "The Mercury Initiative",
  poster05: "The Static Room",
  poster06: "The Seven Keys of Tangier",
  poster07: "Stratosphere Three",
  poster08: "The Glass Labyrinth",
  poster09: "The Crimson Horizon",
  poster10: "The Weightless Hour",
  poster11: "The Abyssal Reach",
  poster12: "The Frequency of Ashes",
  poster13: "The Winter Archive",
  poster14: "The Weight of the Wind",
};

describe("the example posters' names", () => {
  it("are the titles their pictures print, one for each picture", () => {
    const named = Object.fromEntries(
      Object.entries(enDevices.thisDevice.magnification.examples).map(([key, film]) => [
        key,
        film.name,
      ]),
    );
    expect(named).toEqual(printedTitles);
  });
});
