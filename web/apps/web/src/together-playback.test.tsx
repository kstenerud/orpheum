// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import {
  mount,
  mountToRevisit,
  servedBy,
  settleUntil,
  unanswered,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import type { StringStorage } from "./browser-storage.ts";
import { decisionTimesOf } from "./decision-times.ts";
import { useGroupFilmPlayback } from "./together-film-session.ts";
import {
  browserKeptSound,
  castSoundRangeModeKept,
  soundKey,
  keepCastSoundRangeMode,
  preferencesKeptSound,
  type GuestSoundKeeper,
} from "./together-sound.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A browser's storage of its own, empty to start. */
function storageOfItsOwn(): StringStorage {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => kept.set(key, value),
    removeItem: (key) => kept.delete(key),
  };
}

/** No move down: the film's player is not shown here. */
function noMove(): never {
  throw new Error("no player here moves down");
}

/**
 * A guest's page that plays the group's film in its playback session, its sound as sound keeps it,
 * and shows the media token it plays.
 */
function GroupFilm(props: { readonly sound?: GuestSoundKeeper }): JSX.Element {
  const [sound] = useState(() => props.sound ?? browserKeptSound(storageOfItsOwn));
  const [keptVideo] = useState(() => document.createElement("video"));
  const { shown } = useGroupFilmPlayback({
    credential: "membership",
    keptVideo,
    sound,
    startOf: () => ({ asked: {}, isAheadOfPlayingGroup: false }),
    movedTo: noMove,
  });
  return (
    <output>{shown.state === "loaded" ? shown.value.decision.mediaToken : shown.state}</output>
  );
}

describe("a Watch Together guest's page come back to in the same tab", () => {
  it("plays only the group film's playback it opened itself, never the one an earlier visit opened (D478)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/playback": [
          [200, directDecision({ mediaToken: "the first visit's" })],
          unanswered,
        ],
      },
      heard,
      "token",
    );
    const page = await mountToRevisit(withServices(<GroupFilm />, services));
    mounted = page;
    const shown = (): string | null | undefined =>
      page.container.querySelector("output")?.textContent;
    await settleUntil(() => shown() === "the first visit's");
    await page.leave();
    await page.comeBack();
    expect(heard.filter((one) => one.methodAndPath === "POST /together/playback")).toHaveLength(2);
    expect(shown()).toBe("loading");
  });
});

