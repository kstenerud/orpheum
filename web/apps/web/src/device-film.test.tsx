// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { deviceFilmKey, emptyDeviceFilm, putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { useDeviceFilmPlayed } from "./device-film-played.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

describe("the film this device played, the bar's (D787 §1–§2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.localStorage.clear();
  });

  it("keeps the film in every tab's storage, and reads none where what it holds is not of its shape", () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 2 });
    expect(readDeviceFilm()).toEqual({ fileId: 3, itemId: 10, playCountAtStart: 2 });
    expect(JSON.parse(window.localStorage.getItem(deviceFilmKey) ?? "null")).toEqual({
      fileId: 3,
      itemId: 10,
      playCountAtStart: 2,
    });
    window.localStorage.setItem(deviceFilmKey, '{"fileId":"3"}');
    expect(readDeviceFilm()).toBeUndefined();
    window.localStorage.setItem(deviceFilmKey, "not json");
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("empties the film it is told of, leaving a newer start in another tab", () => {
    putDeviceFilm({ fileId: 4, itemId: 11 });
    emptyDeviceFilm(3);
    expect(readDeviceFilm()?.fileId).toBe(4);
    emptyDeviceFilm(4);
    expect(readDeviceFilm()).toBeUndefined();
  });

  function Player(props: { readonly isPlayedHere: boolean }): null {
    useDeviceFilmPlayed(3, 10, props.isPlayedHere);
    return null;
  }

  it("puts the player's film in the bar as it starts, with its title's play count as it started, the mark of a finish", async () => {
    const services = servedBy({
      "GET /items/10": [200, { id: 10, name: "Metropolis", playCount: 4 }],
    });
    mounted = await mount(withServices(<Player isPlayedHere />, services));
    expect(readDeviceFilm()?.fileId).toBe(3);
    await settleUntil(() => readDeviceFilm()?.playCountAtStart !== undefined);
    expect(readDeviceFilm()).toEqual({ fileId: 3, itemId: 10, playCountAtStart: 4 });
  });

  it("puts nothing in the bar for a film played elsewhere, as by a guest following its group", async () => {
    const services = servedBy({ "GET /items/10": [200, { id: 10, name: "Metropolis" }] });
    mounted = await mount(withServices(<Player isPlayedHere={false} />, services));
    expect(readDeviceFilm()).toBeUndefined();
  });
});
