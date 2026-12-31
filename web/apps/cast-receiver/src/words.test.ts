// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import { idleScreen } from "./idle-screen.ts";
import { upNextLines } from "./up-next.ts";

const bag = {
  itemId: 8,
  fileId: 8,
  name: "Bag",
  groupNumber: 1,
  numberInGroup: 3,
  isPartway: false,
};

/** A language the receiver has no catalogue of its own for, added the way a translation would be. */
function aTranslation(): void {
  i18n.addResourceBundle(
    "xx",
    "translation",
    {
      idle: { waiting: "xx waiting" },
      upNext: { offer: "xx next {{name}} @ {{place}}", chooseIt: "xx choose" },
    },
    true,
    true,
  );
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("the receiver's words come from its catalogue (D895 §1)", () => {
  it("draws its Up next from the catalogue's offer, with the place and name filled in", async () => {
    aTranslation();
    await i18n.changeLanguage("xx");
    expect(upNextLines({ episode: bag, ordering: "absolute", isOnlyGroup: true })).toEqual([
      "xx next Bag @ Episode 3",
      "xx choose",
    ]);
  });

  it("draws its idle screen's waiting words from the catalogue", async () => {
    aTranslation();
    await i18n.changeLanguage("xx");
    const video = document.createElement("video");
    expect(idleScreen(video).querySelector("p")?.textContent).toBe("xx waiting");
  });

  it("shows English for a key its language leaves empty", async () => {
    i18n.addResourceBundle("yy", "translation", { idle: { waiting: "" } }, true, true);
    await i18n.changeLanguage("yy");
    const video = document.createElement("video");
    expect(idleScreen(video).querySelector("p")?.textContent).toBe("Waiting for something to play");
    expect(upNextLines({ episode: bag, ordering: "aired" })?.[1]).toBe(
      "Choose it on your phone or computer",
    );
  });
});