describe("a Watch Together guest's sound (D598 §2)", () => {
  /** The sound fields of each ask for the group's film heard. */
  function soundsAsked(heard: readonly Heard[]): unknown[] {
    return heard
      .filter((one) => one.methodAndPath === "POST /together/playback")
      .map((one) => {
        const body = one.body as Record<string, unknown>;
        return {
          soundRangeMode: body["soundRangeMode"],
          isDialogueBoostOn: body["isDialogueBoostOn"],
        };
      });
  }

  it("asks for the group's film as the film is, for a guest by link who has kept no sound", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      { "POST /together/playback": [[200, directDecision({ mediaToken: "played" })]] },
      heard,
    );
    mounted = await mount(withServices(<GroupFilm />, services));
    await settleUntil(() => mounted?.container.textContent === "played");
    expect(soundsAsked(heard)).toEqual([{ soundRangeMode: "full", isDialogueBoostOn: false }]);
  });

  it("sends the sound a guest by link kept in this browser, which keeps it for the next film", async () => {
    const heard: Heard[] = [];
    const storage = storageOfItsOwn();
    const keeper = browserKeptSound(() => storage);
    await keeper.keep({ soundRangeMode: "night" });
    await keeper.keep({ isDialogueBoostOn: true });
    const services = servedBy(
      { "POST /together/playback": [[200, directDecision({ mediaToken: "played" })]] },
      heard,
    );
    mounted = await mount(withServices(<GroupFilm sound={keeper} />, services));
    await settleUntil(() => mounted?.container.textContent === "played");
    expect(soundsAsked(heard)).toEqual([{ soundRangeMode: "night", isDialogueBoostOn: true }]);
    expect(JSON.parse(storage.getItem(soundKey) ?? "{}")).toEqual({
      soundRangeMode: "night",
      isDialogueBoostOn: true,
    });
  });

  it("keeps a guest by link's range for each Chromecast by its name, beside their own sound (D598 §3)", async () => {
    const storage = storageOfItsOwn();
    const keeper = browserKeptSound(() => storage);
    await keeper.keep({ soundRangeMode: "light" });
    expect(castSoundRangeModeKept("Lounge TV", () => storage)).toBeUndefined();
    keepCastSoundRangeMode("Lounge TV", "night", () => storage);
    keepCastSoundRangeMode("Kitchen", "light", () => storage);
    await keeper.keep({ isDialogueBoostOn: true }); // their own sound kept, the Chromecasts' stay
    expect(castSoundRangeModeKept("Lounge TV", () => storage)).toBe("night");
    expect(castSoundRangeModeKept("Kitchen", () => storage)).toBe("light");
    expect(castSoundRangeModeKept("toString", () => storage)).toBeUndefined();
    expect(await keeper.read()).toEqual({ soundRangeMode: "light", isDialogueBoostOn: true });
    storage.setItem(
      soundKey,
      JSON.stringify({ castSoundRangeModeByDevice: { "Lounge TV": "loud" } }),
    );
    expect(castSoundRangeModeKept("Lounge TV", () => storage)).toBeUndefined();
  });

  it("reads a sound an older release kept under the old field names once, and keeps it under the new (D783 §7)", async () => {
    const storage = storageOfItsOwn();
    storage.setItem(
      soundKey,
      JSON.stringify({ soundRange: "night", castSoundRanges: { "Lounge TV": "light" } }),
    );
    const keeper = browserKeptSound(() => storage);
    expect(await keeper.read()).toEqual({ soundRangeMode: "night", isDialogueBoostOn: false });
    expect(castSoundRangeModeKept("Lounge TV", () => storage)).toBe("light");
    await keeper.keep({ isDialogueBoostOn: true });
    expect(JSON.parse(storage.getItem(soundKey) ?? "{}")).toEqual({
      soundRangeMode: "night",
      isDialogueBoostOn: true,
      castSoundRangeModeByDevice: { "Lounge TV": "light" },
    });
  });

  it("sends a signed-in guest's own, their device's range and their boost, and keeps a change there", async () => {
    const heard: Heard[] = [];
    const preferences = { soundRangeMode: "light", isDialogueBoostOn: true };
    const services = servedBy(
      {
        "GET /me/preferences": [[200, { ...preferences }]],
        "PUT /me/preferences": [[204, undefined]],
        "POST /together/playback": [[200, directDecision({ mediaToken: "played" })]],
      },
      heard,
      "token",
    );
    const keeper = preferencesKeptSound(services.api, storageOfItsOwn);
    mounted = await mount(withServices(<GroupFilm sound={keeper} />, services));
    await settleUntil(() => mounted?.container.textContent === "played");
    expect(soundsAsked(heard)).toEqual([preferences]);
    await keeper.keep({ soundRangeMode: "night" });
    const kept = heard.filter((one) => one.methodAndPath === "PUT /me/preferences");
    expect(kept.map((one) => one.body)).toEqual([{ soundRangeMode: "night" }]);
  });
});

// A viewer's start is timed from its ask, as a person's alone is, so its device measures what its
// starts need (D631 §1).
describe("a Watch Together guest's ask for the group's film", () => {
  it("notes when it was asked and answered, for its start's measure", async () => {
    const services = servedBy(
      { "POST /together/playback": [[200, directDecision({ mediaToken: "timed viewer" })]] },
      [],
    );
    mounted = await mount(withServices(<GroupFilm />, services));
    await settleUntil(() => mounted?.container.textContent === "timed viewer");
    const times = decisionTimesOf("timed viewer");
    expect(times).toBeDefined();
    expect(times?.decidedMs).toBeGreaterThanOrEqual(times?.askedMs ?? Number.POSITIVE_INFINITY);
  });
});
